import { PipelineError } from '../utils/errors.js';
import type { DataAccessLayer } from '../../types.js';
import { PathBuilder } from '../../paths.js';
import {
	AppConfigStore,
	isCloudWorkspace,
	workspaceConfigSchema,
	type CloudWorkspaceConfig,
	type WorkspaceConfig,
} from './app-config.js';
import { WorkspaceFileApi } from '../file-api/WorkspaceFileApi.js';

/**
 * Manages the workspace registry in app config. Folder checks and file access go through
 * injected ports, so this module does not touch the host file system.
 */
export class WorkspaceRegistry {
	constructor(
		private readonly config: AppConfigStore,
		private readonly dal: DataAccessLayer,
		private readonly onAddCloudWorkspace?: (workspace: CloudWorkspaceConfig) => Promise<void>,
	) {}

	/**
	 * Registers a workspace without selecting it.
	 * For local workspaces, the path must not exist yet and its nearest ancestor must be writable.
	 * For cloud workspaces, local folder checks are skipped and `onAddCloudWorkspace` provisions/connects it.
	 */
	async add(workspace: WorkspaceConfig): Promise<void> {
		const appConfig = await this.config.get();
		if (appConfig.workspaces[workspace.name]) {
			throw new PipelineError(`Workspace already exists: ${workspace.name}`, 'conflict');
		}
		workspaceConfigSchema.parse(workspace);

		if (isCloudWorkspace(workspace)) {
			await this.update(workspace);
			try {
				await this.onAddCloudWorkspace?.(workspace);
			} catch (err) {
				await this.delete(workspace.name).catch(() => {});
				throw err;
			}
			return;
		}

		const location = await this.dal.nearestExisting(workspace.path);
		if (location.exists) {
			throw new PipelineError(`Path already exists: ${workspace.path}`, 'conflict');
		}
		if (!location.isDirectory) {
			throw new PipelineError(
				`Cannot create ${workspace.path}: ${location.path} is not a folder.`,
				'invalid',
			);
		}
		if (!(await this.dal.isWritable(location.path))) {
			throw new PipelineError(`Path is not writable: ${workspace.path}`, 'invalid');
		}
		await this.update(workspace);
		try {
			await this.dal.createDirectory(PathBuilder.workspace.categories(workspace.name));
		} catch (err) {
			await this.delete(workspace.name).catch(() => {});
			throw err;
		}
	}

	async update(workspace: WorkspaceConfig): Promise<void> {
		await this.config.update((appConfig) => ({
			...appConfig,
			workspaces: { ...appConfig.workspaces, [workspace.name]: workspace },
		}));
	}

	/** Deletes a workspace from the app configuration. */
	async delete(name: string): Promise<void> {
		await this.config.update((appConfig) => {
			if (!appConfig.workspaces[name]) {
				throw new PipelineError(`Workspace not found: ${name}`, 'not_found');
			}
			const { [name]: _removed, ...workspaces } = appConfig.workspaces;
			const selected =
				appConfig.selected_workspace === name ? undefined : appConfig.selected_workspace;
			return { ...appConfig, workspaces, selected_workspace: selected };
		});
	}

	async list(): Promise<WorkspaceConfig[]> {
		return Object.values((await this.config.get()).workspaces);
	}

	async select(name: string): Promise<void> {
		await this.config.update((appConfig) => {
			if (!appConfig.workspaces[name]) {
				throw new PipelineError(`Workspace not found: ${name}`, 'not_found');
			}
			return { ...appConfig, selected_workspace: name };
		});
	}

	async getSelected(): Promise<WorkspaceConfig | undefined> {
		const appConfig = await this.config.get();
		const selected = appConfig.selected_workspace;
		return selected ? appConfig.workspaces[selected] : undefined;
	}

	async getSelectedId(): Promise<string | undefined> {
		const appConfig = await this.config.get();
		const selected = appConfig.selected_workspace;
		return selected && appConfig.workspaces[selected] ? selected : undefined;
	}

	/** The workspace's data API. The id is the workspace name, which the DAL resolves through app settings. */
	async getWorkspaceFileApi(name?: string): Promise<WorkspaceFileApi> {
		const appConfig = await this.config.get();
		const workspaceName = name ?? appConfig.selected_workspace;
		if (!workspaceName) {
			throw new PipelineError('No workspace selected.', 'conflict');
		}
		if (!appConfig.workspaces[workspaceName]) {
			throw new PipelineError(`Workspace not found: ${workspaceName}`, 'not_found');
		}
		return new WorkspaceFileApi(this.dal, workspaceName);
	}
}
