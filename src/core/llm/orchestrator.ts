import type { App } from '../domain/AppService.js';
import type { ChatHistoryTurn } from '../pipeline/chat-history.js';
import type { InstanceFile } from '../pipeline/instances/types.js';
import { ChatAgent, type ChatInput } from './chat.js';
import { StageRunner, type AgentRuntime } from './runner.js';

export type ChatWithInstanceInput = Omit<ChatInput, 'history'>;

/**
 * Runs agent work for one workspace: stage agents after a move, and chat turns with saved history.
 * Storage goes through App. The conversation mechanics stay in StageRunner and ChatAgent.
 */
export class AgentOrchestrator {
	private app: App;
	private wid: string;

	constructor(app: App, wid: string) {
		this.app = app;
		this.wid = wid;
	}

	/** Runs the stage agent for an instance that has just been moved or created. */
	async runStageAgent(ref: InstanceFile, runtime: AgentRuntime, done: string): Promise<void> {
		return new StageRunner(this.app, this.wid).runStageAgent(ref, runtime, done);
	}

	/** Sends one message in an instance's chat, with its saved history, and saves the new turns. */
	async chatWithInstance(input: ChatWithInstanceInput, runtime: AgentRuntime) {
		const saved = await this.app.instances().loadChatHistory(this.wid, input.category, input.id);
		const chat = new ChatAgent(this.app, this.wid, runtime);
		const result = await chat.runChatTurn({
			...input,
			history: saved.map(({ role, text }) => ({ role, text })),
		});
		await this.app.instances().appendChatHistory(this.wid, input.category, input.id, [
			{ role: 'user', text: input.message },
			{ role: 'assistant', text: result.reply, tools: result.toolEvents },
		]);
		return {
			reply: result.reply,
			reasoning: result.reasoning,
			toolEvents: result.toolEvents,
			toolErrors: result.toolErrors,
		};
	}

	loadChatHistory(category: string, id: string): Promise<ChatHistoryTurn[]> {
		return this.app.instances().loadChatHistory(this.wid, category, id);
	}

	clearChatHistory(category: string, id: string): Promise<void> {
		return this.app.instances().clearChatHistory(this.wid, category, id);
	}
}
