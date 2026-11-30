import { z } from 'zod';
import { PipelineError, formatZodIssues } from '../utils/errors.js';
import { localTimestamp } from '../utils/time.js';
import { WorkspaceFileApi } from '../file-api/WorkspaceFileApi.js';

const toolCallSchema = z.object({
	name: z.string(),
	ok: z.boolean(),
	detail: z.string(),
});

const chatTurnSchema = z.object({
	role: z.enum(['user', 'assistant']),
	text: z.string(),
	// Calls the assistant made before its reply. Missing in files saved before tool calls were recorded.
	tools: z.array(toolCallSchema).default([]),
	created_at: z.string(),
});

/** One tool call made while producing a reply. */
export type ChatHistoryToolCall = z.infer<typeof toolCallSchema>;

export const chatFileSchema = z.object({
	instance_id: z.string(),
	updated_at: z.string(),
	turns: z.array(chatTurnSchema),
});

/** One saved message. Tool calls are not saved, only the text of each turn. */
export type ChatHistoryTurn = z.infer<typeof chatTurnSchema>;

/** The contents of `categories/<category>/chats/<id>.json`. */
export type ChatHistoryFile = z.infer<typeof chatFileSchema>;

/** Chat history for each instance, stored as `categories/<category>/chats/<id>.json`. */
export class ChatHistory {
	private readonly dal: WorkspaceFileApi;

	constructor(dal: WorkspaceFileApi) {
		this.dal = dal;
	}

	/** Saved turns for one instance, oldest first. A missing history counts as none. */
	async load(category: string, instanceId: string): Promise<ChatHistoryTurn[]> {
		const document = await this.dal.getInstanceApi(category).readChatHistory(instanceId);
		if (document === null) {
			return [];
		}
		const parsed = chatFileSchema.safeParse(document);
		if (!parsed.success) {
			throw new PipelineError(
				`Invalid chat history of "${instanceId}" in "${category}": ${formatZodIssues(parsed.error)}`,
			);
		}
		return parsed.data.turns;
	}

	/** Adds turns to the end of an instance's history and writes the file. */
	async append(
		category: string,
		instanceId: string,
		turns: Array<{ role: ChatHistoryTurn['role']; text: string; tools?: ChatHistoryToolCall[] }>,
	): Promise<void> {
		const now = localTimestamp();
		await this.dal.getInstanceApi(category).appendChatHistory(instanceId, turns.map((turn) => ({
			role: turn.role,
			text: turn.text,
			tools: turn.tools ?? [],
			created_at: now,
		})));
	}

	/** Deletes an instance's saved history. Does nothing if there is none. */
	async clear(category: string, instanceId: string): Promise<void> {
		await this.dal.getInstanceApi(category).removeChatHistory(instanceId);
	}
}
