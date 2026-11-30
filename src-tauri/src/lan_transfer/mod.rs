//! Isolated bolt-on module for one-shot LAN workspace transfer.
//!
//! Security model:
//! - Disabled by default (`enabled` atomic flag, synced from app settings).
//! - Ephemeral TCP listener on `0.0.0.0:0` only active while Device_A is in "waiting" mode.
//! - One-time 6-digit pairing PIN required on `POST /transfer`, verified in constant time
//!   with automatic lockout after 5 failed attempts.
//! - Strictly local LAN discovery via mDNS (`_agent-pipeline._tcp.local.`); no internet/relay.

use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{watch, Mutex};

const SERVICE_TYPE: &str = "_agent-pipeline._tcp.local.";
const MAX_PAYLOAD_BYTES: usize = 64 * 1024 * 1024; // 64 MiB safety cap
const MAX_PIN_FAILURES: u8 = 5;

pub const EVENT_STATUS: &str = "lan-transfer://status";
pub const EVENT_DEVICE_FOUND: &str = "lan-transfer://device-found";
pub const EVENT_INCOMING_BUNDLE: &str = "lan-transfer://incoming-bundle";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanTransferStatusEvent {
    pub role: String,  // "receiver" | "sender" | "idle"
    pub phase: String, // "idle" | "waiting" | "scanning" | "connecting" | "transferring" | "receiving" | "importing" | "completed" | "error"
    pub message: String,
    pub bytes_sent: Option<usize>,
    pub bytes_total: Option<usize>,
    pub peer_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaitingInfo {
    pub port: u16,
    pub pin: String,
    pub device_name: String,
    pub target_workspace_id: String,
    pub target_workspace_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredDevice {
    pub id: String,
    pub device_name: String,
    pub workspace_name: String,
    pub host: String,
    pub port: u16,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IncomingBundleEvent {
    pub target_workspace_id: String,
    pub sender_device: String,
    pub payload_json: String,
}

struct ReceiverHandle {
    shutdown_tx: watch::Sender<bool>,
    mdns: ServiceDaemon,
    service_fullname: String,
}

pub struct LanTransferState {
    enabled: AtomicBool,
    receiver: Mutex<Option<ReceiverHandle>>,
}

impl LanTransferState {
    pub fn new() -> Self {
        Self {
            enabled: AtomicBool::new(false),
            receiver: Mutex::new(None),
        }
    }

    fn ensure_enabled(&self) -> Result<(), String> {
        if !self.enabled.load(Ordering::SeqCst) {
            return Err("LAN Transfer is disabled in Settings.".to_string());
        }
        Ok(())
    }

    async fn stop_receiver_internal(&self) {
        let handle = self.receiver.lock().await.take();
        if let Some(h) = handle {
            let _ = h.shutdown_tx.send(true);
            let _ = h.mdns.unregister(&h.service_fullname);
            let _ = h.mdns.shutdown();
        }
    }
}

fn emit_status(app: &AppHandle, event: LanTransferStatusEvent) {
    let _ = app.emit(EVENT_STATUS, event);
}

fn default_device_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Agent Pipeline Device".to_string())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn sanitize_mdns_label(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let trimmed = cleaned.trim_matches('-');
    if trimmed.is_empty() {
        "device".to_string()
    } else {
        trimmed.chars().take(32).collect()
    }
}

#[tauri::command]
pub async fn lan_set_enabled(
    app: AppHandle,
    enabled: bool,
    state: State<'_, LanTransferState>,
) -> Result<(), String> {
    state.enabled.store(enabled, Ordering::SeqCst);
    if !enabled {
        state.stop_receiver_internal().await;
        emit_status(
            &app,
            LanTransferStatusEvent {
                role: "idle".to_string(),
                phase: "idle".to_string(),
                message: "LAN Transfer disabled.".to_string(),
                bytes_sent: None,
                bytes_total: None,
                peer_name: None,
            },
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn lan_start_waiting(
    app: AppHandle,
    target_workspace_id: String,
    target_workspace_name: String,
    device_name: Option<String>,
    state: State<'_, LanTransferState>,
) -> Result<WaitingInfo, String> {
    state.ensure_enabled()?;
    state.stop_receiver_internal().await;

    let listener = TcpListener::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("Failed to bind LAN listener: {}", e))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read bound port: {}", e))?
        .port();

    let pin_num: u32 = rand::random_range(100_000..=999_999);
    let pin = format!("{:06}", pin_num);
    let resolved_device = device_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(default_device_name);

    let mdns = ServiceDaemon::new()
        .map_err(|e| format!("Failed to start mDNS daemon: {}", e))?;

    let suffix: u32 = rand::random_range(1000..=9999);
    let instance_name = format!("{}-{}", sanitize_mdns_label(&resolved_device), suffix);
    let host_name = format!("{}.local.", sanitize_mdns_label(&resolved_device));

    let mut properties = HashMap::new();
    properties.insert("device".to_string(), resolved_device.clone());
    properties.insert("workspace".to_string(), target_workspace_name.clone());
    properties.insert("status".to_string(), "waiting".to_string());
    properties.insert("v".to_string(), "1".to_string());

    let service_info = ServiceInfo::new(
        SERVICE_TYPE,
        &instance_name,
        &host_name,
        "",
        port,
        Some(properties),
    )
    .map_err(|e| format!("Failed to create mDNS service info: {}", e))?
    .enable_addr_auto();

    let service_fullname = service_info.get_fullname().to_string();
    mdns.register(service_info)
        .map_err(|e| format!("Failed to advertise on LAN via mDNS: {}", e))?;

    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);

    {
        let mut guard = state.receiver.lock().await;
        *guard = Some(ReceiverHandle {
            shutdown_tx: shutdown_tx.clone(),
            mdns,
            service_fullname,
        });
    }

    let app_clone = app.clone();
    let pin_clone = pin.clone();
    let ws_id_clone = target_workspace_id.clone();
    let ws_name_clone = target_workspace_name.clone();
    let device_clone = resolved_device.clone();
    let failed_attempts = Arc::new(AtomicU8::new(0));

    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "receiver".to_string(),
            phase: "waiting".to_string(),
            message: format!("Waiting on port {} for workspace \"{}\"", port, target_workspace_name),
            bytes_sent: None,
            bytes_total: None,
            peer_name: None,
        },
    );

    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                accept_res = listener.accept() => {
                    match accept_res {
                        Ok((stream, _addr)) => {
                            let app_conn = app_clone.clone();
                            let expected_pin = pin_clone.clone();
                            let ws_id = ws_id_clone.clone();
                            let ws_name = ws_name_clone.clone();
                            let dev_name = device_clone.clone();
                            let attempts = failed_attempts.clone();
                            let tx_lockout = shutdown_tx.clone();

                            tauri::async_runtime::spawn(async move {
                                if let Err(err) = handle_incoming_connection(
                                    stream,
                                    &app_conn,
                                    &expected_pin,
                                    &ws_id,
                                    &ws_name,
                                    &dev_name,
                                    &attempts,
                                    &tx_lockout,
                                ).await {
                                    emit_status(
                                        &app_conn,
                                        LanTransferStatusEvent {
                                            role: "receiver".to_string(),
                                            phase: "error".to_string(),
                                            message: err,
                                            bytes_sent: None,
                                            bytes_total: None,
                                            peer_name: None,
                                        },
                                    );
                                }
                            });
                        }
                        Err(_) => break,
                    }
                }
            }
        }
    });

    Ok(WaitingInfo {
        port,
        pin,
        device_name: resolved_device,
        target_workspace_id,
        target_workspace_name,
    })
}

