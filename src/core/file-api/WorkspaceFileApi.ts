import { PathBuilder } from "../../paths.js";
import { DataAccessLayer } from "../../types.js";
import { parseJson } from "../utils/json.js";
import { localTimestamp } from "../utils/time.js";
import { CategoryFileApi, CategoryProvisioningApi } from "./CategoryFileApi.js";
import { InstanceFileApi } from "./InstanceFileApi.js";
import { assertCategoryName, Stage } from "../pipeline/utils.js";
import { CategoryDocuments, AuditEntry, AuditRecord } from "../pipeline/types.js";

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

	// Category-level
	getCategoryApi(category: string) {
		return new CategoryFileApi(this.crudApi, this.workspaceId, category);
	}

	// Instance-level
	getInstanceApi(category: string) {
		return new InstanceFileApi(this.crudApi, this.workspaceId, category);
	}
}
