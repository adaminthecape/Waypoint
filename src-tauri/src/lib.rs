mod reminders;
mod secrets;
mod stt;

use serde::{Deserialize, Serialize};
use std::time::Duration;

#[tauri::command]
fn get_env_var(key: String) -> Result<String, String> {
    std::env::var(&key).map_err(|_| format!("Environment variable {} not found", key))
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
    let api_key = secrets::resolve_secret_value(&request.api_key_ref)?;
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
    let api_key = secrets::resolve_secret_value(&request.api_key_ref)?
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
            #[cfg(not(target_os = "android"))]
            reminders::setup_tray(app)?;
            reminders::spawn_scheduler(app.handle().clone());
            Ok(())
        })
        .manage(stt::SttState::new())
        .manage(reminders::ReminderState::new())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init());

    #[cfg(not(target_os = "android"))]
    let builder = builder.on_window_event(|window, event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            use tauri::Manager;
            if window
                .app_handle()
                .state::<reminders::ReminderState>()
                .should_fire_when_closed()
            {
                api.prevent_close();
                let _ = window.hide();
            }
        }
    });

    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_stt::init());

    builder
        .invoke_handler(tauri::generate_handler![
            get_env_var,
            secrets::get_secret,
            secrets::set_secret,
            secrets::delete_secret,
            llm_chat,
            llm_list_models,
            open_in_file_explorer,
            stt::stt_list_models,
            stt::stt_transcribe,
            reminders::sync_reminders,
            reminders::set_notification_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
