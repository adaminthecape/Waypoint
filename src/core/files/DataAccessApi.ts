import { errorCode, PipelineError } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import type { DirEntry, FileSystemInterface, FolderInspector, FolderLocation } from '../ports.js';
import { DataAccessLayer, FileSystemPath } from '../../types.js';
import type { AppConfig, WorkspaceConfig } from '../config/app-config.js';

type DataAccessApiOpts = {
	appRoot: string;
	fs: FileSystemInterface;
	folderInspector: FolderInspector;
	/** Supplies the app settings that workspace paths are resolved from. */
	getAppSettings: () => Promise<AppConfig | null>;
};

/**
 * This class wraps around the Node.js FileSystem handler, providing utilities
 * for POSIX-compliant file system operations, and consistent path resolution
 * based on the structured FileSystemPath objects.
 * 
 * It is intended to be the primary interface between the application logic and 
 * the underlying file system, ensuring consistent handling of paths, directories,
 * and file operations.
 */
/**
 * A category or instance id used as one path segment. Separators and dot segments would let the key
 * leave its directory, and absolute keys skip the file system's containment check.
 */
function assertPathSegment(segment: string, what: string): void {
	if (segment === '.' || segment === '..' || /[/\\]/.test(segment)) {
		throw new PipelineError(`Invalid ${what}: ${segment}`, 'invalid');
	}
}

export class DataAccessApi implements DataAccessLayer {
	private appRoot: string;
	private folderInspector: FolderInspector;
	private fs: FileSystemInterface;
	private getAppSettings: DataAccessApiOpts['getAppSettings'];

	constructor(opts: DataAccessApiOpts) {
		this.appRoot = opts.appRoot;
		this.folderInspector = opts.folderInspector;
		this.fs = opts.fs;
		this.getAppSettings = opts.getAppSettings;
	}

	/**
	 * Retrieves the settings for a specific workspace from the app settings.
	 */
	private async getWorkspaceSettings(workspace: string): Promise<WorkspaceConfig> {
		const settings = await this.getAppSettings();
		const workspaceSettings = settings?.workspaces?.[workspace];
		if (!workspaceSettings?.name) {
			throw new PipelineError(`Workspace not found in app settings: ${workspace}`, 'not_found');
		}
		return workspaceSettings;
	}

	/**
	 * Converts a FileSystemPath object into a corresponding file name.
	 * The file name is determined based on the type of the file and its associated metadata.
	 * For instance, chat history files are named using the instance ID with a `.json` extension,
	 * while markdown documents use the instance ID with a `.md` extension.
	 *
	 * @param path - The FileSystemPath object representing the file's logical location.
	 * @returns The corresponding file name as a string.
	 * @throws PipelineError if the path cannot be converted to a valid file name.
	 */
	keyToFileName(path: FileSystemPath): string {
		const { scope, type, instance, stage, name } = path;

		if (scope === 'instance') {
			// chat history file
			if (instance && (type === 'json') && (name === 'chat')) {
				return `${instance}.json`;
			}

			// instance document
			if (instance && stage) {
				return `${instance}.md`;
			}
		}

		if (name) {
			switch (type) {
				case 'agent':
				case 'markdown':
					return `${name}.md`;
				case 'json':
					return `${name}.json`;
				case 'log':
					return `${name}.log`;
				case 'directory':
					return `${name}/`;
				default:
					throw new PipelineError(`Unsupported type: ${type}`, 'invalid');
			}
		}

		throw new PipelineError(`Cannot determine file name for path: ${JSON.stringify(path)}`, 'invalid');
	}

