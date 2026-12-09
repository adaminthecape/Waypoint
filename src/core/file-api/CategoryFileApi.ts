import z from "zod";
import { PathBuilder } from "../../paths.js";
import { DataAccessLayer } from "../../types.js";
import { StageAgent } from "../llm/types.js";
import { ToolRegistry } from "../llm/tools/index.js";
import { DEFAULT_STAGES, isValidStageName, resolveCategoryStages, Stage } from "../pipeline/utils.js";
import { CategoryDocuments } from "../pipeline/types.js";
import { AgentFileApi, JsonFileApi, MarkdownFileApi } from "./FileTypeApis.js";
import { Reminder } from "../domain/ReminderService.js";
import { AiQueueFile, AiQueueHistoryFile, aiQueueHistorySchema, aiQueueSchema } from "../llm/ai-queue-schema.js";

const stageNameSchema = z
	.string()
	.trim()
	.min(1)
	.refine(isValidStageName, 'must be a valid stage name (lowercase letters, digits, "-" or "_", not "chat")');

const stageColorSchema = z
	.string()
	.trim()
	.regex(/^#[0-9a-fA-F]{6}$/, 'must be a hex color (#RRGGBB)');

export const categoryMetadataSchema = z
	.object({
		name: z.string().optional(),
		title: z
			.string()
			.trim()
			.min(1)
			.refine((value) => !/[\r\n]/.test(value), 'must be a single line'),
		description: z.string().optional(),
		frequency: z.string().optional(),
		starterContent: z.string().optional(),
		stages: z
			.array(stageNameSchema)
			.min(1, 'must have at least one stage')
			.refine((stages) => new Set(stages).size === stages.length, 'stages must be unique')
			.optional(),
		transitions: z.record(z.string(), z.array(stageNameSchema)).optional(),
		stageColors: z.record(z.string(), stageColorSchema).optional(),
		sidebarStages: z
			.array(stageNameSchema)
			.refine((stages) => new Set(stages).size === stages.length, 'sidebarStages must be unique')
			.optional(),
	})
	.superRefine((data, ctx) => {
		const validStages = new Set(data.stages ?? DEFAULT_STAGES);
		if (data.transitions) {
			for (const [from, targets] of Object.entries(data.transitions)) {
				if (!validStages.has(from)) {
					ctx.addIssue({
						code: z.ZodIssueCode.custom,
						path: ['transitions', from],
						message: `unknown source stage "${from}"`,
					});
				}
				for (const to of targets) {
					if (!validStages.has(to)) {
						ctx.addIssue({
							code: z.ZodIssueCode.custom,
							path: ['transitions', from],
							message: `unknown target stage "${to}"`,
						});
					}
				}
			}
		}
		if (data.sidebarStages) {
			for (const stage of data.sidebarStages) {
				if (!validStages.has(stage)) {
					ctx.addIssue({
						code: z.ZodIssueCode.custom,
						path: ['sidebarStages'],
						message: `unknown stage "${stage}"`,
					});
				}
			}
		}
	});
export type CategoryMetadata = z.infer<typeof categoryMetadataSchema>;

/**
 * Provides methods for provisioning and removing a category within a workspace, including creating and deleting the necessary directories for agents, chats, and inboxes.
 */
export class CategoryProvisioningApi {
	private crudApi: DataAccessLayer;
	private workspaceId: string;

	constructor(crudApi: DataAccessLayer, workspaceId: string) {
		this.crudApi = crudApi;
		this.workspaceId = workspaceId;
	}

	async provisionRootDir(category: string): Promise<void> {
		const path = PathBuilder.category.rootDir(this.workspaceId, category);
		await this.crudApi.createDirectory(path);
	}

	async provisionAgentsDir(category: string): Promise<void> {
		const path = PathBuilder.category.agentsDir(this.workspaceId, category);
		await this.crudApi.createDirectory(path);
	}

	async provisionChatsDir(category: string): Promise<void> {
		const path = PathBuilder.category.chatsDir(this.workspaceId, category);
		await this.crudApi.createDirectory(path);
	}

	async provisionInboxDir(category: string, stages: readonly Stage[] = DEFAULT_STAGES): Promise<void> {
		const path = PathBuilder.category.inboxDir(this.workspaceId, category);
		await this.crudApi.createDirectory(path);

		for (const stage of stages) {
			const stagePath = PathBuilder.instance.stageDir(this.workspaceId, category, stage);
			await this.crudApi.createDirectory(stagePath);
		}
	}

	async provisionCategory(category: string, documents?: Partial<CategoryDocuments>): Promise<void> {
		const rawMetadata = documents?.metadata as { stages?: readonly Stage[] } | undefined;
		const stages = resolveCategoryStages(rawMetadata);

		await this.provisionRootDir(category);
		await this.provisionAgentsDir(category);
		await this.provisionChatsDir(category);
		await this.provisionInboxDir(category, stages);

		const docs = {
			data: documents?.data || {},
			metadata: documents?.metadata || {},
			reminders: documents?.reminders || { reminders: [] },
			template: documents?.template || ''
		};

		await this.crudApi.writeText(
			PathBuilder.category.metadata(this.workspaceId, category),
			JSON.stringify(docs.metadata)
		);
		await this.crudApi.writeText(
			PathBuilder.category.data(this.workspaceId, category),
			JSON.stringify(docs.data)
		);
		await this.crudApi.writeText(
			PathBuilder.category.reminders(this.workspaceId, category),
			JSON.stringify(docs.reminders)
		);
		await this.crudApi.writeText(
			PathBuilder.category.template(this.workspaceId, category),
			docs.template
		);
	}

	async removeCategory(category: string): Promise<void> {
		const path = PathBuilder.category.rootDir(this.workspaceId, category);
		await this.crudApi.deleteDirectory(path);
	}
}

/**
 * Provides file-level access to the contents of a specific category within a workspace, including agents and category-level data.
 */
export class CategoryFileApi {
	private crudApi: DataAccessLayer;
	private workspaceId: string;
	private categoryId: string;

	constructor(crudApi: DataAccessLayer, workspaceId: string, categoryId: string) {
		this.crudApi = crudApi;
		this.workspaceId = workspaceId;
		this.categoryId = categoryId;
	}

	// Category-level agents
	async loadAgent(agentName: StageAgent['name'], registry?: ToolRegistry): Promise<StageAgent | null> {
		const agentFileApi = new AgentFileApi(this.crudApi, registry);
		const path = PathBuilder.category.agent(this.workspaceId, this.categoryId, agentName);
		const agent = await agentFileApi.read(path);
		return agent;
	}
	async saveAgent(agent: StageAgent, fileName: string = agent.name): Promise<void> {
		const agentFileApi = new AgentFileApi(this.crudApi);
		const path = PathBuilder.category.agent(this.workspaceId, this.categoryId, fileName);
		await agentFileApi.write(path, agent);
	}
	async saveAgentText(agentName: StageAgent['name'], text: string): Promise<void> {
		const path = PathBuilder.category.agent(this.workspaceId, this.categoryId, agentName);
		await this.crudApi.writeText(path, text);
	}
	async listAgents(): Promise<StageAgent['name'][]> {
		const agentsDirPath = PathBuilder.category.agentsDir(this.workspaceId, this.categoryId);
		const list = await this.crudApi.listDirectory(agentsDirPath);
		if (!Array.isArray(list)) {
			return [];
		}
		return list.filter((item) => item.isFile).map((item) => item.name.replace(/\.md$/, ''));
	}
	async removeAgent(agentName: StageAgent['name']): Promise<void> {
		const agentFileApi = new AgentFileApi(this.crudApi);
		const path = PathBuilder.category.agent(this.workspaceId, this.categoryId, agentName);
		await agentFileApi.delete(path);
	}

	// Category-level data
	async loadData(): Promise<Record<string, unknown> | null> {
		const dataFileApi = new JsonFileApi<Record<string, unknown>>(this.crudApi, z.any());
		const path = PathBuilder.category.data(this.workspaceId, this.categoryId);
		const data = await dataFileApi.read(path);
		return data;
	}
	async saveData(data: Record<string, unknown>, opts?: {
		overwriteExisting?: boolean;
	}): Promise<void> {
		const dataFileApi = new JsonFileApi<Record<string, unknown>>(this.crudApi, z.any());
		const path = PathBuilder.category.data(this.workspaceId, this.categoryId);
		// merge with existing unless overwriteExisting is true
		let merged;
		if (opts?.overwriteExisting) {
			merged = data;
		} else {
			const existing = await dataFileApi.read(path);
			merged = { ...(existing ?? {}), ...data };
		}
		await dataFileApi.write(path, merged);
	}

	// Category-level metadata
	async loadMetadata(): Promise<CategoryMetadata | null> {
		const metadataFileApi = new JsonFileApi<CategoryMetadata>(this.crudApi, categoryMetadataSchema);
		const path = PathBuilder.category.metadata(this.workspaceId, this.categoryId);
		const metadata = await metadataFileApi.read(path);
		return {
			...metadata,
			name: this.categoryId,
			title: metadata?.title ?? ''
		};
	}
	async saveMetadata(metadata: CategoryMetadata, opts?: {
		overwriteExisting?: boolean;
	}): Promise<void> {
		const metadataFileApi = new JsonFileApi<CategoryMetadata>(this.crudApi, categoryMetadataSchema);
		const path = PathBuilder.category.metadata(this.workspaceId, this.categoryId);
		if (opts?.overwriteExisting) {
			await metadataFileApi.write(path, metadata);
		} else {
			const existing = await metadataFileApi.read(path);
			const merged = { ...(existing ?? {}), ...metadata };
			await metadataFileApi.write(path, merged);
		}
	}

	// Category-level reminders
	async loadReminders(): Promise<{ reminders: Reminder[] } | null> {
		const remindersFileApi = new JsonFileApi<{ reminders: Reminder[] }>(this.crudApi, z.any());
		const path = PathBuilder.category.reminders(this.workspaceId, this.categoryId);
		const reminders = await remindersFileApi.read(path);
		return reminders ?? null;
	}
	async saveReminders(reminders: Reminder[], opts?: {
		overwriteExisting?: boolean;
	}): Promise<void> {
		const remindersFileApi = new JsonFileApi<{ reminders: Reminder[] }>(this.crudApi, z.any());
		const path = PathBuilder.category.reminders(this.workspaceId, this.categoryId);
		if (opts?.overwriteExisting) {
			await remindersFileApi.write(path, { reminders });
		} else {
			const existing = ((await remindersFileApi.read(path)) ?? { reminders: [] }) as { reminders: Reminder[] };
			if (!Array.isArray(existing.reminders)) {
				existing.reminders = [];
			}
			const merged = { reminders: [...existing.reminders, ...reminders] };
			await remindersFileApi.write(path, merged);
		}
	}

	// Category-level AI stage agent queue
	async loadAiQueue(): Promise<AiQueueFile | null> {
		const queueFileApi = new JsonFileApi<AiQueueFile>(this.crudApi, aiQueueSchema);
		const path = PathBuilder.category.aiQueue(this.workspaceId, this.categoryId);
		return queueFileApi.read(path);
	}
	async saveAiQueue(queue: AiQueueFile): Promise<void> {
		const queueFileApi = new JsonFileApi<AiQueueFile>(this.crudApi, aiQueueSchema);
		const path = PathBuilder.category.aiQueue(this.workspaceId, this.categoryId);
		await queueFileApi.write(path, queue);
	}
	async loadAiQueueHistory(): Promise<AiQueueHistoryFile | null> {
		const historyFileApi = new JsonFileApi<AiQueueHistoryFile>(this.crudApi, aiQueueHistorySchema);
		const path = PathBuilder.category.aiQueueHistory(this.workspaceId, this.categoryId);
		return historyFileApi.read(path);
	}
	async saveAiQueueHistory(history: AiQueueHistoryFile): Promise<void> {
		const historyFileApi = new JsonFileApi<AiQueueHistoryFile>(this.crudApi, aiQueueHistorySchema);
		const path = PathBuilder.category.aiQueueHistory(this.workspaceId, this.categoryId);
		await historyFileApi.write(path, history);
	}

	// Category-level template
	async loadTemplate(): Promise<string | null> {
		const templateFileApi = new MarkdownFileApi(this.crudApi);
		const path = PathBuilder.category.template(this.workspaceId, this.categoryId);
		const template = await templateFileApi.read(path);
		return template;
	}
	async saveTemplate(template: string): Promise<void> {
		const templateFileApi = new MarkdownFileApi(this.crudApi);
		const path = PathBuilder.category.template(this.workspaceId, this.categoryId);
		await templateFileApi.write(path, template);
	}
}
