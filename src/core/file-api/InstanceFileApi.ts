import z from "zod";
import { PathBuilder } from "../../paths.js";
import { DataAccessLayer } from "../../types.js";
import { MarkdownFileApi, JsonFileApi } from "./FileTypeApis.js";
import { ChatHistoryFile, ChatHistoryTurn } from "../pipeline/chat-history.js";
import { INSTANCE_ID_PATTERN } from "../pipeline/instances/document-helpers.js";
import { resolveCategoryStagesWithRepeatable, Stage } from "../pipeline/utils.js";
import { InstanceDocument } from "../pipeline/instances/instance-document.js";
import { InstanceFile, InstanceSummary } from "../pipeline/instances/types.js";
import { instanceIdFromDate } from "../utils/time.js";
import { CategoryFileApi } from "./CategoryFileApi.js";

/**
 * Provides file-level access to the instances within a specific category and workspace, including listing, finding, and managing instances across different stages.
 */
export class InstanceFileApi {
	private crudApi: DataAccessLayer;
	private workspaceId: string;
	private categoryId: string;

	constructor(crudApi: DataAccessLayer, workspaceId: string, categoryId: string) {
		this.crudApi = crudApi;
		this.workspaceId = workspaceId;
		this.categoryId = categoryId;
	}

	private async getStages(category: string = this.categoryId): Promise<readonly Stage[]> {
		const metadata = await new CategoryFileApi(this.crudApi, this.workspaceId, category).loadMetadata();
		return resolveCategoryStagesWithRepeatable(metadata);
	}

	private async searchInstances(
		options: { category?: string; stage?: Stage } = {},
	): Promise<InstanceFile[]> {
		let categories = options.category === undefined ? undefined : [options.category];
		if (!categories) {
			const list = await this.crudApi.listDirectory(PathBuilder.workspace.categories(this.workspaceId));
			categories = list.filter((item) => item.isDirectory).map((item) => item.name);
		}
		const files: InstanceFile[] = [];
		for (const category of categories) {
			const stages: readonly Stage[] = options.stage ? [options.stage] : await this.getStages(category);
			for (const stage of stages) {
				const instanceIds = await this.listInstances(stage);
				for (const id of instanceIds) {
					if (INSTANCE_ID_PATTERN.test(id)) {
						files.push({ id, category, stage });
					}
				}
			}
		}
		return files;
	}

