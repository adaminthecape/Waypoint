import type { App } from '../domain/AppService.js';
import type { ChatHistoryTurn } from '../pipeline/chat-history.js';
import { ChatAgent, type ChatInput } from './chat.js';
import type { AgentRuntime } from './runner.js';

export type ChatWithInstanceInput = Omit<ChatInput, 'history'>;

/**
 * Runs chat turns for one workspace, with saved history. Stage agents run through AiQueue.
 * Storage goes through App. The conversation mechanics stay in ChatAgent.
 */
export class AgentOrchestrator {
	private app: App;
	private wid: string;

	constructor(app: App, wid: string) {
		this.app = app;
		this.wid = wid;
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
