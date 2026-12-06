import { DataAccessApi } from '../core/files/DataAccessApi.js';
import { PipelineError } from '../core/utils/errors.js';
import { NodeFileSystem } from '../node/fs/NodeFileSystem.js';
import { NodeFolderInspector } from '../node/fs/NodeFolderInspector.js';
import type { DataAccessLayer, FileSystemPath } from '../types.js';

const VALID_WORKSPACE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export function assertValidWorkspaceId(wid: string): void {
	if (!VALID_WORKSPACE_ID.test(wid)) {
		throw new PipelineError(
			`Invalid workspace id "${wid}". Use 1-64 alphanumeric characters, hyphens, or underscores.`,
			'invalid',
		);
	}
}

export interface ProvisionResult {
	workspace: string;
	created: boolean;
}

/**
 * Manages cloud workspaces stored under a single root folder on the server.
 * Each workspace lives at `<cloudRoot>/<workspaceId>/` and is accessed through
 * `DataAccessApi` + `NodeFileSystem` for full parity with the local client DAL.
 */
export class CloudWorkspaceStore {
	private readonly fs: NodeFileSystem;
	private readonly folderInspector: NodeFolderInspector;

	constructor(private readonly cloudRoot: string) {
		this.fs = new NodeFileSystem(cloudRoot);
		this.folderInspector = new NodeFolderInspector(cloudRoot);
	}

	async init(): Promise<void> {
		await this.fs.ensureDirectory('');
	}

	async listWorkspaces(): Promise<string[]> {
		const entries = await this.fs.listDirectory('');
		return entries
			.filter((entry) => entry.isDirectory && VALID_WORKSPACE_ID.test(entry.name))
			.map((entry) => entry.name)
			.sort();
	}

	async workspaceExists(wid: string): Promise<boolean> {
		assertValidWorkspaceId(wid);
		return this.fs.fileExists(wid);
	}

	/**
	 * Idempotently provisions a workspace directory (`<cloudRoot>/<wid>/categories/`).
	 */
	async provisionWorkspace(wid: string): Promise<ProvisionResult> {
		assertValidWorkspaceId(wid);
		const existed = await this.fs.fileExists(wid);
		await this.fs.ensureDirectory(`${wid}/categories`);
		return { workspace: wid, created: !existed };
	}

	/**
	 * Returns a `DataAccessLayer` scoped strictly to `wid`.
	 * Throws `not_found` if the workspace has not been provisioned yet.
	 */
	async getDal(wid: string): Promise<DataAccessLayer> {
		assertValidWorkspaceId(wid);
		if (!(await this.fs.fileExists(wid))) {
			throw new PipelineError(`Cloud workspace not found: ${wid}`, 'not_found');
		}
		return new DataAccessApi({
			appRoot: this.cloudRoot,
			fs: this.fs,
			folderInspector: this.folderInspector,
			getAppSettings: async () => ({
				workspaces: {
					[wid]: { name: wid, path: wid },
				},
				integrations: {},
			}),
		});
	}

	/**
	 * Validates that a `FileSystemPath` from a remote client is allowed for `wid`.
	 */
	normalizeScopedKey(wid: string, key: FileSystemPath): FileSystemPath {
		if (key.scope === 'app-settings') {
			throw new PipelineError('app-settings scope is not permitted on the cloud server.', 'invalid');
		}
		if (key.workspace !== undefined && key.workspace !== wid) {
			throw new PipelineError(
				`Workspace mismatch: key specifies "${key.workspace}" but route is "${wid}".`,
				'invalid',
			);
		}
		return { ...key, workspace: wid };
	}
}
