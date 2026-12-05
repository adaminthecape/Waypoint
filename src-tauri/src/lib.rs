mod lan_transfer;
mod stt;

use serde::{Deserialize, Serialize};
use std::time::Duration;

const KEYRING_SERVICE: &str = "agent-pipeline";

fn resolve_secret_value(key: &str) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.get_password() {
        Ok(secret) if !secret.trim().is_empty() => return Ok(Some(secret)),
        Ok(_) | Err(keyring::Error::NoEntry) => {}
        Err(e) => return Err(format!("Failed to read secret {}: {}", trimmed, e)),
    }
    match std::env::var(trimmed) {
        Ok(val) if !val.trim().is_empty() => Ok(Some(val)),
        _ => Ok(None),
    }
}

#[tauri::command]
fn get_env_var(key: String) -> Result<String, String> {
    std::env::var(&key).map_err(|_| format!("Environment variable {} not found", key))
}

#[tauri::command]
fn get_secret(key: String) -> Result<Option<String>, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read secret {}: {}", trimmed, e)),
    }
}

#[tauri::command]
fn set_secret(key: String, value: String) -> Result<(), String> {
    let trimmed_key = key.trim();
    if trimmed_key.is_empty() {
        return Err("Secret key name cannot be empty".to_string());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed_key)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed_key, e))?;
    entry
        .set_password(&value)
        .map_err(|e| format!("Failed to save secret {}: {}", trimmed_key, e))
}

#[tauri::command]
fn delete_secret(key: String) -> Result<(), String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, trimmed)
        .map_err(|e| format!("Failed to open keyring entry {}: {}", trimmed, e))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Failed to delete secret {}: {}", trimmed, e)),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmToolDefinition {
    name: String,
    description: String,
    parameters: serde_json::Value,
}

#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct LlmToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatMessage {
    role: String,
    content: String,
    tool_calls: Option<Vec<LlmToolCall>>,
    tool_call_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatRequest {
    base_url: String,
    api_key_ref: String,
    model: String,
    messages: Vec<LlmChatMessage>,
    tools: Vec<LlmToolDefinition>,
    timeout_ms: u64,
    thinking: Option<serde_json::Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LlmChatReply {
    content: String,
    reasoning: Option<String>,
    reasoning_tokens: Option<u64>,
    tool_calls: Vec<LlmToolCall>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LlmListModelsRequest {
    base_url: String,
    api_key_ref: String,
    timeout_ms: u64,
}

fn format_reqwest_error(err: &reqwest::Error, base_url: &str, timeout_ms: u64) -> String {
    if err.is_timeout() {
        return format!("The AI provider did not respond within {} ms.", timeout_ms);
    }
    if err.is_connect() {
        return format!("Cannot reach the AI provider at {} ({}).", base_url, err);
    }
    format!("AI request failed: {}", err)
}

#[tauri::command]
async fn llm_list_models(request: LlmListModelsRequest) -> Result<Vec<String>, String> {
    let api_key = resolve_secret_value(&request.api_key_ref)?;
    let base = request.base_url.trim_end_matches('/');
    let url = format!("{}/models", base);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(request.timeout_ms))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let mut req = client.get(&url);
    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }
    let response = req
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e, &request.base_url, request.timeout_ms))?;

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(200).collect();
        return Err(format!("The AI provider returned HTTP {}: {}", status.as_u16(), snippet));
    }

    let payload: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse models response: {}", e))?;
    let mut ids: Vec<String> = payload
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("id").and_then(|v| v.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();
    ids.sort();
    Ok(ids)
}