	async getNextAvailableInstanceId(now: Date): Promise<string> {
		const baseId = instanceIdFromDate(now);
		for (let n = 1; ; n++) {
			const id = n === 1 ? baseId : `${baseId}-${n}`;
			if (!(await this.instanceIdTaken({ id }))) {
				return id;
			}
		}
	}
	async instanceIdTaken(ref: { id: string, stage?: Stage; }): Promise<boolean> {
		if (ref.stage) {
			const instances = await this.listInstances(ref.stage);
			if (instances.includes(ref.id)) {
				return true;
			}
			return false;
		}
		return (await this.findInstanceAnyStage(ref)) !== null;
	}
	async instanceExists(ref: { stage: Stage; id: string }): Promise<boolean> {
		const found = await this.readInstance(ref);
		return !!found;
	}
	async listInstances(stage: Stage): Promise<string[]> {
		const instancesDirPath = PathBuilder.instance.stageDir(this.workspaceId, this.categoryId, stage);
		const list = await this.crudApi.listDirectory(instancesDirPath);
		if (!Array.isArray(list)) {
			return [];
		}
		return list.filter((item) => !item.isDirectory).map((item) => item.name.replace(/\.md$/, ''));
	}
	async findInstanceAnyStage(ref: { id: string }): Promise<string | null> {
		const stages = await this.getStages();
		for (const stage of stages) {
			const exists = await this.readInstance({ stage, id: ref.id });
			if (exists) {
				return stage;
			}
		}
		return null;
	}
	async listInstancesAnyStage(stages?: Stage[]): Promise<string[]> {
		stages = stages ?? [...(await this.getStages())];
		const instancesSet = new Set<string>();
		for (const stage of stages) {
			const instances = await this.listInstances(stage);
			instances.forEach((instance) => instancesSet.add(instance));
		}
		return Array.from(instancesSet);
	}
	async updateInstance(ref: {
		stage: Stage;
		id: string;
	}, data: string): Promise<void> {
		const stageDir = PathBuilder.instance.stageDir(this.workspaceId, this.categoryId, ref.stage);
		await this.crudApi.createDirectory(stageDir);
		const path = PathBuilder.instance.document(this.workspaceId, this.categoryId, ref.stage, ref.id);
		const fileApi = new MarkdownFileApi(this.crudApi);
		await fileApi.write(path, data);
	}
	async createInstance(ref: {
		stage: Stage;
		id: string;
	}, data: string): Promise<string | undefined> {
		await this.updateInstance(ref, data);
		return this.readInstance(ref);
	}
	async readInstance(ref: { stage: Stage; id: string }): Promise<string | undefined> {
		const path = PathBuilder.instance.document(this.workspaceId, this.categoryId, ref.stage, ref.id);
		const fileApi = new MarkdownFileApi(this.crudApi);
		return (await fileApi.read(path)) ?? undefined;
	}
	async removeInstance(ref: { stage: Stage; id: string }): Promise<void> {
		const path = PathBuilder.instance.document(this.workspaceId, this.categoryId, ref.stage, ref.id);
		const fileApi = new MarkdownFileApi(this.crudApi);
		await fileApi.delete(path);
	}
	async moveInstance(ref: { id: string; }, from: Stage, to: Stage): Promise<void> {
		const fromPath = PathBuilder.instance.document(this.workspaceId, this.categoryId, from, ref.id);
		const toPath = PathBuilder.instance.document(this.workspaceId, this.categoryId, to, ref.id);
		const fileApi = new MarkdownFileApi(this.crudApi);
		const data = await fileApi.read(fromPath);
		if (data === null) {
			throw new Error(`Instance ${ref.id} not found in stage ${from}`);
		}
		const stageDir = PathBuilder.instance.stageDir(this.workspaceId, this.categoryId, to);
		await this.crudApi.createDirectory(stageDir);
		await fileApi.write(toPath, data);
		await fileApi.delete(fromPath);
	}
	async readChatHistory(instance: string): Promise<ChatHistoryFile | null> {
		const path = PathBuilder.instance.chat(this.workspaceId, this.categoryId, instance);
		const jsonApi = new JsonFileApi<ChatHistoryFile>(this.crudApi, z.any());
		return (await jsonApi.read(path)) ?? null;
	}
	async appendChatHistory(instance: string, entries: ChatHistoryTurn[]): Promise<void> {
		const path = PathBuilder.instance.chat(this.workspaceId, this.categoryId, instance);
		const jsonApi = new JsonFileApi<ChatHistoryFile>(this.crudApi, z.any());
		let chatHistory = await jsonApi.read(path);
		if (!chatHistory) {
			chatHistory = {
				instance_id: instance,
				updated_at: new Date().toISOString(),
				turns: [...entries]
			};
		} else {
			if (!Array.isArray(chatHistory?.turns)) {
				chatHistory.turns = [];
			}
			chatHistory.turns.push(...entries);
			chatHistory.updated_at = new Date().toISOString();
		}
		await jsonApi.write(path, chatHistory);
	}
	async removeChatHistory(instance: string): Promise<void> {
		const path = PathBuilder.instance.chat(this.workspaceId, this.categoryId, instance);
		const jsonApi = new JsonFileApi<ChatHistoryFile>(this.crudApi, z.any());
		await jsonApi.delete(path);
	}

	toInstanceSummary(file: InstanceFile, doc: InstanceDocument): InstanceSummary {
		return {
			id: file.id,
			category: file.category,
			stage: file.stage,
			title: doc.extractHeadingTitle(),
			intent: doc.extractIntentSection(),
			content: doc.extractContentSection(),
		};
	}

	async getSummaries(files: InstanceFile[]): Promise<InstanceSummary[]> {
		const summaries: InstanceSummary[] = [];
		for (const file of files) {
			const instanceText = await this.readInstance(file);
			const doc = InstanceDocument.fromText(file, instanceText ?? '');
			summaries.push(this.toInstanceSummary(file, doc));
		}
		return summaries.sort((a, b) => a.category.localeCompare(b.category) || a.id.localeCompare(b.id));
	}
}
