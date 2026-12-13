import type {
	CategoryOverviewData,
	DataAccessLayer,
	FileSystemPath,
	WorkspaceDashboardData,
} from '../../types.js';
import {
	isCloudWorkspace,
	type AppConfig,
	type CloudWorkspaceConfig,
	type LocalWorkspaceConfig,
} from '../config/app-config.js';
import type { DirEntry, FolderLocation } from '../ports.js';
import { PipelineError } from '../utils/errors.js';

export interface RoutingDataAccessLayerOptions {
	localDal: DataAccessLayer;
	getAppSettings: () => Promise<AppConfig | null>;
	getRemoteDal: (workspaceId: string, config: CloudWorkspaceConfig) => DataAccessLayer;
	wrapLocalDal?: (
		workspaceId: string,
		config: LocalWorkspaceConfig,
		localDal: DataAccessLayer,
	) => DataAccessLayer;
}

/**
 * Routes `DataAccessLayer` calls per-workspace:
 * - `app-settings` scope always goes to `localDal`.
 * - Cloud workspaces route to their `RemoteDataAccessApi` via `getRemoteDal`.
 * - Local workspaces route to `localDal`.
 */
export class RoutingDataAccessLayer implements DataAccessLayer {
	private readonly localDal: DataAccessLayer;
	private readonly getAppSettings: () => Promise<AppConfig | null>;
	private readonly getRemoteDal: (workspaceId: string, config: CloudWorkspaceConfig) => DataAccessLayer;
	private readonly wrapLocalDal?: RoutingDataAccessLayerOptions['wrapLocalDal'];

	constructor(options: RoutingDataAccessLayerOptions) {
		this.localDal = options.localDal;
		this.getAppSettings = options.getAppSettings;
		this.getRemoteDal = options.getRemoteDal;
		this.wrapLocalDal = options.wrapLocalDal;
	}

	private async resolveDal(key: FileSystemPath): Promise<DataAccessLayer> {
		if (key.scope === 'app-settings') {
			return this.localDal;
		}
		if (!key.workspace) {
			throw new PipelineError(`Workspace is required for ${key.scope} scope.`, 'invalid');
		}
		const settings = await this.getAppSettings();
		const ws = settings?.workspaces?.[key.workspace];
		if (ws && isCloudWorkspace(ws)) {
			return this.getRemoteDal(key.workspace, ws);
		}
		if (ws && !isCloudWorkspace(ws) && this.wrapLocalDal) {
			return this.wrapLocalDal(key.workspace, ws, this.localDal);
		}
		return this.localDal;
	}

	async keyToPath(key: FileSystemPath): Promise<string> {
		return (await this.resolveDal(key)).keyToPath(key);
	}

	keyToFileName(key: FileSystemPath): string {
		return this.localDal.keyToFileName(key);
	}

	async readJson(key: FileSystemPath): Promise<unknown | null> {
		return (await this.resolveDal(key)).readJson(key);
	}

	async writeJson(key: FileSystemPath, value: unknown): Promise<void> {
		return (await this.resolveDal(key)).writeJson(key, value);
	}

	async updateJson(key: FileSystemPath, value: unknown): Promise<void> {
		return (await this.resolveDal(key)).updateJson(key, value);
	}

	async deleteJson(key: FileSystemPath): Promise<void> {
		return (await this.resolveDal(key)).deleteJson(key);
	}

	async readText(key: FileSystemPath): Promise<string | null> {
		return (await this.resolveDal(key)).readText(key);
	}

	async writeText(key: FileSystemPath, content: string): Promise<void> {
		return (await this.resolveDal(key)).writeText(key, content);
	}

	async updateText(key: FileSystemPath, content: string): Promise<void> {
		return (await this.resolveDal(key)).updateText(key, content);
	}

	async appendText(key: FileSystemPath, content: string): Promise<void> {
		return (await this.resolveDal(key)).appendText(key, content);
	}

	async deleteText(key: FileSystemPath): Promise<void> {
		return (await this.resolveDal(key)).deleteText(key);
	}

	async createDirectory(path: FileSystemPath): Promise<void> {
		return (await this.resolveDal(path)).createDirectory(path);
	}

	async openDirectory(path: FileSystemPath): Promise<DataAccessLayer> {
		return (await this.resolveDal(path)).openDirectory(path);
	}

	async deleteDirectory(path: FileSystemPath): Promise<void> {
		return (await this.resolveDal(path)).deleteDirectory(path);
	}

	async checkDirectory(path: FileSystemPath): Promise<boolean> {
		return (await this.resolveDal(path)).checkDirectory(path);
	}

	async listDirectory(path: FileSystemPath): Promise<DirEntry[]> {
		return (await this.resolveDal(path)).listDirectory(path);
	}

	async nearestExisting(path: string): Promise<FolderLocation> {
		return this.localDal.nearestExisting(path);
	}

	async isWritable(path: string): Promise<boolean> {
		return this.localDal.isWritable(path);
	}

	async getWorkspaceDashboard(workspaceId: string): Promise<WorkspaceDashboardData | null> {
		const dal = await this.resolveDal({
			scope: 'workspace',
			type: 'directory',
			workspace: workspaceId,
		});
		return dal.getWorkspaceDashboard ? dal.getWorkspaceDashboard(workspaceId) : null;
	}

	async getCategoryOverview(
		workspaceId: string,
		category: string,
	): Promise<CategoryOverviewData | null> {
		const dal = await this.resolveDal({
			scope: 'category',
			type: 'directory',
			workspace: workspaceId,
			category,
		});
		return dal.getCategoryOverview ? dal.getCategoryOverview(workspaceId, category) : null;
	}
}