#[tauri::command]
async fn llm_chat(request: LlmChatRequest) -> Result<LlmChatReply, String> {
    let api_key = resolve_secret_value(&request.api_key_ref)?
        .ok_or_else(|| format!("Missing API key for credential ref \"{}\".", request.api_key_ref))?;

    let wire_messages: Vec<serde_json::Value> = request
        .messages
        .iter()
        .map(|msg| match msg.role.as_str() {
            "assistant" => {
                let mut obj = serde_json::json!({
                    "role": "assistant",
                    "content": msg.content,
                });
                if let Some(calls) = &msg.tool_calls
                    && !calls.is_empty()
                {
                    let wire_calls: Vec<serde_json::Value> = calls
                        .iter()
                        .map(|c| {
                            serde_json::json!({
                                "id": c.id,
                                "type": "function",
                                "function": {
                                    "name": c.name,
                                    "arguments": c.arguments,
                                }
                            })
                        })
                        .collect();
                    obj["tool_calls"] = serde_json::Value::Array(wire_calls);
                }
                obj
            }
            "tool" => serde_json::json!({
                "role": "tool",
                "tool_call_id": msg.tool_call_id.clone().unwrap_or_default(),
                "content": msg.content,
            }),
            _ => serde_json::json!({
                "role": msg.role,
                "content": msg.content,
            }),
        })
        .collect();

    let mut body = serde_json::json!({
        "model": request.model,
        "messages": wire_messages,
        "stream": false,
    });

    if !request.tools.is_empty() {
        let wire_tools: Vec<serde_json::Value> = request
            .tools
            .iter()
            .map(|t| {
                serde_json::json!({
                    "type": "function",
                    "function": {
                        "name": t.name,
                        "description": t.description,
                        "parameters": t.parameters,
                    }
                })
            })
            .collect();
        body["tools"] = serde_json::Value::Array(wire_tools);
        body["tool_choice"] = serde_json::json!("required");
    }

    if let Some(thinking) = &request.thinking {
        let effort = match thinking {
            serde_json::Value::Bool(false) => serde_json::json!("none"),
            other => other.clone(),
        };
        body["reasoning_effort"] = effort;
    }

    let base = request.base_url.trim_end_matches('/');
    let url = format!("{}/chat/completions", base);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_millis(request.timeout_ms))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let response = client
        .post(&url)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e, &request.base_url, request.timeout_ms))?;

    let status = response.status();
    if !status.is_success() {
        let err_body = response.text().await.unwrap_or_default();
        let snippet: String = err_body.chars().take(200).collect();
        return Err(format!("The AI provider returned HTTP {}: {}", status.as_u16(), snippet));
    }

    let completion: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse AI response: {}", e))?;

    let message = completion
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .ok_or_else(|| "The AI provider returned an unexpected response.".to_string())?;

    let content = message
        .get("content")
        .and_then(|c| c.as_str())
        .unwrap_or("")
        .to_string();

    let reasoning = message
        .get("reasoning")
        .and_then(|r| r.as_str())
        .map(String::from);

    let reasoning_tokens = completion
        .get("usage")
        .and_then(|u| u.get("completion_tokens_details"))
        .and_then(|d| d.get("reasoning_tokens"))
        .and_then(|t| t.as_u64());

    let tool_calls: Vec<LlmToolCall> = message
        .get("tool_calls")
        .and_then(|tc| tc.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|call| call.get("type").and_then(|t| t.as_str()) == Some("function"))
                .filter_map(|call| {
                    let id = call.get("id")?.as_str()?.to_string();
                    let func = call.get("function")?;
                    let name = func.get("name")?.as_str()?.to_string();
                    let arguments = func.get("arguments")?.as_str()?.to_string();
                    Some(LlmToolCall { id, name, arguments })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(LlmChatReply {
        content,
        reasoning,
        reasoning_tokens,
        tool_calls,
    })
}

#[tauri::command]
fn open_in_file_explorer(path: String) -> Result<(), String> {
    let target = std::path::Path::new(&path);
    if !target.exists() {
        return Err(format!("Folder does not exist: {}", path));
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("explorer");
        c.arg(&path);
        c
    };

    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = std::process::Command::new("open");
        c.arg(&path);
        c
    };

    #[cfg(all(unix, not(target_os = "macos")))]
    let mut cmd = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&path);
        c
    };

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to open file explorer: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .setup(|app| {
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .build(),
            )?;
            Ok(())
        })
        .manage(lan_transfer::LanTransferState::new())
        .manage(stt::SttState::new())
        .plugin(tauri_plugin_fs::init());

    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_stt::init());

    builder
        .invoke_handler(tauri::generate_handler![
            get_env_var,
            get_secret,
            set_secret,
            delete_secret,
            llm_chat,
            llm_list_models,
            open_in_file_explorer,
            lan_transfer::lan_set_enabled,
            lan_transfer::lan_start_waiting,
            lan_transfer::lan_stop_waiting,
            lan_transfer::lan_scan_devices,
            lan_transfer::lan_send_bundle,
            lan_transfer::lan_report_import_result,
            stt::stt_list_models,
            stt::stt_transcribe
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
