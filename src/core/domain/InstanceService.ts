import { AppDataManager } from "../files/AppDataManager.js";
import { ChatHistoryTurn, chatFileSchema, ChatHistoryToolCall } from "../pipeline/chat-history.js";
import { ID_QUERY_PATTERN, appendLinesToSection, addContentSection, promoteSectionHeadings, INSTANCE_ID_PATTERN, type NoteEntry } from "../pipeline/instances/document-helpers.js";
import { InstanceDocument } from "../pipeline/instances/instance-document.js";
import { InstanceSummary, InstanceFile } from "../pipeline/instances/types.js";
import { resolveAllowedTransitions, resolveCategoryStagesWithRepeatable, REPEATABLE_STAGE, Stage } from "../pipeline/utils.js";
import { formatZodIssues, PipelineError } from "../utils/errors.js";
import { localTimestamp } from "../utils/time.js";

export type InstanceResult = {
	ref: InstanceFile;
	doc: InstanceDocument;
};

export class InstanceService {
	private adm: AppDataManager;

	constructor(adm: AppDataManager) {
		this.adm = adm;
	}

	// Instance-collection-level
	async instanceIdTaken(wid: string, cid: string, id: string, stage?: Stage): Promise<boolean> {
		return this.adm.instance(wid, cid).instanceIdTaken({ id, stage });
	}
	async listInstanceIds(wid: string, cid: string, stage: Stage) {
		return this.adm.instance(wid, cid).listInstances(stage);
	}
	async listInstances(
		wid: string,
		category?: string,
		stage?: Stage,
	): Promise<InstanceSummary[]> {
		const files = await this.scanInstanceFiles(wid, { category, stage });
		// TODO: Convert to InstanceResults
		// const results: InstanceResult[] = [];
		// for (const ref of files) {
		// 	const doc = await this.getInstanceDocument(wid, ref.category, ref.stage, ref.id);
		// 	results.push({ ref, doc });
		// }
		// return results;
		const summaries = await Promise.all(
			files.map(async (file) => {
				const doc = await this.getInstanceDocument(wid, file.category, file.stage, file.id);
				return this.adm.instance(wid, file.category).toInstanceSummary(file, doc);
			}),
		);
		return summaries.sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
	}
	// Instance-single-level
	async findInstanceRef(wid: string, cid: string | undefined, id: string, stage?: Stage): Promise<InstanceFile> {
		if (!ID_QUERY_PATTERN.test(id)) {
			throw new PipelineError(`Invalid instance id "${id}".`, 'invalid');
		}
		const files = await this.scanInstanceFiles(wid, { category: cid, stage });
		const exact = files.filter((file) => file.id === id);
		const matches = exact.length > 0 ? exact : files.filter((file) => file.id.startsWith(id));
		if (matches.length === 0) {
			const scope = cid === undefined ? '' : ` in category "${cid}"`;
			throw new PipelineError(`No instance matches "${id}"${scope}.`, 'not_found');
		}
		if (matches.length > 1) {
			const candidates = matches.map((file) => `  ${file.category}/${file.stage}/${file.id}`);
			throw new PipelineError(
				[
					`"${id}" matches ${matches.length} instances:`,
					...candidates,
					'Use a longer id or --category to choose one.',
				].join('\n'),
				'conflict',
			);
		}
		return matches[0];
	}
	async loadInstance(wid: string, cid: string, stage: Stage, id: string): Promise<InstanceResult> {
		if (!ID_QUERY_PATTERN.test(id)) {
			throw new PipelineError(`Invalid instance id "${id}".`, 'invalid');
		}
		if (INSTANCE_ID_PATTERN.test(id)) {
			const directText = await this.adm.instance(wid, cid).readInstance({ stage, id });
			if (directText !== undefined) {
				const ref: InstanceFile = { id, category: cid, stage };
				return { ref, doc: new InstanceDocument({ id, category: cid, stage }, directText) };
			}
		}
		const ref = await this.findInstanceRef(wid, cid, id, stage);
		const text = (await this.adm.instance(wid, cid).readInstance({ stage: ref.stage, id: ref.id })) ?? '';
		const doc = new InstanceDocument({ id: ref.id, category: cid, stage: ref.stage }, text);
		return { ref, doc };
	}
	async updateInstance(wid: string, cid: string, stage: Stage, id: string, doc: InstanceDocument) {
		return this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
	}
	async removeInstance(wid: string, cid: string, stage: Stage, id: string) {
		return this.adm.instance(wid, cid).removeInstance({ stage, id });
	}