async fn write_http_response(
    stream: &mut TcpStream,
    status_line: &str,
    body_json: &str,
) -> Result<(), String> {
    let response = format!(
        "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        body_json.len(),
        body_json
    );
    stream
        .write_all(response.as_bytes())
        .await
        .map_err(|e| format!("Failed to write HTTP response: {}", e))
}

#[allow(clippy::too_many_arguments)]
async fn handle_incoming_connection(
    mut stream: TcpStream,
    app: &AppHandle,
    expected_pin: &str,
    target_workspace_id: &str,
    target_workspace_name: &str,
    device_name: &str,
    failed_attempts: &AtomicU8,
    shutdown_tx: &watch::Sender<bool>,
) -> Result<(), String> {
    let mut header_buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let header_end;

    loop {
        let n = stream
            .read(&mut tmp)
            .await
            .map_err(|e| format!("Connection read error: {}", e))?;
        if n == 0 {
            return Ok(());
        }
        header_buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = header_buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if header_buf.len() > 32 * 1024 {
            let _ = write_http_response(&mut stream, "431 Request Header Fields Too Large", r#"{"error":"Headers too large"}"#).await;
            return Ok(());
        }
    }

    let header_text = String::from_utf8_lossy(&header_buf[..header_end]);
    let mut lines = header_text.split("\r\n");
    let request_line = lines.next().unwrap_or("");
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts.next().unwrap_or("");

    let mut headers: HashMap<String, String> = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    if method == "GET" && path == "/status" {
        let body = serde_json::json!({
            "status": "waiting",
            "device": device_name,
            "workspace": target_workspace_name,
        })
        .to_string();
        write_http_response(&mut stream, "200 OK", &body).await?;
        return Ok(());
    }

    if method != "POST" || path != "/transfer" {
        write_http_response(&mut stream, "404 Not Found", r#"{"error":"Not found"}"#).await?;
        return Ok(());
    }

    let provided_pin = headers.get("x-pairing-pin").map(|s| s.as_str()).unwrap_or("");
    if !constant_time_eq(provided_pin.as_bytes(), expected_pin.as_bytes()) {
        let count = failed_attempts.fetch_add(1, Ordering::SeqCst) + 1;
        if count >= MAX_PIN_FAILURES {
            let _ = write_http_response(
                &mut stream,
                "429 Too Many Requests",
                r#"{"error":"Too many invalid PIN attempts. Receiver locked."}"#,
            )
            .await;
            let _ = shutdown_tx.send(true);
            return Err("Too many invalid PIN attempts. Receiver stopped for security.".to_string());
        }
        write_http_response(
            &mut stream,
            "401 Unauthorized",
            r#"{"error":"Invalid pairing PIN"}"#,
        )
        .await?;
        return Ok(());
    }

    let content_length: usize = headers
        .get("content-length")
        .and_then(|s| s.parse::<usize>().ok())
        .ok_or_else(|| "Missing Content-Length header".to_string())?;

    if content_length > MAX_PAYLOAD_BYTES {
        write_http_response(
            &mut stream,
            "413 Payload Too Large",
            r#"{"error":"Payload exceeds 64 MiB limit"}"#,
        )
        .await?;
        return Err("Rejected incoming payload exceeding 64 MiB limit.".to_string());
    }

    let sender_device = headers
        .get("x-sender-device")
        .cloned()
        .unwrap_or_else(|| "Unknown Device".to_string());

    let mut body = Vec::with_capacity(content_length);
    let already_read = &header_buf[header_end..];
    body.extend_from_slice(&already_read[..already_read.len().min(content_length)]);

    emit_status(
        app,
        LanTransferStatusEvent {
            role: "receiver".to_string(),
            phase: "receiving".to_string(),
            message: format!("Receiving workspace data from {}...", sender_device),
            bytes_sent: Some(body.len()),
            bytes_total: Some(content_length),
            peer_name: Some(sender_device.clone()),
        },
    );

    while body.len() < content_length {
        let remaining = content_length - body.len();
        let to_read = remaining.min(tmp.len());
        let n = stream
            .read(&mut tmp[..to_read])
            .await
            .map_err(|e| format!("Failed reading transfer body: {}", e))?;
        if n == 0 {
            return Err("Sender disconnected before transfer completed.".to_string());
        }
        body.extend_from_slice(&tmp[..n]);
        emit_status(
            app,
            LanTransferStatusEvent {
                role: "receiver".to_string(),
                phase: "receiving".to_string(),
                message: format!("Receiving from {}...", sender_device),
                bytes_sent: Some(body.len()),
                bytes_total: Some(content_length),
                peer_name: Some(sender_device.clone()),
            },
        );
    }

    let payload_json = String::from_utf8(body)
        .map_err(|_| "Incoming payload is not valid UTF-8 JSON.".to_string())?;

    write_http_response(&mut stream, "200 OK", r#"{"ok":true}"#).await?;

    emit_status(
        app,
        LanTransferStatusEvent {
            role: "receiver".to_string(),
            phase: "importing".to_string(),
            message: format!("Importing files from {}...", sender_device),
            bytes_sent: Some(content_length),
            bytes_total: Some(content_length),
            peer_name: Some(sender_device.clone()),
        },
    );

    let _ = app.emit(
        EVENT_INCOMING_BUNDLE,
        IncomingBundleEvent {
            target_workspace_id: target_workspace_id.to_string(),
            sender_device,
            payload_json,
        },
    );

    Ok(())
}

#[tauri::command]
pub async fn lan_stop_waiting(
    app: AppHandle,
    state: State<'_, LanTransferState>,
) -> Result<(), String> {
    state.stop_receiver_internal().await;
    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "idle".to_string(),
            phase: "idle".to_string(),
            message: "Stopped waiting.".to_string(),
            bytes_sent: None,
            bytes_total: None,
            peer_name: None,
        },
    );
    Ok(())
}

#[tauri::command]
pub async fn lan_scan_devices(
    app: AppHandle,
    timeout_ms: Option<u64>,
    state: State<'_, LanTransferState>,
) -> Result<Vec<DiscoveredDevice>, String> {
    state.ensure_enabled()?;

    let scan_duration = Duration::from_millis(timeout_ms.unwrap_or(2500).clamp(500, 10_000));
    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "sender".to_string(),
            phase: "scanning".to_string(),
            message: "Scanning LAN for waiting devices...".to_string(),
            bytes_sent: None,
            bytes_total: None,
            peer_name: None,
        },
    );

    let mdns = ServiceDaemon::new()
        .map_err(|e| format!("Failed to start mDNS scanner: {}", e))?;
    let receiver = mdns
        .browse(SERVICE_TYPE)
        .map_err(|e| format!("Failed to browse mDNS services: {}", e))?;

    let mut found: HashMap<String, DiscoveredDevice> = HashMap::new();
    let deadline = tokio::time::Instant::now() + scan_duration;

    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            break;
        }
        match tokio::time::timeout(remaining, receiver.recv_async()).await {
            Ok(Ok(event)) => {
                if let ServiceEvent::ServiceResolved(info) = event {
                    let addrs = info.get_addresses();
                    let preferred_ip = addrs
                        .iter()
                        .map(|a| a.to_ip_addr())
                        .find(|ip| matches!(ip, IpAddr::V4(v4) if !v4.is_loopback()))
                        .or_else(|| addrs.iter().map(|a| a.to_ip_addr()).find(|ip| !ip.is_loopback()))
                        .or_else(|| addrs.iter().map(|a| a.to_ip_addr()).next());

                    if let Some(ip) = preferred_ip {
                        let props = info.get_properties();
                        let device_name = props
                            .get_property_val_str("device")
                            .unwrap_or_else(|| info.get_fullname())
                            .to_string();
                        let workspace_name = props
                            .get_property_val_str("workspace")
                            .unwrap_or("Workspace")
                            .to_string();
                        let status = props
                            .get_property_val_str("status")
                            .unwrap_or("waiting")
                            .to_string();

                        let dev = DiscoveredDevice {
                            id: info.get_fullname().to_string(),
                            device_name,
                            workspace_name,
                            host: ip.to_string(),
                            port: info.get_port(),
                            status,
                        };
                        found.insert(dev.id.clone(), dev.clone());
                        let _ = app.emit(EVENT_DEVICE_FOUND, dev);
                    }
                }
            }
            Ok(Err(_)) | Err(_) => break,
        }
    }

    let _ = mdns.stop_browse(SERVICE_TYPE);
    let _ = mdns.shutdown();

    let list: Vec<DiscoveredDevice> = found.into_values().collect();
    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "sender".to_string(),
            phase: "idle".to_string(),
            message: format!("Scan finished. Found {} device(s).", list.len()),
            bytes_sent: None,
            bytes_total: None,
            peer_name: None,
        },
    );

    Ok(list)
}