	/**
	 * Converts a FileSystemPath object into a corresponding relative path on disk
	 */
	async keyToPath(path: FileSystemPath): Promise<string> {
		const {
			scope,
			type,
			workspace,
			category,
			instance,
			stage,
			name
		} = path;

		const filename = this.keyToFileName(path);

		if (scope === 'app-settings') {
			// resolve the path for app-settings scope
			return `data/${filename}`;
		}

		const getWorkspacePath = async (workspace: unknown) => {
			if (typeof workspace !== 'string') {
				throw new PipelineError(`Invalid workspace: ${workspace}`, 'invalid');
			}
			// workspace might be in any folder on the disk, stored in app settings as 'path'
			const ws = await this.getWorkspaceSettings(workspace);
			if (!ws?.path) {
				throw new PipelineError(`Workspace path not found in app settings: ${workspace}`, 'not_found');
			}
			return ws.path;
		};

		const wsPath = await getWorkspacePath(workspace);

		if (scope === 'workspace') {
			if (!workspace) {
				throw new PipelineError(`Workspace is required for workspace scope`, 'invalid');
			}

			if (type === 'directory') {
				return `${wsPath}/${name}`;
			}

			return `${wsPath}/${filename}`;
		}

		if (scope === 'category') {
			if (!category) {
				throw new PipelineError(`Category is required for category scope`, 'invalid');
			}
			assertPathSegment(category, 'category');

			if (type === 'directory') {
				if (name === category) {
					// return root directory of the category within the workspace
					return `${wsPath}/categories/${name}`;
				}

				// return subdirectory within the category (e.g., 'agents', 'chats', 'inbox')
				return `${wsPath}/categories/${category}/${name}`;
			}

			if (type === 'agent') {
				return `${wsPath}/categories/${category}/agents/${filename}`;
			}

			if (!instance) {
				return `${wsPath}/categories/${category}/${filename}`;
			}

			if (instance && (type === 'json') && (name === 'chat')) {
				return `${wsPath}/categories/${category}/chats/${filename}`;
			}

			if (instance && stage) {
				return `${wsPath}/categories/${category}/instances/${instance}/${stage}/${filename}`;
			}

			throw new PipelineError(`Invalid path for category scope`, 'invalid');
		}

		if (scope === 'instance') {
			if (!workspace) {
				throw new PipelineError(`Workspace is required for instance scope`, 'invalid');
			}

			if (!category) {
				throw new PipelineError(`Category is required for instance scope`, 'invalid');
			}
			assertPathSegment(category, 'category');

			// stageDir
			if ((type === 'directory') && stage) {
				return `${wsPath}/categories/${category}/inbox/${stage}/`;
			}

			if (!instance) {
				throw new PipelineError(`Instance is required for instance scope`, 'invalid');
			}
			assertPathSegment(instance, 'instance id');

			// chat
			if ((type === 'json') && (name === 'chat')) {
				return `${wsPath}/categories/${category}/chats/${filename}`;
			}

			// instance document
			return `${wsPath}/categories/${category}/inbox/${stage}/${filename}`;
		}

		throw new PipelineError(`Unsupported scope: ${scope}`, 'invalid');
	}

	async readText(key: FileSystemPath): Promise<string | null> {
		return this.fs.readTextIfExists(await this.keyToPath(key));
	}

	async writeText(key: FileSystemPath, value: any): Promise<void> {
		await this.fs.writeText(await this.keyToPath(key), value);
	}

	async updateText(key: FileSystemPath, content: string): Promise<void> {
		const existing = await this.readText(key) || '';
		const updated = existing + content;
		await this.writeText(key, updated);
	}

	async appendText(key: FileSystemPath, content: string): Promise<void> {
		await this.fs.appendText(await this.keyToPath(key), content);
	}

	async deleteText(key: FileSystemPath): Promise<void> {
		await this.fs.removePath(await this.keyToPath(key));
	}

	async readJson(key: FileSystemPath): Promise<any> {
		const text = await this.readText(key);
		return text ? parseJson(text, key.name ?? key.scope) : null;
	}

	async writeJson(key: FileSystemPath, value: unknown): Promise<void> {
		return this.writeText(key, JSON.stringify(value, null, 2));
	}

	async updateJson(key: FileSystemPath, value: any): Promise<void> {
		const existing = await this.readJson(key) || {};
		const updated = { ...existing, ...value };
		await this.writeText(key, JSON.stringify(updated, null, 2));
	}

	async deleteJson(key: FileSystemPath): Promise<void> {
		await this.deleteText(key);
	}

	private async recursivelyCreateParentDirectories(key: FileSystemPath): Promise<void> {
		const path = await this.keyToPath(key);
		const parentPath = path.replace(/\/[^\/]+$/, '');
		if (parentPath) {
			await this.fs.createDirectoryIfMissing(parentPath);
		}
	}

	async createDirectory(key: FileSystemPath): Promise<void> {
		await this.recursivelyCreateParentDirectories(key);
		await this.fs.createDirectoryIfMissing(await this.keyToPath(key));
	}

	async openDirectory(path: FileSystemPath): Promise<DataAccessLayer> {
		const dirPath = await this.keyToPath(path);
		await this.fs.createDirectoryIfMissing(dirPath);
		return new DataAccessApi({
			appRoot: this.appRoot,
			fs: this.fs,
			folderInspector: this.folderInspector,
			getAppSettings: this.getAppSettings
		});
	}

	async deleteDirectory(key: FileSystemPath): Promise<void> {
		await this.fs.removePath(await this.keyToPath(key));
	}

	async checkDirectory(key: FileSystemPath): Promise<boolean> {
		try {
			const list = await this.listDirectory(key);
			return Array.isArray(list);
		} catch (err) {
			if (errorCode(err) === 'ENOENT') {
				return false;
			}
			throw err;
		}
	}

	async listDirectory(key: FileSystemPath): Promise<DirEntry[]> {
		const dirPath = await this.keyToPath(key);
		return this.fs.listDirectory(dirPath);
	}

	async nearestExisting(key: string): Promise<FolderLocation> {
		return this.folderInspector.nearestExisting(key);
	}

	/**
	 * Proves the folder is writable by creating and removing a probe file. Node's access check
	 * does not reliably reflect folder permissions on Windows.
	 */
	async isWritable(folder: string): Promise<boolean> {
		return this.folderInspector.isWritable(folder);
	}
}