	// Instance parity with InstanceApi
	async getInstanceDocument(wid: string, cid: string, stage: Stage, id: string): Promise<InstanceDocument> {
		const text = (await this.adm.instance(wid, cid).readInstance({ stage, id })) ?? '';
		return new InstanceDocument({ id, category: cid, stage }, text);
	}
	/** Adds the user's Markdown `text` to the end of the instance's `## Content` section. */
	async appendContent(wid: string, cid: string, stage: Stage, id: string, text: string): Promise<void> {
		const instances = this.adm.instance(wid, cid);
		const current = (await instances.readInstance({ stage, id })) ?? '';
		const updated = appendLinesToSection(addContentSection(current), 'Content', [
			'',
			...promoteSectionHeadings(text),
		]);
		await instances.updateInstance({ stage, id }, updated);
		await this.adm.workspace(wid).appendAudit({ category: cid, stage, id, notes: 'added content' });
	}
	/** Appends one line to the end of a section of an instance file. */
	async appendInstanceLine(
		wid: string,
		cid: string,
		stage: Stage,
		id: string,
		heading: string,
		line: string,
	): Promise<void> {
		const doc = await this.getInstanceDocument(wid, cid, stage, id);
		doc.appendLinesToSection(heading, [line]);
		await this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
	}
	/** Adds a new numbered note to `## Notes` and records its creation timestamp in `## Timeline`. */
	async addNote(
		wid: string,
		cid: string,
		stage: Stage,
		id: string,
		text: string,
		now: Date = new Date(),
	): Promise<NoteEntry> {
		const doc = await this.getInstanceDocument(wid, cid, stage, id);
		const note = doc.addNote(text, now);
		await this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
		await this.adm.workspace(wid).appendAudit({
			category: cid,
			stage,
			id,
			notes: `added note [${note.id}]`,
		});
		return note;
	}
	/** Updates an existing note in `## Notes` by ID and records the update timestamp in `## Timeline`. */
	async updateNote(
		wid: string,
		cid: string,
		stage: Stage,
		id: string,
		noteId: number,
		text: string,
		now: Date = new Date(),
	): Promise<NoteEntry> {
		const doc = await this.getInstanceDocument(wid, cid, stage, id);
		const note = doc.updateNote(noteId, text, now);
		await this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
		await this.adm.workspace(wid).appendAudit({
			category: cid,
			stage,
			id,
			notes: `updated note [${note.id}]`,
		});
		return note;
	}
	/** Rewrites an instance's header status to `stage` and appends an optional timeline note. */
	async addTimelineEntryToInstance(wid: string, cid: string, stage: Stage, id: string, note?: string): Promise<void> {
		const doc = await this.getInstanceDocument(wid, cid, stage, id);
		const meta = doc.parseMetadata();
		doc.setMetadata(meta, stage);
		doc.ensureTimeline();
		if (note) {
			doc.addTimelineEntry(note);
		}
		await this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
	}

	/**
	 * Logs a repeat completion on a repeatable instance: appends an enumerated `repeat [N]: completed`
	 * entry to `## Timeline`, records any checked checklist items under the entry, resets checklist items
	 * to unchecked, and appends an audit log entry.
	 */
	async logInstanceRepeat(
		wid: string,
		cid: string,
		stage: Stage,
		id: string,
		now: Date = new Date(),
	): Promise<{ repeatNumber: number; completedItems: string[]; timestamp: string }> {
		if (stage !== REPEATABLE_STAGE) {
			throw new PipelineError(
				`Instance "${id}" is in stage "${stage}", not "${REPEATABLE_STAGE}".`,
				'invalid',
			);
		}
		const doc = await this.getInstanceDocument(wid, cid, stage, id);
		const result = doc.logRepeat(now);
		await this.adm.instance(wid, cid).updateInstance({ stage, id }, doc.getText());
		await this.adm.workspace(wid).appendAudit({
			category: cid,
			stage,
			id,
			notes: `repeat [${result.repeatNumber}]: completed`,
		});
		return result;
	}

	// Instance reminders (stored in the category's reminders file)