#[tauri::command]
pub async fn lan_send_bundle(
    app: AppHandle,
    host: String,
    port: u16,
    pin: String,
    sender_device: Option<String>,
    payload_json: String,
    state: State<'_, LanTransferState>,
) -> Result<(), String> {
    state.ensure_enabled()?;

    let sender_name = sender_device
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(default_device_name);

    let payload_bytes = payload_json.as_bytes();
    let total_len = payload_bytes.len();
    if total_len > MAX_PAYLOAD_BYTES {
        return Err("Workspace bundle exceeds 64 MiB transfer limit.".to_string());
    }

    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "sender".to_string(),
            phase: "connecting".to_string(),
            message: format!("Connecting to {}:{}...", host, port),
            bytes_sent: Some(0),
            bytes_total: Some(total_len),
            peer_name: Some(host.clone()),
        },
    );

    let mut stream = tokio::time::timeout(
        Duration::from_secs(10),
        TcpStream::connect((host.as_str(), port)),
    )
    .await
    .map_err(|_| format!("Timed out connecting to {}:{}", host, port))?
    .map_err(|e| format!("Failed to connect to {}:{}: {}", host, port, e))?;

    let header = format!(
        "POST /transfer HTTP/1.1\r\nHost: {}:{}\r\nContent-Type: application/json\r\nX-Pairing-Pin: {}\r\nX-Sender-Device: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        host,
        port,
        pin.trim(),
        sender_name,
        total_len
    );

    stream
        .write_all(header.as_bytes())
        .await
        .map_err(|e| format!("Failed sending transfer header: {}", e))?;

    let mut sent = 0usize;
    for chunk in payload_bytes.chunks(64 * 1024) {
        stream
            .write_all(chunk)
            .await
            .map_err(|e| format!("Failed sending transfer data: {}", e))?;
        sent += chunk.len();
        emit_status(
            &app,
            LanTransferStatusEvent {
                role: "sender".to_string(),
                phase: "transferring".to_string(),
                message: format!("Sending workspace ({} / {} bytes)...", sent, total_len),
                bytes_sent: Some(sent),
                bytes_total: Some(total_len),
                peer_name: Some(host.clone()),
            },
        );
    }
    let _ = stream.flush().await;

    let mut resp_buf = Vec::new();
    stream
        .read_to_end(&mut resp_buf)
        .await
        .map_err(|e| format!("Failed reading receiver response: {}", e))?;
    let resp_str = String::from_utf8_lossy(&resp_buf);
    let status_line = resp_str.lines().next().unwrap_or("");

    if !status_line.contains("200") {
        let body = resp_str.split("\r\n\r\n").nth(1).unwrap_or("Transfer rejected");
        let msg = format!("Receiver rejected transfer ({}): {}", status_line, body);
        emit_status(
            &app,
            LanTransferStatusEvent {
                role: "sender".to_string(),
                phase: "error".to_string(),
                message: msg.clone(),
                bytes_sent: Some(sent),
                bytes_total: Some(total_len),
                peer_name: Some(host),
            },
        );
        return Err(msg);
    }

    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "sender".to_string(),
            phase: "completed".to_string(),
            message: "Transfer completed successfully.".to_string(),
            bytes_sent: Some(total_len),
            bytes_total: Some(total_len),
            peer_name: Some(host),
        },
    );

    Ok(())
}

#[tauri::command]
pub fn lan_report_import_result(
    app: AppHandle,
    success: bool,
    message: String,
    peer_name: Option<String>,
) {
    emit_status(
        &app,
        LanTransferStatusEvent {
            role: "receiver".to_string(),
            phase: if success { "completed" } else { "error" }.to_string(),
            message,
            bytes_sent: None,
            bytes_total: None,
            peer_name,
        },
    );
}
