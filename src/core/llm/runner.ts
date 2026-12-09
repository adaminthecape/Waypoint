import { PipelineError } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import { localTimestamp } from '../utils/time.js';
import type { App } from '../domain/AppService.js';
import { type StageAgent } from './types.js';
import { openAiLlmClient, type ChatMessage, type ChatReply, type LlmClient, type ToolCall } from './openai.js';
import type { LlmBackend } from './backend.js';
import type { ThinkingLevel } from './thinking.js';
import type { ToolContext, ToolRegistry } from './tools/index.js';
import { InstanceFile } from '../pipeline/instances/types.js';

const MAX_AUDIT_MESSAGE_LENGTH = 200;
const MAX_TOOL_DETAIL_LENGTH = 120;
/** A stage agent replies with this exact text to skip writing a Remarks line. */
export const NO_REMARK = 'NO_REMARK';

export interface AgentRuntime {
	provider: string;
	/** Which implementation answers. Omitted means `http`. */
	backend?: LlmBackend;
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	model: string;
	maxIterations: number;
	timeoutMs: number;
	/** Omitted when undefined, so the provider's own default applies. */
	thinking?: ThinkingLevel;
	/** Receives text fragments as the model streams them. Earlier iterations may send text that a later iteration replaces. */
	onContentDelta?: (text: string) => void;
	tools: ToolRegistry;
	llm?: LlmClient;
}

/** One tool call the agent made. `detail` is the tool's result, or the error, shortened for display. */
export interface ToolEvent {
	name: string;
	ok: boolean;
	detail: string;
}

export interface AgentRunResult {
	reply: string;
	toolCalls: number;
	toolErrors: number;
	toolEvents: ToolEvent[];
	/** `null` when the model did no reasoning in this run. */
	reasoning: ReasoningSummary | null;
}

/** Reasoning spent across a run. `estimated` is true when the provider did not report a count. */
export interface ReasoningSummary {
	tokens: number;
	estimated: boolean;
}

/**
 * Utilities for managing agent conversations, including running tool calls, parsing arguments, and tracking reasoning.
 */
export class AgentConversationUtils {
	private CHARS_PER_ESTIMATED_TOKEN = 4;

	static truncate(text: string, max: number): string {
		return text.length > max ? `${text.slice(0, max - 3)}...` : text;
	}

	/** Returns the reasoning used by one reply, or `null` when the model did not reason. */
	private reasoningOf(reply: ChatReply): ReasoningSummary | null {
		if (reply.reasoningTokens != null) {
			return { tokens: reply.reasoningTokens, estimated: false };
		}
		if (reply.reasoning) {
			return {
				tokens: Math.ceil(reply.reasoning.length / this.CHARS_PER_ESTIMATED_TOKEN),
				estimated: true,
			};
		}
		return null;
	}

	private parseArguments(raw: string): unknown {
		if (raw.trim() === '') {
			return {};
		}
		return parseJson(raw, 'Tool arguments');
	}

	async runToolCall(
		call: ToolCall,
		allowedTools: string[],
		runtime: AgentRuntime,
		ctx: ToolContext,
	): Promise<{ content: string; isError: boolean }> {
		const tool = runtime.tools[call.name];
		if (!allowedTools.includes(call.name) || tool === undefined) {
			return {
				content: `Error: tool "${call.name}" is not available to this agent.`,
				isError: true,
			};
		} 

		let args: unknown;
		try {
			args = this.parseArguments(call.arguments);
		} catch {
			return { content: 'Error: Invalid arguments: arguments must be valid JSON.', isError: true };
		}

		try {
			const result = await tool.invoke(args, ctx);
			return { content: JSON.stringify(result ?? null), isError: false };
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			return { content: `Error: ${message}`, isError: true };
		}
	}

	/** Throws a configuration error before any file is read or any request is sent. In-browser models need no base URL or key. */
	assertProviderConfigured(runtime: AgentRuntime): void {
		if (runtime.backend === 'in-browser') return;
		const missing: string[] = [];
		if (runtime.baseUrl === '') missing.push('a base URL');
		if (runtime.apiKey === '') missing.push('an API key');
		if (missing.length > 0) {
			throw new PipelineError(
				`AI integration "${runtime.provider}" is missing ${missing.join(' and ')}. Configure it in Settings.`,
				'invalid'
			);
		}
	}