	// Instance transitions
	/**
	 * Moves an instance to `to` if the stage rules allow it, updates its header, and records the move in the audit log.
	 * Does not run any stage agent.
	 */
	async moveInstance(wid: string, ref: InstanceFile, to: Stage): Promise<InstanceFile> {
		const from = ref.stage;
		const categoryMeta = await this.adm.category(wid, ref.category).loadMetadata();
		const stages = resolveCategoryStagesWithRepeatable(categoryMeta);
		if (!stages.includes(to)) {
			throw new PipelineError(
				`Cannot move ${ref.id} from ${from} to ${to}. Unknown stage "${to}" for category "${ref.category}". Allowed stages: ${stages.join(', ')}.`,
				'invalid',
			);
		}
		const allowed = resolveAllowedTransitions(stages, from, categoryMeta?.transitions);
		if (to !== REPEATABLE_STAGE && !allowed.includes(to)) {
			const reason =
				allowed.length === 0
					? `${from} is a terminal stage`
					: `Allowed from ${from}: ${allowed.join(', ')}`;
			throw new PipelineError(
				`Cannot move ${ref.id} from ${from} to ${to}. ${reason}.`,
				'conflict',
			);
		}
		await this.adm.instance(wid, ref.category).moveInstance(ref, from, to);
		try {
			await this.addTimelineEntryToInstance(wid, ref.category, to, ref.id, `moved ${from} -> ${to}`);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new PipelineError(
				`Moved ${ref.id} to ${to}, but updating its header failed: ${message}`,
			);
		}
		await this.adm.workspace(wid).appendAudit({
			category: ref.category,
			stage: to,
			id: ref.id,
			notes: `moved from=${from} to=${to}`,
		});
		return { id: ref.id, category: ref.category, stage: to };
	}
	private async scanInstanceFiles(
		wid: string,
		options: { category?: string; stage?: Stage } = {},
	): Promise<InstanceFile[]> {
		let categories;
		if (options?.category) {
			categories = [options.category];
		} else {
			categories = await this.adm.workspace(wid).listCategories()
		}
		const perCategory = await Promise.all(
			categories.map(async (category) => {
				let stages: readonly Stage[];
				if (options.stage) {
					stages = [options.stage];
				} else {
					const categoryMeta = await this.adm.category(wid, category).loadMetadata();
					stages = resolveCategoryStagesWithRepeatable(categoryMeta);
				}
				const perStage = await Promise.all(
					stages.map(async (stage) => {
						const instanceIds = await this.adm.instance(wid, category).listInstances(stage);
						return instanceIds
							.filter((id) => INSTANCE_ID_PATTERN.test(id))
							.map((id): InstanceFile => ({ id, category, stage }));
					}),
				);
				return perStage.flat();
			}),
		);
		return perCategory.flat();
	}
	// Chat history (one file per instance)
	/** Saved turns for one instance, oldest first. A missing history counts as none. */
	async loadChatHistory(wid: string, cid: string, id: string): Promise<ChatHistoryTurn[]> {
		const document = await this.adm.instance(wid, cid).readChatHistory(id);
		if (document === null) {
			return [];
		}
		const parsed = chatFileSchema.safeParse(document);
		if (!parsed.success) {
			throw new PipelineError(
				`Invalid chat history of "${id}" in "${cid}": ${formatZodIssues(parsed.error)}`,
			);
		}
		return parsed.data.turns;
	}
	/** Adds turns to the end of an instance's history, all stamped with the current time. */
	async appendChatHistory(
		wid: string,
		cid: string,
		id: string,
		turns: Array<{ role: ChatHistoryTurn['role']; text: string; tools?: ChatHistoryToolCall[] }>,
	): Promise<void> {
		const now = localTimestamp();
		await this.adm.instance(wid, cid).appendChatHistory(id, turns.map((turn) => ({
			role: turn.role,
			text: turn.text,
			tools: turn.tools ?? [],
			created_at: now,
		})));
	}
	/** Deletes an instance's saved history. Does nothing if there is none. */
	async clearChatHistory(wid: string, cid: string, id: string): Promise<void> {
		await this.adm.instance(wid, cid).removeChatHistory(id);
	}
	/** Creates an instance directly with raw Markdown content, falling back to a fresh ID if taken. */
	async createRawInstance(
		wid: string,
		cid: string,
		stage: Stage,
		preferredId: string,
		content: string,
	): Promise<string> {
		const instanceApi = this.adm.instance(wid, cid);
		const created = await instanceApi.createInstance({ stage, id: preferredId }, content);
		if (created) {
			return preferredId;
		}
		const fallbackId = await instanceApi.getNextAvailableInstanceId(new Date());
		await instanceApi.createInstance({ stage, id: fallbackId }, content);
		return fallbackId;
	}
}