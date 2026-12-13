import z from "zod";
import { PathBuilder } from "../../paths.js";
import { DataAccessLayer } from "../../types.js";
import { parseJson } from "../utils/json.js";
import { localTimestamp } from "../utils/time.js";
import { JsonFileApi } from "./FileTypeApis.js";
import { CategoryFileApi, CategoryProvisioningApi } from "./CategoryFileApi.js";
import { InstanceFileApi } from "./InstanceFileApi.js";
import { assertCategoryName, Stage } from "../pipeline/utils.js";
import { CategoryDocuments, AuditEntry, AuditRecord } from "../pipeline/types.js";

export const sparkItemSchema = z.strictObject({
	category: z.string().min(1),
	id: z.string().min(1),
	addedAt: z.string().min(1),
});

export const sparksFileSchema = z.strictObject({
	items: z.array(sparkItemSchema),
});

export type SparkItem = z.infer<typeof sparkItemSchema>;
export type SparksFile = z.infer<typeof sparksFileSchema>;

export const energyBucketSchema = z.enum(['high', 'medium', 'low']);
export type EnergyBucket = z.infer<typeof energyBucketSchema>;

export const dailyBucketTaskRefSchema = z.strictObject({
	category: z.string().min(1),
	id: z.string().min(1),
	addedAt: z.string().min(1),
});

export const dailyBucketsDaySchema = z.strictObject({
	high: z.array(dailyBucketTaskRefSchema),
	medium: z.array(dailyBucketTaskRefSchema),
	low: z.array(dailyBucketTaskRefSchema),
});

export const dailyBucketsFileSchema = z.strictObject({
	days: z.record(z.string(), dailyBucketsDaySchema),
});

export type DailyBucketTaskRef = z.infer<typeof dailyBucketTaskRefSchema>;
export type DailyBucketsDay = z.infer<typeof dailyBucketsDaySchema>;
export type DailyBucketsFile = z.infer<typeof dailyBucketsFileSchema>;

/**
 * Provides file-level access to the contents of a workspace, including workspace-level directories, audit logs, and access to category and instance APIs for managing category-specific and instance-specific files.
 */
export class WorkspaceFileApi {
	private crudApi: DataAccessLayer;
	private workspaceId: string;

	constructor(crudApi: DataAccessLayer, workspaceId: string) {
		this.crudApi = crudApi;
		this.workspaceId = workspaceId;
	}

	// Workspace-level directories
	async provisionWorkspace(): Promise<void> {
		await this.crudApi.createDirectory(PathBuilder.workspace.categories(this.workspaceId));
	}
	async deleteWorkspaceData(): Promise<void> {
		await this.crudApi.deleteDirectory(PathBuilder.workspace.categories(this.workspaceId));
		await this.crudApi.deleteText(PathBuilder.workspace.audit(this.workspaceId));
		await this.crudApi.deleteJson(PathBuilder.workspace.sparks(this.workspaceId));
		await this.crudApi.deleteJson(PathBuilder.workspace.dailyBuckets(this.workspaceId));
	}
	async listCategories(): Promise<string[]> {
		const list = await this.crudApi.listDirectory(PathBuilder.workspace.categories(this.workspaceId));
		if (!Array.isArray(list)) {
			return [];
		}
		return list.filter((item) => item.isDirectory).map((item) => item.name);
	}
	async provisionCategory(category: string, documents?: Partial<CategoryDocuments>): Promise<void> {
		const provisioningApi = new CategoryProvisioningApi(this.crudApi, this.workspaceId);
		await provisioningApi.provisionCategory(category, documents);
	}
	async provisionCategoryStages(category: string, stages: readonly Stage[]): Promise<void> {
		const provisioningApi = new CategoryProvisioningApi(this.crudApi, this.workspaceId);
		await provisioningApi.provisionInboxDir(category, stages);
	}
	async removeCategory(category: string): Promise<void> {
		const provisioningApi = new CategoryProvisioningApi(this.crudApi, this.workspaceId);
		await provisioningApi.removeCategory(category);
	}

	// Workspace-level files
	async appendAudit(entry: AuditEntry): Promise<void> {
		assertCategoryName(entry.category);
		const record: AuditRecord = {
			ts: localTimestamp(),
			file_path: `categories/${entry.category}/inbox/${entry.stage}/${entry.id}.md`,
			stage: entry.stage,
			notes: entry.notes,
		};
		await this.crudApi.appendText(PathBuilder.workspace.audit(this.workspaceId), `${JSON.stringify(record)}\n`);
	}
	async readAuditLog(): Promise<AuditRecord[]> {
		const text = await this.crudApi.readText(PathBuilder.workspace.audit(this.workspaceId));
		if (!text) {
			return [];
		}
		return text
			.split('\n')
			.filter(Boolean)
			.map((line) => parseJson(line, 'audit log entry') as AuditRecord);
	}
	async readSparks(): Promise<SparksFile> {
		const api = new JsonFileApi<SparksFile>(this.crudApi, sparksFileSchema);
		return (await api.read(PathBuilder.workspace.sparks(this.workspaceId))) ?? { items: [] };
	}
	async writeSparks(sparks: SparksFile): Promise<void> {
		const api = new JsonFileApi<SparksFile>(this.crudApi, sparksFileSchema);
		await api.write(PathBuilder.workspace.sparks(this.workspaceId), sparks);
	}
	async readDailyBuckets(): Promise<DailyBucketsFile> {
		const api = new JsonFileApi<DailyBucketsFile>(this.crudApi, dailyBucketsFileSchema);
		return (await api.read(PathBuilder.workspace.dailyBuckets(this.workspaceId))) ?? { days: {} };
	}
	async writeDailyBuckets(store: DailyBucketsFile): Promise<void> {
		const api = new JsonFileApi<DailyBucketsFile>(this.crudApi, dailyBucketsFileSchema);
		await api.write(PathBuilder.workspace.dailyBuckets(this.workspaceId), store);
	}

	// Category-level
	getCategoryApi(category: string) {
		return new CategoryFileApi(this.crudApi, this.workspaceId, category);
	}

	// Instance-level
	getInstanceApi(category: string) {
		return new InstanceFileApi(this.crudApi, this.workspaceId, category);
	}
}
