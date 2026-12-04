import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIError } from 'openai';
import { PipelineError, errorCode } from '../utils/errors.js';
import type { ThinkingLevel } from './thinking.js';

/** The only module that imports `openai`. The rest of the app talks to the model through these types. */

export interface ToolDefinition {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
}

export interface ToolCall {
	id: string;
	name: string;
	/** Raw JSON text, exactly as the model produced it. */
	arguments: string;
}

export type ChatMessage =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string; reasoning?: string | null; toolCalls?: ToolCall[] }
	| { role: 'tool'; toolCallId: string; content: string };

export interface ChatRequest {
	/** OpenAI-compatible API root, including `/v1`, for example `http://localhost:11434/v1`. */
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	model: string;
	messages: ChatMessage[];
	tools: ToolDefinition[];
	timeoutMs: number;
	/** Omitted when undefined, so the provider's own default applies. `false` sends `none`. */
	thinking?: ThinkingLevel;
}

export interface ChatReply {
	content: string;
	reasoning?: string | null;
	/** Reasoning tokens the provider reports in `usage`. `null` when it does not report them. */
	reasoningTokens?: number | null;
	toolCalls: ToolCall[];
}

type WireMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type WireTool = OpenAI.Chat.Completions.ChatCompletionTool;
type WireToolCall = OpenAI.Chat.Completions.ChatCompletionMessageToolCall;
type ReasoningEffort = OpenAI.ReasoningEffort;

export interface ModelListRequest {
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	timeoutMs: number;
}

export interface LlmClient {
	chat(request: ChatRequest): Promise<ChatReply>;
	listModels(request: ModelListRequest): Promise<string[]>;
}

function createClient(request: ModelListRequest): OpenAI {
	return new OpenAI({
		baseURL: request.baseUrl.replace(/\/+$/, ''),
		apiKey: request.apiKey,
		timeout: request.timeoutMs,
		maxRetries: 0,
	});
}

/** Lists the model ids offered by an OpenAI-compatible endpoint, sorted by name. */
export async function listProviderModels(request: ModelListRequest): Promise<string[]> {
	try {
		const page = await createClient(request).models.list();
		return page.data.map((model) => model.id).sort();
	} catch (err) {
		throw toPipelineError(err, request);
	}
}

/** Sends one non-streaming chat request to an OpenAI-compatible endpoint. */
export async function chat(request: ChatRequest): Promise<ChatReply> {
	const client = createClient(request);

	let completion: OpenAI.Chat.Completions.ChatCompletion;
	try {
		completion = await client.chat.completions.create({
			model: request.model,
			messages: request.messages.map(toWireMessage),
			stream: false,
			...(request.tools.length > 0 ? {
				tools: request.tools.map(toWireTool),
				tool_choice: 'required'
			} : {}),
			...(request.thinking === undefined
				? {}
				: { reasoning_effort: toReasoningEffort(request.thinking) }),
		});
	} catch (err) {
		throw toPipelineError(err, request);
	}

	const message = completion.choices[0]?.message;
	if (message === undefined) {
		throw new PipelineError('The AI provider returned an unexpected response.');
	}
	return {
		content: message.content ?? '',
		reasoning:
			'reasoning' in message && typeof message.reasoning === 'string'
				? (message.reasoning ?? null)
				: null,
		reasoningTokens: completion.usage?.completion_tokens_details?.reasoning_tokens ?? null,
		toolCalls: (message.tool_calls ?? []).flatMap(fromWireToolCall),
	};
}

function toWireMessage(message: ChatMessage): WireMessage {
	switch (message.role) {
		case 'assistant':
			return {
				role: 'assistant',
				content: message.content,
				...(message.toolCalls && message.toolCalls.length > 0
					? { tool_calls: message.toolCalls.map(toWireToolCall) }
					: {}),
			};
		case 'tool':
			return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
		case 'system':
		case 'user':
			return { role: message.role, content: message.content };
	}
}

function toWireToolCall(call: ToolCall): WireToolCall {
	return {
		id: call.id,
		type: 'function',
		function: { name: call.name, arguments: call.arguments },
	};
}

function toWireTool(tool: ToolDefinition): WireTool {
	return {
		type: 'function',
		function: { name: tool.name, description: tool.description, parameters: tool.parameters },
	};
}

/** `false` turns thinking off, which the OpenAI-style `reasoning_effort` field spells `none`. */
function toReasoningEffort(level: ThinkingLevel): ReasoningEffort {
	return ['low', 'medium', 'high'].includes(level) ? level : 'low';
}

function fromWireToolCall(call: WireToolCall): ToolCall[] {
	if (call.type !== 'function') {
		return [];
	}
	return [{ id: call.id, name: call.function.name, arguments: call.function.arguments }];
}

function toPipelineError(err: unknown, request: ModelListRequest): PipelineError {
	if (err instanceof APIConnectionTimeoutError) {
		return new PipelineError(`The AI provider did not respond within ${request.timeoutMs} ms.`);
	}
	if (err instanceof APIConnectionError) {
		const detail = errorCode(err.cause) ?? errorCode(err) ?? err.message;
		return new PipelineError(`Cannot reach the AI provider at ${request.baseUrl} (${detail}).`);
	}
	if (err instanceof APIError) {
		return new PipelineError(
			`The AI provider returned HTTP ${err.status}: ${err.message.slice(0, 200)}`,
		);
	}
	const message = err instanceof Error ? err.message : String(err);
	return new PipelineError(`AI request failed: ${message}`);
}

export const openAiLlmClient: LlmClient = {
	chat,
	listModels: listProviderModels,
};
