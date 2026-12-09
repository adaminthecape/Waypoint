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
			'unmark_checklist_item_done',
			'record_event',
			'add_tags',
			'add_to_template_checklist',
			'add_to_template',
			'set_category_data',
			'set_reminder',
			'snooze_reminder',
		],
		systemPrompt: [
			'You are helping the user with one task instance.',
			'The context message holds the category, its data, and the current instance file.',
			'Base answers on that context. If the answer is not in it, say so instead of guessing.',
			'Use a tool only when the user asks for a change to the instance, its reminders, the category template, or the category data, and say what changed.',
			'Checklist tools already add a Timeline entry, so do not record those changes again with record_event.',
			'Use record_event only for a notable problem or achievement the user reports. Do not record ordinary conversation.',
			'Use add_tags when the user asks to tag the instance, with at most 5 tags per call. Tags are metadata only and do not change the instance text.',
			'Changes to the template apply only to instances created later. Changes to the category data apply to every instance from the next message.',
			'Keep replies short.',
		].join(' '),
	};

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

	async getMessages(
		agent: StageAgent,
		runner: StageRunner,
		instance: InstanceFile,
		history: ChatInput['history']
	): Promise<ChatMessage[]> {
		return [
			{ role: 'system', content: agent.systemPrompt },
			{ role: 'user', content: await runner.buildContextMessage(instance) },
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
		const history = await this.getMessages(agent, runner, instance, input.history);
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
