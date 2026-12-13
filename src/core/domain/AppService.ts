/**
 * The workspace's data API: what can be done in a workspace, not how it is stored. Callers pass
 * domain values and get domain values back. File names, paths, and JSON formatting stay in this
 * module, which reaches storage only through an injected FileSystemInterface.
 */

import { isValidCategoryName } from '../pipeline/utils.js';
import { CategoryMetadata } from '../file-api/CategoryFileApi.js';
import { CategoryDocuments } from '../pipeline/types.js';
import { AppDataManager } from '../files/AppDataManager.js';
import { ReminderService } from './ReminderService.js';
import { AgentService } from './AgentService.js';
import { CategoryService } from './CategoryService.js';
import { InstanceService } from './InstanceService.js';
import { CadenceService } from './CadenceService.js';
import { AppConfig } from '../config/app-config.js';

/**
 * This is a pipeline service for the app, that orchestrates various file APIs and manages data flow between the application and the underlying storage layer.
 * 
 * The App class's job is simply: "here's the clean API surface for everything the app does; you don't need to know how it's implemented."
 */
export class App {
	private appDataManager: AppDataManager;

	constructor(appDataManager: AppDataManager) {
		this.appDataManager = appDataManager;
	}

	/**
	 * Returns the underlying AppDataManager instance, which provides access to
	 * the file APIs for the app, workspace, category, and instance levels.
	 */
	data() {
		return this.appDataManager;
	}

	// App-level operations
	async getAppSettings() {
		return this.appDataManager.app().loadSettings();
	}
	async saveAppSettings(settings: AppConfig) {
		return this.appDataManager.app().saveSettings(settings);
	}

	// Workspace-level operations
	async provisionWorkspace(wid: string): Promise<void> {
		return this.appDataManager.workspace(wid).provisionWorkspace();
	}
	async deleteWorkspaceData(wid: string): Promise<void> {
		return this.appDataManager.workspace(wid).deleteWorkspaceData();
	}
	async listCategoryNames(wid: string): Promise<string[]> {
		const names = await this.appDataManager.workspace(wid).listCategories();
		return names.filter(isValidCategoryName).sort();
	}
	async listCategories(wid: string): Promise<CategoryMetadata[]> {
		const categoryNames = await this.appDataManager.workspace(wid).listCategories();
		const metadata = await this.mapCategoryNamesToMetadata(wid, categoryNames);
		return metadata.filter((category) => category !== null);
	}
	async addCategory(wid: string, cid: string, documents?: Partial<CategoryDocuments>) {
		return this.appDataManager.workspace(wid).provisionCategory(cid, documents);
	}
	async loadAuditLog(wid: string) {
		return this.appDataManager.workspace(wid).readAuditLog();
	}
	async appendToAuditLog(wid: string, entry: any) {
		return this.appDataManager.workspace(wid).appendAudit(entry);
	}

	/** Provides access to category-level services, which manage categories and their associated data. */
	categories() {
		return new CategoryService(this.appDataManager);
	}
	/** Provides access to reminder-related services, which manage reminders for categories and instances. */
	reminders() {
		return new ReminderService(this.appDataManager);
	}
	/** Provides access to agent-related services, which manage agents within categories. */
	agents() {
		return new AgentService(this.appDataManager);
	}
	/** Provides access to instance-level services, which manage instances and their associated data. */
	instances() {
		return new InstanceService(this.appDataManager);
	}
	/** Provides access to Cadence features (Sparks, Daily Buckets, Completed Today). */
	cadence() {
		return new CadenceService(this.appDataManager);
	}

	// Workspace-level helpers
	private async toCategoryMetadata(wid: string, cid: string): Promise<CategoryMetadata | null> {
		const meta = await this.appDataManager.category(wid, cid).loadMetadata();
		if (!meta?.title) {
			return null;
		}
		return meta;
	}
	private async mapCategoryNamesToMetadata(wid: string, cids: string[]): Promise<(CategoryMetadata | null)[]> {
		return Promise.all(cids.map(async (cid) => this.toCategoryMetadata(wid, cid)));
	}

}