	/**
	 * Runs the tool-calling loop until the model replies without tool calls. `messages` is extended
	 * in place. Only the tools named in `allowedTools` may run.
	 */
	async runConversation(
		messages: ChatMessage[],
		allowedTools: string[],
		runtime: AgentRuntime,
		ctx: ToolContext,
	): Promise<AgentRunResult> {
		this.assertProviderConfigured(runtime);
		const toolDefinitions = allowedTools.map((name) => runtime.tools[name].definition);
		let toolCalls = 0;
		let toolErrors = 0;
		const toolEvents: ToolEvent[] = [];
		let reasoningTokens = 0;
		let reasoningEstimated = false;
		let reasoned = false;

		const client = runtime.llm ?? openAiLlmClient;
		for (let iteration = 0; iteration < runtime.maxIterations; iteration++) {
			const reply = await client.chat({
				backend: runtime.backend,
				baseUrl: runtime.baseUrl,
				apiKey: runtime.apiKey,
				apiKeyRef: runtime.apiKeyRef,
				model: runtime.model,
				messages,
				tools: toolDefinitions,
				timeoutMs: runtime.timeoutMs,
				thinking: runtime.thinking,
				onContentDelta: runtime.onContentDelta,
			});
			const used = this.reasoningOf(reply);
			if (used !== null) {
				reasoned = true;
				reasoningTokens += used.tokens;
				reasoningEstimated ||= used.estimated;
			}
			messages.push({
				role: 'assistant',
				content: reply.content,
				toolCalls: reply.toolCalls,
				reasoning: reply.reasoning ?? null,
			});

			if (reply.toolCalls.length === 0) {
				const text = reply.content.trim();
				if (text === '') {
					throw new PipelineError('Agent returned an empty reply.');
				}
				const reasoning = reasoned
					? { tokens: reasoningTokens, estimated: reasoningEstimated }
					: null;
				return { reply: text, toolCalls, toolErrors, toolEvents, reasoning };
			}

			for (const call of reply.toolCalls) {
				const result = await this.runToolCall(call, allowedTools, runtime, ctx);
				toolCalls++;
				if (result.isError) {
					toolErrors++;
				}
				toolEvents.push({
					name: call.name,
					ok: !result.isError,
					detail: AgentConversationUtils.truncate(result.content, MAX_TOOL_DETAIL_LENGTH),
				});
				messages.push({ role: 'tool', toolCallId: call.id, content: result.content });
			}
		}

		throw new PipelineError(
			`Stopped after ${runtime.maxIterations} iterations without a final reply.`,
		);
	}

}

/**
 * Handles running stage agents for specific instances, including building context messages, executing agent conversations, and managing tool calls and reasoning tracking.
 */
export class StageRunner {
	private app: App;
	private wid: string;

	constructor(app: App, wid: string) {
		this.app = app;
		this.wid = wid;
	}

	async buildContextMessage(ref: InstanceFile): Promise<string> {
		const categoryMeta = await this.app.categories().loadCategoryMetadata(this.wid, ref.category);
		const data = JSON.stringify(await this.app.categories().loadCategoryData(this.wid, ref.category), null, 2);
		const reminders = JSON.stringify(
			await this.app.reminders().listCategoryReminders(this.wid, ref.category, ref.id),
			null,
			2,
		);
		const instance = (await this.app.instances().getInstanceDocument(this.wid, ref.category, ref.stage, ref.id)).getText();
		return [
			`=== Category: ${ref.category} ===`,
			JSON.stringify(categoryMeta, null, 2),
			'',
			'=== Category data ===',
			data,
			'',
			`=== Reminders for instance ${ref.id} ===`,
			reminders,
			'',
			`=== Instance ${ref.id} (stage: ${ref.stage}) ===`,
			instance,
		].join('\n');
	}

	/** Runs a stage agent for one instance. */
	async runAgent(
		ref: InstanceFile,
		agent: StageAgent,
		runtime: AgentRuntime,
	): Promise<AgentRunResult> {
		const utils = new AgentConversationUtils();
		utils.assertProviderConfigured(runtime);
		const messages: ChatMessage[] = [
			{ role: 'system', content: agent.systemPrompt },
			{ role: 'user', content: await this.buildContextMessage(ref) },
		];
		const ctx: ToolContext = {
			app: this.app,
			wid: this.wid,
			category: ref.category,
			id: ref.id,
			stage: ref.stage,
		};
		return utils.runConversation(messages, agent.tools, runtime, ctx);
	}

	async audit(ref: InstanceFile, notes: string) {
		await this.app.appendToAuditLog(this.wid, { category: ref.category, stage: ref.stage, id: ref.id, notes });
	}

	/**
	 * Runs the stage agent for an instance that has just been moved or created. Writes the reply to
	 * `## Remarks` unless the reply contains `NO_REMARK`, and audits the outcome. A missing agent file is a no-op. A failed agent keeps the
	 * move and throws, so the CLI exits with status 1.
	 */
	async runStageAgent(ref: InstanceFile, runtime: AgentRuntime, done: string): Promise<void> {
		try {
			const agent = await this.app.agents().loadAgent(this.wid, ref.category, ref.stage, runtime.tools);
			if (agent === null) {
				return;
			}
			const result = await this.runAgent(ref, agent, runtime);
			if (!result.reply.includes(NO_REMARK)) {
				const remark = result.reply.replace(/\s*\r?\n\s*/g, ' ');
				await this.app.instances().appendInstanceLine(
					this.wid,
					ref.category,
					ref.stage,
					ref.id,
					'Remarks',
					`- ${localTimestamp()} ${remark}`,
				);
			}
			await this.audit(ref, `agent ok tool_calls=${result.toolCalls} tool_errors=${result.toolErrors}`);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			await this.audit(ref, `agent error: ${AgentConversationUtils.truncate(message, MAX_AUDIT_MESSAGE_LENGTH)}`);
			throw new PipelineError(`${done}, but the ${ref.stage} agent failed: ${message}`);
		}
	}
}