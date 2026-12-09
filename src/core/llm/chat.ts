import { type StageAgent } from './types.js';
import type { ChatMessage } from './openai.js';
import type { ThinkingLevel } from './thinking.js';
import {
	AgentConversationUtils,
	StageRunner,
	type AgentRunResult,
	type AgentRuntime,
} from './runner.js';
import type { ToolContext } from './tools/index.js';
import { PipelineError } from '../utils/errors.js';
import type { App } from '../domain/AppService.js';
import { InstanceFile } from '../pipeline/instances/types.js';

/** An earlier turn of the chat. Tool calls from earlier turns are not kept. */
export interface ChatTurn {
	role: 'user' | 'assistant';
	text: string;
}

export interface ChatInput {
	category: string;
	id: string;
	history?: ChatTurn[];
	message: string;
	/** Overrides the runtime's thinking level for this turn only. */
	thinking?: ThinkingLevel;
	/** When true, runs chat without any tools (plain text Q&A). */
	disableTools?: boolean;
}


export class ChatAgent {
	private app: App;
	private wid: string;
	private runtime: AgentRuntime;

	static MAX_AUDIT_MESSAGE_LENGTH = 200;

	static DEFAULT_CHAT_AGENT: StageAgent = {
		name: 'chat',
		description: 'Default chat about one task instance',
		tools: [
			'add_to_checklist',
			'mark_checklist_item_done',
			'set_reminder',
		],
		systemPrompt: [
			'You are helping the user with one task instance.',
			'The context message holds the category, its data, and the current instance file.',
			'Base answers on that context. If the answer is not in it, say so instead of guessing.',
			'Use a tool only when the user asks to add or complete checklist items or set a reminder, and say what changed.',
			'Keep replies short.',
		].join(' '),
	};

	static PLAIN_CHAT_SYSTEM_PROMPT = [
		'You are helping the user with one task.',
		'The context message holds the task document and any reminders.',
		"Answer the user's question directly based on that context. If the answer is not in it, say so instead of guessing.",
		'Keep replies short.',
	].join(' ');

	constructor(app: App, wid: string, runtime: AgentRuntime) {
		this.app = app;
		this.wid = wid;
		this.runtime = runtime;
	}

	async loadChatAgent(category: string): Promise<StageAgent> {
		const agent = await this.app.agents().loadAgent(this.wid, category, 'chat', this.runtime.tools);
		const resolvedAgent = agent ?? ChatAgent.DEFAULT_CHAT_AGENT;
		if (!resolvedAgent) {
			throw new PipelineError(`Chat agent for category "${category}" could not be found and no default is available.`, 'not_found');
		}
		return resolvedAgent;
	}

	async audit(instance: InstanceFile, notes: string) {
		notes = AgentConversationUtils.truncate(notes, ChatAgent.MAX_AUDIT_MESSAGE_LENGTH);
		await this.app.appendToAuditLog(this.wid, { category: instance.category, stage: instance.stage, id: instance.id, notes });
	}

	private async buildPlainContextMessage(instance: InstanceFile): Promise<string> {
		const doc = await this.app.instances().getInstanceDocument(this.wid, instance.category, instance.stage, instance.id);
		const reminders = await this.app.reminders().listCategoryReminders(this.wid, instance.category, instance.id);
		const parts = [`Task (category: ${instance.category}, stage: ${instance.stage}):`, doc.getText()];
		if (reminders.length > 0) {
			parts.push('', 'Reminders:', JSON.stringify(reminders, null, 2));
		}
		return parts.join('\n');
	}

	async getMessages(
		agent: StageAgent,
		runner: StageRunner,
		instance: InstanceFile,
		history: ChatInput['history'],
		options?: { disableTools?: boolean },
	): Promise<ChatMessage[]> {
		const systemPrompt = options?.disableTools ? ChatAgent.PLAIN_CHAT_SYSTEM_PROMPT : agent.systemPrompt;
		const contextMessage = options?.disableTools
			? await this.buildPlainContextMessage(instance)
			: await runner.buildContextMessage(instance);
		return [
			{ role: 'system', content: systemPrompt },
			{ role: 'user', content: contextMessage },
			...(history ?? []).map((turn) => ({ role: turn.role, content: turn.text })),
		];
	}

	appendUserMessage(
		history: ChatMessage[],
		message: string
	): ChatMessage[] {
		return [
			...history,
			{ role: 'user', content: message },
		];
	}

	getToolContext(instance: InstanceFile): ToolContext {
		return {
			app: this.app,
			wid: this.wid,
			category: instance.category,
			id: instance.id,
			stage: instance.stage,
		};
	}

	/**
	 * Sends one user message in a chat about an instance and returns the reply. The context is rebuilt
	 * on every turn, so the model sees the instance as it is now. Each turn is audited.
	 */
	async runChatTurn(
		input: ChatInput,
	): Promise<AgentRunResult> {
		const chat = new AgentConversationUtils();
		const runner = new StageRunner(this.app, this.wid);
		chat.assertProviderConfigured(this.runtime);
		const agent = await this.loadChatAgent(input.category);

		const instance = await this.app.instances().findInstanceRef(this.wid, input.category, input.id);
		const history = await this.getMessages(agent, runner, instance, input.history, {
			disableTools: input.disableTools,
		});
		const messages = this.appendUserMessage(history, input.message);
		const toolContext = this.getToolContext(instance);

		if (input.thinking) {
			this.runtime.thinking = input.thinking;
		}

		try {
			const tools = input.disableTools ? [] : agent.tools;
			const result = await chat.runConversation(
				messages,
				tools,
				this.runtime,
				toolContext,
			);
			await this.audit(instance, `chat ok tool_calls=${result.toolCalls} tool_errors=${result.toolErrors}`);
			return result;
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			await this.audit(instance, `chat error: ${message}`);
			throw err;
		}
	}
}
