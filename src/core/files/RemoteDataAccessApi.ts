import type {
	CategoryOverviewData,
	DataAccessLayer,
	FileSystemPath,
	WorkspaceDashboardData,
} from '../../types.js';
import type { DirEntry, FolderLocation } from '../ports.js';
import { PipelineError, type ErrorKind } from '../utils/errors.js';

export interface RemoteDataAccessApiOptions {
	cloudUrl: string;
	remoteWorkspaceId: string;
	getToken: () => Promise<string | undefined>;
	isConnected: () => boolean;
	fetchFn?: typeof fetch;
}

function statusToErrorKind(status: number): ErrorKind {
	if (status === 400) return 'invalid';
	if (status === 404) return 'not_found';
	if (status === 409) return 'conflict';
	return 'failed';
}

function normalizeBaseUrl(url: string): string {
	return url.replace(/\/+$/, '');
}

/**
 * `DataAccessLayer` implementation that forwards workspace, category, and instance
 * operations over HTTP to a `cloud-server` instance.
 */
export class RemoteDataAccessApi implements DataAccessLayer {
	private readonly baseUrl: string;
	private readonly remoteWorkspaceId: string;
	private readonly getToken: () => Promise<string | undefined>;
	private readonly isConnected: () => boolean;
	private readonly fetchFn: typeof fetch;

	constructor(options: RemoteDataAccessApiOptions) {
		this.baseUrl = normalizeBaseUrl(options.cloudUrl);
		this.remoteWorkspaceId = options.remoteWorkspaceId;
		this.getToken = options.getToken;
		this.isConnected = options.isConnected;
		this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
	}

	private scopeKey(key: FileSystemPath): FileSystemPath {
		if (key.scope === 'app-settings') {
			throw new PipelineError('RemoteDataAccessApi cannot access app-settings scope.', 'invalid');
		}
		return { ...key, workspace: this.remoteWorkspaceId };
	}

	private async requestJson<T>(
		path: string,
		init?: { method?: string; body?: Record<string, unknown> },
	): Promise<T> {
		if (!this.isConnected()) {
			throw new PipelineError(
				`Cloud workspace "${this.remoteWorkspaceId}" is not connected.`,
				'failed',
			);
		}
		const token = await this.getToken();
		if (!token) {
			throw new PipelineError(
				`Missing authentication token for cloud workspace "${this.remoteWorkspaceId}".`,
				'failed',
			);
		}

		const url = `${this.baseUrl}${path}`;
		const headers: Record<string, string> = {
			Authorization: `Bearer ${token}`,
		};
		if (init?.body !== undefined) {
			headers['Content-Type'] = 'application/json';
		}

		let res: Response;
		try {
			res = await this.fetchFn(url, {
				method: init?.method ?? 'GET',
				headers,
				...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
			});
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			throw new PipelineError(`Cloud server request failed: ${detail}`, 'failed');
		}

		if (!res.ok) {
			let message = `Cloud server returned HTTP ${res.status}`;
			try {
				const errBody = (await res.json()) as { error?: string };
				if (errBody?.error) {
					message = errBody.error;
				}
			} catch {
				// Ignore non-JSON error bodies
			}
			throw new PipelineError(message, statusToErrorKind(res.status));
		}

		return (await res.json()) as T;
	}

	private async callDal<T = void>(method: string, body: Record<string, unknown>): Promise<T> {
		const path = `/workspaces/${encodeURIComponent(this.remoteWorkspaceId)}/dal/${encodeURIComponent(method)}`;
		const json = await this.requestJson<{ data?: T }>(path, { method: 'POST', body });
		return json.data as T;
	}

	async keyToPath(key: FileSystemPath): Promise<string> {
		const scoped = this.scopeKey(key);
		return `cloud://${this.remoteWorkspaceId}/${scoped.scope}/${scoped.category ?? ''}/${scoped.name ?? scoped.instance ?? ''}`;
	}

	keyToFileName(key: FileSystemPath): string {
		if (key.scope === 'instance' && key.instance && key.type === 'json' && key.name === 'chat') {
			return `${key.instance}.json`;
		}
		if (key.scope === 'instance' && key.instance && key.stage) {
			return `${key.instance}.md`;
		}
		if (key.name) {
			switch (key.type) {
				case 'agent':
				case 'markdown':
					return `${key.name}.md`;
				case 'json':
					return `${key.name}.json`;
				case 'log':
					return `${key.name}.log`;
				case 'directory':
					return `${key.name}/`;
			}
		}
		throw new PipelineError(`Cannot determine file name for path: ${JSON.stringify(key)}`, 'invalid');
	}

	async readJson(key: FileSystemPath): Promise<unknown | null> {
		return this.callDal<unknown | null>('readJson', { key: this.scopeKey(key) });
	}

	async writeJson(key: FileSystemPath, value: unknown): Promise<void> {
		await this.callDal('writeJson', { key: this.scopeKey(key), value });
	}

	async updateJson(key: FileSystemPath, value: unknown): Promise<void> {
		await this.callDal('updateJson', { key: this.scopeKey(key), value });
	}

	async deleteJson(key: FileSystemPath): Promise<void> {
		await this.callDal('deleteJson', { key: this.scopeKey(key) });
	}

	async readText(key: FileSystemPath): Promise<string | null> {
		return this.callDal<string | null>('readText', { key: this.scopeKey(key) });
	}

	async writeText(key: FileSystemPath, content: string): Promise<void> {
		await this.callDal('writeText', { key: this.scopeKey(key), content });
	}

	async updateText(key: FileSystemPath, content: string): Promise<void> {
		await this.callDal('updateText', { key: this.scopeKey(key), content });
	}

	async appendText(key: FileSystemPath, content: string): Promise<void> {
		await this.callDal('appendText', { key: this.scopeKey(key), content });
	}

	async deleteText(key: FileSystemPath): Promise<void> {
		await this.callDal('deleteText', { key: this.scopeKey(key) });
	}

	async createDirectory(path: FileSystemPath): Promise<void> {
		await this.callDal('createDirectory', { key: this.scopeKey(path) });
	}

	async openDirectory(path: FileSystemPath): Promise<DataAccessLayer> {
		await this.callDal('openDirectory', { key: this.scopeKey(path) });
		return this;
	}

	async deleteDirectory(path: FileSystemPath): Promise<void> {
		await this.callDal('deleteDirectory', { key: this.scopeKey(path) });
	}

	async checkDirectory(path: FileSystemPath): Promise<boolean> {
		return this.callDal<boolean>('checkDirectory', { key: this.scopeKey(path) });
	}

	async listDirectory(path: FileSystemPath): Promise<DirEntry[]> {
		return this.callDal<DirEntry[]>('listDirectory', { key: this.scopeKey(path) });
	}

	async nearestExisting(_path: string): Promise<FolderLocation> {
		throw new PipelineError('nearestExisting is not supported for cloud workspaces.', 'invalid');
	}

	async isWritable(_path: string): Promise<boolean> {
		throw new PipelineError('isWritable is not supported for cloud workspaces.', 'invalid');
	}

	async getWorkspaceDashboard(_workspaceId: string): Promise<WorkspaceDashboardData> {
		const path = `/workspaces/${encodeURIComponent(this.remoteWorkspaceId)}/dashboard`;
		return this.requestJson<WorkspaceDashboardData>(path);
	}

	async getCategoryOverview(_workspaceId: string, category: string): Promise<CategoryOverviewData> {
		const path = `/workspaces/${encodeURIComponent(this.remoteWorkspaceId)}/categories/${encodeURIComponent(category)}/overview`;
		return this.requestJson<CategoryOverviewData>(path);
	}
}
