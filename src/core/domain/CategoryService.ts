import { AppDataManager } from "../files/AppDataManager.js";
import { CategoryMetadata, categoryMetadataSchema } from "../file-api/CategoryFileApi.js";
import type { AiQueueFile, AiQueueHistoryFile, AiQueueHistoryJob } from "../llm/ai-queue-schema.js";
import { InstanceMeta, HEADER_BLOCK_PATTERN, appendLinesToSection, formatTimelineEntry } from "../pipeline/instances/document-helpers.js";
import { renderInstanceTemplate, renderNoteBody } from "../pipeline/instances/templates.js";
import { InstanceFile } from "../pipeline/instances/types.js";
import { assertCategoryName, resolveCategoryStages, Stage } from "../pipeline/utils.js";
import { CategoryDocuments } from "../pipeline/types.js";
import { PipelineError, formatZodIssues } from "../utils/errors.js";
import { localTimestamp } from "../utils/time.js";

export class CategoryService {
	private adm: AppDataManager;
	/** Serializes drop-in imports per workspace, so overlapping reads cannot import the same file twice. */
	private dropInQueues = new Map<string, Promise<void>>();

	constructor(adm: AppDataManager) {
		this.adm = adm;
	}

	async createCategory(
		wid: string,
		name: string,
		title: string,
		template = '',
		options?: { stages?: Stage[]; transitions?: Record<string, Stage[]> },
	): Promise<CategoryMetadata> {
		assertCategoryName(name);
		const candidate = {
			name,
			title,
			...(options?.stages !== undefined ? { stages: options.stages } : {}),
			...(options?.transitions !== undefined ? { transitions: options.transitions } : {}),
		};
		const parsed = categoryMetadataSchema.safeParse(candidate);
		if (!parsed.success) {
			throw new PipelineError(`Invalid category metadata: ${formatZodIssues(parsed.error)}`, 'invalid');
		}
		if (await this.categoryExists(wid, name)) {
			throw new PipelineError(`Category "${name}" already exists.`, 'conflict');
		}
		const metadata: CategoryMetadata = {
			name: parsed.data.name,
			title: parsed.data.title,
			...(parsed.data.stages !== undefined ? { stages: parsed.data.stages } : {}),
			...(parsed.data.transitions !== undefined ? { transitions: parsed.data.transitions } : {}),
		};
		const documents: CategoryDocuments = {
			metadata,
			data: {},
			reminders: { reminders: [] },
			template,
		};
		await this.adm.workspace(wid).provisionCategory(name, documents);
		return {
			...metadata,
			description: parsed.data.description ?? '',
			frequency: parsed.data.frequency ?? '',
		};
	}
	private async categoryExists(wid: string, cid: string): Promise<boolean> {
		return (await this.adm.workspace(wid).listCategories()).includes(cid);
	}
	private async assertCategoryExists(wid: string, cid: string): Promise<void> {
		if (!(await this.categoryExists(wid, cid))) {
			throw new PipelineError(`Category "${cid}" not found.`, 'not_found');
		}
	}
	async loadCategory(wid: string, cid: string) {
		return this.adm.category(wid, cid).loadMetadata();
	}
	async removeCategory(wid: string, cid: string) {
		return this.adm.workspace(wid).removeCategory(cid);
	}
	// Instances

