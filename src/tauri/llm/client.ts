import { invoke } from '@tauri-apps/api/core';
import type { ChatReply, ChatRequest, LlmClient, ModelListRequest } from '../../core/llm/openai.js';
import { PipelineError } from '../../core/utils/errors.js';

/**
 * Tauri LLM client that delegates HTTP requests to Rust commands so API keys
 * are resolved from the OS keyring in Rust and never sent from the WebView.
 */
export class TauriLlmClient implements LlmClient {
	async chat(request: ChatRequest): Promise<ChatReply> {
		if (!request.apiKeyRef) {
			throw new PipelineError('Missing API key reference for AI integration.', 'invalid');
		}
		try {
			return await invoke<ChatReply>('llm_chat', {
				request: {
					baseUrl: request.baseUrl,
					apiKeyRef: request.apiKeyRef,
					model: request.model,
					messages: request.messages,
					tools: request.tools,
					timeoutMs: request.timeoutMs,
					thinking: request.thinking ?? null,
				},
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(message);
		}
	}

	async listModels(request: ModelListRequest): Promise<string[]> {
		if (!request.apiKeyRef) {
			throw new PipelineError('Missing API key reference for AI integration.', 'invalid');
		}
		try {
			return await invoke<string[]>('llm_list_models', {
				request: {
					baseUrl: request.baseUrl,
					apiKeyRef: request.apiKeyRef,
					timeoutMs: request.timeoutMs,
				},
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(message);
		}
	}
}
