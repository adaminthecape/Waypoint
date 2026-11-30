import { Stage } from "./utils.js";

/** Who an agent belongs to: one stage, or the chat assistant. */
export type AgentName = Stage | 'chat';

/** The documents that make up a category. Core decides their shape; the workspace only stores them. */
export interface CategoryDocuments {
	metadata: unknown;
	data: unknown;
	reminders: unknown;
	template: string;
}

/** One audit line as stored. Core builds it; the workspace appends and reads it as given. */
export interface AuditRecord {
	ts: string;
	file_path: string;
	stage: Stage;
	notes: string;
}

/** What a caller records about an instance. The workspace fills in the timestamp and file path. */
export interface AuditEntry {
	category: string;
	stage: Stage;
	id: string;
	notes: string;
}