	/** Creates an instance in the category's initial stage whose `## Content` is the user's Markdown `text`. */
	async createNote(wid: string, cid: string, text: string, now: Date = new Date()): Promise<InstanceFile> {
		const categoryMeta = await this.loadCategoryMetadata(wid, cid);
		const template = await this.loadCategoryTemplate(wid, cid);
		const initialStage = resolveCategoryStages(categoryMeta)[0];
		return this.createInstanceWith(wid, cid, initialStage, now, 'created from note', (meta) =>
			renderNoteBody(meta, categoryMeta.title, template, text),
		);
	}
	/**
	 * Allocates a fresh id for `now` and creates the instance with the text `render` returns for its
	 * metadata block. Records `notes` in the audit log.
	 */
	private async createInstanceWith(
		wid: string,
		cid: string,
		stage: Stage,
		now: Date,
		notes: string,
		render: (meta: InstanceMeta) => string,
	): Promise<InstanceFile> {
		const createdAt = localTimestamp(now);
		const instances = this.adm.instance(wid, cid);
		const id = await instances.getNextAvailableInstanceId(now);
		const meta: InstanceMeta = {
			id,
			category: cid,
			status: stage,
			created_at: createdAt,
		};
		// Refuses to overwrite a file that appeared after the check above.
		const created = await instances.createInstance({ stage, id }, render(meta));
		if (!created) {
			throw new Error(`Failed to create instance ${id} in category ${cid}`);
		}
		await this.adm.workspace(wid).appendAudit({ category: cid, stage, id, notes });
		return { id, category: cid, stage };
	}
	/** Imports the headerless Markdown files dropped into each category's initial stage. */
	private importDropIns(wid: string, categories: string[]): Promise<void> {
		const previous = this.dropInQueues.get(wid) ?? Promise.resolve();
		const run = previous.then(async () => {
			for (const category of categories) {
				await this.importDropInsInCategory(wid, category);
			}
		});
		this.dropInQueues.set(wid, run.catch(() => undefined));
		return run;
	}
	private async importDropInsInCategory(wid: string, categoryName: string): Promise<void> {
		const categoryMeta = await this.loadCategoryMetadata(wid, categoryName);
		const initialStage = resolveCategoryStages(categoryMeta)[0];
		const drops: { id: string; text: string }[] = [];
		const instances = this.adm.instance(wid, categoryName);
		for (const id of await instances.listInstances(initialStage)) {
			const text = (await instances.readInstance({ stage: initialStage, id })) ?? '';
			if (!HEADER_BLOCK_PATTERN.test(text)) {
				drops.push({ id, text });
			}
		}
		if (drops.length === 0) {
			return;
		}

		const template = await this.loadCategoryTemplate(wid, categoryName);
		for (const drop of drops) {
			const now = new Date();
			const note = `imported from ${drop.id}.md`;
			// The new instance is written before the drop is removed, so a failure can leave a duplicate but never loses text.
			await this.createInstanceWith(wid, categoryName, initialStage, now, note, (meta) =>
				appendLinesToSection(
					renderNoteBody(meta, categoryMeta.title, template, drop.text),
					'Timeline',
					[formatTimelineEntry(note, now)],
				),
			);
			await instances.removeInstance({ stage: initialStage, id: drop.id });
		}
	}
	/** Creates an instance in the category's initial stage from the category template. */
	async createInstance(wid: string, cid: string, now: Date = new Date()): Promise<InstanceFile> {
		const categoryMeta = await this.loadCategoryMetadata(wid, cid);
		const template = await this.loadCategoryTemplate(wid, cid);
		const initialStage = resolveCategoryStages(categoryMeta)[0];
		return this.createInstanceWith(wid, cid, initialStage, now, 'created', (meta) =>
			renderInstanceTemplate(meta, categoryMeta.title, template),
		);
	}
	// Data
	async loadCategoryData(wid: string, cid: string): Promise<Record<string, unknown>> {
		const data = (await this.adm.category(wid, cid).loadData()) ?? {};
		if (typeof data !== 'object' || data === null || Array.isArray(data)) {
			throw new PipelineError(`The data of category "${cid}" must be a JSON object.`, 'invalid');
		}
		return data as Record<string, unknown>;
	}
	async saveCategoryData(wid: string, cid: string, key: string, value: string): Promise<void> {
		const data = await this.loadCategoryData(wid, cid);
		await this.adm.category(wid, cid).saveData({ ...data, [key]: value });
	}
	async removeCategoryDataKey(wid: string, cid: string, key: string): Promise<void> {
		const data = await this.loadCategoryData(wid, cid);
		const { [key]: _removed, ...remaining } = data;
		await this.adm.category(wid, cid).saveData(remaining, { overwriteExisting: true });
	}
	async removeCategoryData(wid: string, cid: string) {
		return this.adm.category(wid, cid).saveData({}, { overwriteExisting: true });
	}
	// Metadata
	async loadCategoryMetadata(wid: string, cid: string): Promise<CategoryMetadata> {
		const metadata = await this.adm.category(wid, cid).loadMetadata();
		if (metadata === null) {
			throw new PipelineError(`Category "${cid}" not found: its metadata is missing.`, 'not_found');
		}
		const parsed = categoryMetadataSchema.safeParse(metadata);
		if (!parsed.success) {
			throw new PipelineError(`Invalid metadata of category "${cid}": ${formatZodIssues(parsed.error)}`, 'invalid');
		}
		return parsed.data;
	}
	async saveCategoryMetadata(wid: string, cid: string, metadata: Partial<CategoryMetadata>): Promise<CategoryMetadata> {
		const existing = await this.loadCategoryMetadata(wid, cid);
		const merged = { ...existing, ...metadata, name: cid };
		const parsed = categoryMetadataSchema.safeParse(merged);
		if (!parsed.success) {
			throw new PipelineError(`Invalid metadata of category "${cid}": ${formatZodIssues(parsed.error)}`, 'invalid');
		}
		await this.adm.category(wid, cid).saveMetadata(parsed.data, { overwriteExisting: true });
		if (parsed.data.stages) {
			await this.adm.workspace(wid).provisionCategoryStages(cid, parsed.data.stages);
		}
		return parsed.data;
	}
	// AI stage agent queue
	async loadAiQueue(wid: string, cid: string): Promise<AiQueueFile> {
		return (await this.adm.category(wid, cid).loadAiQueue()) ?? { jobs: [] };
	}
	async saveAiQueue(wid: string, cid: string, queue: AiQueueFile): Promise<void> {
		await this.adm.category(wid, cid).saveAiQueue(queue);
	}
	/** Appends completed jobs to the category's history. Callers must serialize calls per category. */
	async appendAiQueueHistory(wid: string, cid: string, completed: AiQueueHistoryJob): Promise<void> {
		const categoryFiles = this.adm.category(wid, cid);
		const history = (await categoryFiles.loadAiQueueHistory()) ?? { jobs: [] };
		await categoryFiles.saveAiQueueHistory({ jobs: [...history.jobs, completed] });
	}
	async loadAiQueueHistory(wid: string, cid: string): Promise<AiQueueHistoryFile> {
		return (await this.adm.category(wid, cid).loadAiQueueHistory()) ?? { jobs: [] };
	}
	// Template
	async loadCategoryTemplate(wid: string, cid: string): Promise<string> {
		await this.assertCategoryExists(wid, cid);
		return (await this.adm.category(wid, cid).loadTemplate()) ?? '';
	}
	async saveCategoryTemplate(wid: string, cid: string, template: string): Promise<void> {
		await this.assertCategoryExists(wid, cid);
		await this.adm.category(wid, cid).saveTemplate(template);
	}
	async removeCategoryTemplate(wid: string, cid: string) {
		return this.adm.category(wid, cid).saveTemplate('');
	}

}