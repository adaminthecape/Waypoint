import type {
	CategoryOverviewData,
	DataAccessLayer,
	FileSystemPath,
	WorkspaceDashboardData,
} from '../../types.js';
import type { DirEntry, FolderLocation } from '../ports.js';
import { deriveBlobId, type SyncKeyBundle } from './crypto.js';

export interface SyncJournalEntry {
	blobId: string;
	path: FileSystemPath;
	kind: 'json' | 'text';
	dirty: boolean;
	deleted?: boolean;
	syncedHash?: string;
	updatedAt?: number;
}

export type SyncJournalState = Record<string, SyncJournalEntry>;

const SYNC_JOURNAL_NAME = '.sync-journal';

function stripWorkspace(path: FileSystemPath): FileSystemPath {
	const { workspace: _ws, ...rest } = path;
	return rest;
}

function isSyncableFile(path: FileSystemPath): boolean {
	if (path.scope === 'app-settings') return false;
	if (path.type === 'directory') return false;
	if (path.scope === 'workspace' && path.name === SYNC_JOURNAL_NAME) return false;
	return true;
}

/**
 * Persists per-workspace sync state (`dirty` flags and `syncedHash` baselines)
 * inside the local workspace via `localDal`.
 */
export class SyncJournal {
	private state: SyncJournalState | null = null;

	constructor(
		private readonly localDal: DataAccessLayer,
		private readonly workspaceId: string,
	) {}

	private journalKey(): FileSystemPath {
		return {
			scope: 'workspace',
			type: 'json',
			workspace: this.workspaceId,
			name: SYNC_JOURNAL_NAME,
		};
	}

	async load(): Promise<SyncJournalState> {
		if (this.state) return this.state;
		const raw = await this.localDal.readJson(this.journalKey());
		if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
			this.state = raw as SyncJournalState;
		} else {
			this.state = {};
		}
		return this.state;
	}

	async save(): Promise<void> {
		if (!this.state) return;
		await this.localDal.writeJson(this.journalKey(), this.state);
	}

	async recordChange(
		keyBundle: SyncKeyBundle,
		path: FileSystemPath,
		kind: 'json' | 'text',
		deleted: boolean,
	): Promise<void> {
		if (!isSyncableFile(path)) return;
		const state = await this.load();
		const normalized = stripWorkspace(path);
		const blobId = await deriveBlobId(keyBundle, normalized);
		const existing = state[blobId];
		state[blobId] = {
			blobId,
			path: normalized,
			kind,
			dirty: true,
			deleted,
			syncedHash: existing?.syncedHash,
			updatedAt: Date.now(),
		};
		await this.save();
	}

	async markSynced(
		blobId: string,
		path: FileSystemPath,
		kind: 'json' | 'text',
		hash: string,
		deleted: boolean,
	): Promise<void> {
		const state = await this.load();
		state[blobId] = {
			blobId,
			path: stripWorkspace(path),
			kind,
			dirty: false,
			deleted,
			syncedHash: hash,
			updatedAt: Date.now(),
		};
		await this.save();
	}
}

/**
 * Local-first `DataAccessLayer` wrapper that always reads and writes to `localDal`
 * and marks mutated workspace documents dirty in `SyncJournal` for background sync.
 */
export class SyncTrackingDal implements DataAccessLayer {
	private readonly resolveKeyBundle: () => Promise<SyncKeyBundle>;

	constructor(
		private readonly localDal: DataAccessLayer,
		private readonly journal: SyncJournal,
		keyBundle: SyncKeyBundle | (() => Promise<SyncKeyBundle>),
	) {
		this.resolveKeyBundle = typeof keyBundle === 'function' ? keyBundle : async () => keyBundle;
	}

	keyToPath(key: FileSystemPath): Promise<string> {
		return this.localDal.keyToPath(key);
	}

	keyToFileName(key: FileSystemPath): string {
		return this.localDal.keyToFileName(key);
	}

	readJson(key: FileSystemPath): Promise<unknown | null> {
		return this.localDal.readJson(key);
	}

	async writeJson(key: FileSystemPath, value: unknown): Promise<void> {
		await this.localDal.writeJson(key, value);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'json', false);
	}

	async updateJson(key: FileSystemPath, value: unknown): Promise<void> {
		await this.localDal.updateJson(key, value);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'json', false);
	}

	async deleteJson(key: FileSystemPath): Promise<void> {
		await this.localDal.deleteJson(key);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'json', true);
	}

	readText(key: FileSystemPath): Promise<string | null> {
		return this.localDal.readText(key);
	}

	async writeText(key: FileSystemPath, content: string): Promise<void> {
		await this.localDal.writeText(key, content);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'text', false);
	}

	async updateText(key: FileSystemPath, content: string): Promise<void> {
		await this.localDal.updateText(key, content);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'text', false);
	}

	async appendText(key: FileSystemPath, content: string): Promise<void> {
		await this.localDal.appendText(key, content);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'text', false);
	}

	async deleteText(key: FileSystemPath): Promise<void> {
		await this.localDal.deleteText(key);
		await this.journal.recordChange(await this.resolveKeyBundle(), key, 'text', true);
	}

	createDirectory(path: FileSystemPath): Promise<void> {
		return this.localDal.createDirectory(path);
	}

	openDirectory(path: FileSystemPath): Promise<DataAccessLayer> {
		return this.localDal.openDirectory(path);
	}

	deleteDirectory(path: FileSystemPath): Promise<void> {
		return this.localDal.deleteDirectory(path);
	}

	checkDirectory(path: FileSystemPath): Promise<boolean> {
		return this.localDal.checkDirectory(path);
	}

	listDirectory(path: FileSystemPath): Promise<DirEntry[]> {
		return this.localDal.listDirectory(path);
	}

	nearestExisting(path: string): Promise<FolderLocation> {
		return this.localDal.nearestExisting(path);
	}

	isWritable(path: string): Promise<boolean> {
		return this.localDal.isWritable(path);
	}

	getWorkspaceDashboard?(workspaceId: string): Promise<WorkspaceDashboardData | null> {
		return this.localDal.getWorkspaceDashboard
			? this.localDal.getWorkspaceDashboard(workspaceId)
			: Promise.resolve(null);
	}

	getCategoryOverview?(workspaceId: string, category: string): Promise<CategoryOverviewData | null> {
		return this.localDal.getCategoryOverview
			? this.localDal.getCategoryOverview(workspaceId, category)
			: Promise.resolve(null);
	}
}
