import type {
	ChatReply,
	ChatRequest,
	LlmClient,
	ModelListRequest,
	ToolDefinition,
} from '../openai.js';
import {
	parseLocalReply,
	partialReplyText,
	toLocalMessages,
	TOOL_KEY_PREFIX,
	type LocalMessage,
} from './protocol.js';
import { toolValueGate, type ToolValueGate } from './tool-value-gate.js';

/** Models the in-browser backend can run. The host's runtime must know how to load each one. */
export const LOCAL_MODEL_CHOICES = ['onnx-community/Qwen3-0.6B-ONNX'] as const;

const LOCAL_MAX_NEW_TOKENS = 512;

export interface LocalGenerateRequest {
	modelId: string;
	messages: LocalMessage[];
	tools: ToolDefinition[];
	/** Text the model continues from. The runtime places it after the chat template's generation prompt. */
	prefill: string;
	/** Limits which tokens may be chosen while the tool value is being written. */
	gate: ToolValueGate;
	maxNewTokens: number;
	/** Receives the text generated after the prefill each time new text is available. */
	onText: (generated: string) => void;
}

/** The host's on-device model. Loading, tokenising and sampling belong to the host, not core. */
export interface LocalModelRuntime {
	/** Resolves with the text generated after the prefill. */
	generate(request: LocalGenerateRequest): Promise<string>;
}

/**
 * An `LlmClient` for on-device models. It writes the tool-call prefix itself, streams the reply
 * text, and ignores `baseUrl` and `apiKey`, which do not apply to a local model.
 */
export class LocalLlmClient implements LlmClient {
	constructor(private readonly runtime: LocalModelRuntime) {}

	async chat(request: ChatRequest): Promise<ChatReply> {
		const allowed = request.tools.map((tool) => tool.name);
		let emitted = '';
		const generated = await this.runtime.generate({
			modelId: request.model,
			messages: toLocalMessages(request.messages),
			tools: request.tools,
			prefill: TOOL_KEY_PREFIX,
			gate: toolValueGate(allowed),
			maxNewTokens: LOCAL_MAX_NEW_TOKENS,
			onText: (text) => {
				if (!request.onContentDelta) return;
				const reply = partialReplyText(text);
				if (reply.length > emitted.length) {
					request.onContentDelta(reply.slice(emitted.length));
					emitted = reply;
				}
			},
		});
		return parseLocalReply(generated, allowed, `local-${request.messages.length}`);
	}

	async listModels(_request: ModelListRequest): Promise<string[]> {
		return [...LOCAL_MODEL_CHOICES];
	}
}
