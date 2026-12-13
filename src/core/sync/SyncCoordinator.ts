import type { DataAccessLayer, FileSystemPath } from '../../types.js';
import type { CloudService } from '../cloud/CloudConnectionManager.js';
import {
	isCloudWorkspace,
	type AppConfig,
	type LocalWorkspaceConfig,
	type WorkspaceSyncConfig,
} from '../config/app-config.js';
import type { CredentialStore } from '../ports.js';
import { PipelineError } from '../utils/errors.js';
import { generateSyncKeyBase64, importSyncKey, type SyncKeyBundle } from './crypto.js';
import { SyncClient } from './SyncClient.js';
import { SyncEngine, type SyncConflictInfo, type SyncRunResult } from './SyncEngine.js';
import { SyncJournal, SyncTrackingDal } from './SyncTrackingDal.js';

export type WorkspaceSyncStatus = 'disabled' | 'idle' | 'syncing' | 'offline' | 'conflict' | 'error';

export interface WorkspaceSyncState {
	status: WorkspaceSyncStatus;
	lastSync: number | null;
	pendingCount: number;
	conflicts: SyncConflictInfo[];
	errorMessage?: string;
}

export interface SyncService {
	getState(workspaceId: string): WorkspaceSyncState;
	onStateChange(listener: (workspaceId: string, state: WorkspaceSyncState) => void): () => void;
	onRemoteSynced(listener: (workspaceId: string, result: SyncRunResult) => void): () => void;
	syncWorkspace(workspaceId: string): Promise<SyncRunResult | null>;
	syncAllEnabled(): Promise<void>;
	generateAndStoreKey(credentialRef: string): Promise<string>;
	importAndStoreKey(credentialRef: string, base64Key: string): Promise<void>;
}

export interface SyncCoordinatorOptions {
	localDal: DataAccessLayer;
	getAppSettings: () => Promise<AppConfig | null>;
	credentials: CredentialStore;
	cloud: CloudService;
	fetchFn?: typeof fetch;
}

const DEFAULT_STATE: WorkspaceSyncState = {
	status: 'disabled',
	lastSync: null,
	pendingCount: 0,
	conflicts: [],
};

/**
 * Coordinates local-first zero-knowledge sync across workspaces:
 * - Wraps `localDal` with `SyncTrackingDal` for workspaces with `sync.enabled`
 * - Runs `SyncEngine` on demand or startup
 * - Emits reactive sync status & remote-pull notifications for the UI/cache
 */
export class SyncCoordinator implements SyncService {
	private readonly localDal: DataAccessLayer;
	private readonly getAppSettings: () => Promise<AppConfig | null>;
	private readonly credentials: CredentialStore;
	private readonly cloud: CloudService;
	private readonly fetchFn?: typeof fetch;

	private readonly journals = new Map<string, SyncJournal>();
	private readonly trackingDals = new Map<string, SyncTrackingDal>();
	private readonly keyCache = new Map<string, { raw: string; bundle: SyncKeyBundle }>();
	private readonly tokenCache = new Map<string, string>();
	private readonly states = new Map<string, WorkspaceSyncState>();
	private readonly inFlight = new Map<string, Promise<SyncRunResult | null>>();

	private readonly stateListeners = new Set<(wid: string, state: WorkspaceSyncState) => void>();
	private readonly remoteSyncedListeners = new Set<(wid: string, res: SyncRunResult) => void>();

	constructor(options: SyncCoordinatorOptions) {
		this.localDal = options.localDal;
		this.getAppSettings = options.getAppSettings;
		this.credentials = options.credentials;
		this.cloud = options.cloud;
		this.fetchFn = options.fetchFn;
	}

	getState(workspaceId: string): WorkspaceSyncState {
		return this.states.get(workspaceId) ?? { ...DEFAULT_STATE };
	}

	onStateChange(listener: (workspaceId: string, state: WorkspaceSyncState) => void): () => void {
		this.stateListeners.add(listener);
		return () => {
			this.stateListeners.delete(listener);
		};
	}

	onRemoteSynced(listener: (workspaceId: string, result: SyncRunResult) => void): () => void {
		this.remoteSyncedListeners.add(listener);
		return () => {
			this.remoteSyncedListeners.delete(listener);
		};
	}

	private setState(workspaceId: string, next: WorkspaceSyncState): void {
		this.states.set(workspaceId, next);
		for (const listener of this.stateListeners) {
			listener(workspaceId, next);
		}
	}

	private getJournal(workspaceId: string): SyncJournal {
		let journal = this.journals.get(workspaceId);
		if (!journal) {
			journal = new SyncJournal(this.localDal, workspaceId);
			this.journals.set(workspaceId, journal);
		}
		return journal;
	}

	private async resolveKeyBundle(syncConfig: WorkspaceSyncConfig): Promise<SyncKeyBundle> {
		const raw = await this.credentials.lookup(syncConfig.encryption_key_ref);
		if (!raw) {
			throw new PipelineError(
				`Missing sync encryption key "${syncConfig.encryption_key_ref}".`,
				'failed',
			);
		}
		const cached = this.keyCache.get(syncConfig.encryption_key_ref);
		if (cached && cached.raw === raw) {
			return cached.bundle;
		}
		const bundle = await importSyncKey(raw);
		this.keyCache.set(syncConfig.encryption_key_ref, { raw, bundle });
		return bundle;
	}

	getTrackingDal(workspaceId: string, config: LocalWorkspaceConfig): DataAccessLayer {
		const syncConfig = config.sync;
		if (!syncConfig?.enabled) {
			return this.localDal;
		}
		let tracking = this.trackingDals.get(workspaceId);
		if (!tracking) {
			const journal = this.getJournal(workspaceId);
			tracking = new SyncTrackingDal(this.localDal, journal, async () => {
				const latest = await this.getAppSettings();
				const ws = latest?.workspaces?.[workspaceId];
				const activeSync = ws && !isCloudWorkspace(ws) ? ws.sync : syncConfig;
				return this.resolveKeyBundle(activeSync ?? syncConfig);
			});
			this.trackingDals.set(workspaceId, tracking);
		}
		return tracking;
	}

	async generateAndStoreKey(credentialRef: string): Promise<string> {
		const key = generateSyncKeyBase64();
		if (!this.credentials.set) {
			throw new PipelineError('Credential store does not support saving keys.', 'failed');
		}
		await this.credentials.set(credentialRef, key);
		this.keyCache.delete(credentialRef);
		return key;
	}

	async importAndStoreKey(credentialRef: string, base64Key: string): Promise<void> {
		const trimmed = base64Key.trim();
		await importSyncKey(trimmed);
		if (!this.credentials.set) {
			throw new PipelineError('Credential store does not support saving keys.', 'failed');
		}
		await this.credentials.set(credentialRef, trimmed);
		this.keyCache.delete(credentialRef);
	}

	async syncWorkspace(workspaceId: string): Promise<SyncRunResult | null> {
		const existing = this.inFlight.get(workspaceId);
		if (existing) {
			return existing;
		}
		const task = this.runSync(workspaceId).finally(() => {
			this.inFlight.delete(workspaceId);
		});
		this.inFlight.set(workspaceId, task);
		return task;
	}

	private async runSync(workspaceId: string): Promise<SyncRunResult | null> {
		const settings = await this.getAppSettings();
		const ws = settings?.workspaces?.[workspaceId];
		if (!ws || isCloudWorkspace(ws) || !ws.sync?.enabled) {
			this.setState(workspaceId, { ...DEFAULT_STATE, status: 'disabled' });
			return null;
		}

		const syncConfig = ws.sync;
		const prev = this.getState(workspaceId);
		this.setState(workspaceId, {
			...prev,
			status: 'syncing',
			errorMessage: undefined,
		});

		try {
			const keyBundle = await this.resolveKeyBundle(syncConfig);
			const serverKey = await this.credentials.lookup(syncConfig.credential_ref);
			if (!serverKey) {
				throw new PipelineError(
					`Missing sync server key "${syncConfig.credential_ref}".`,
					'failed',
				);
			}

			const journal = this.getJournal(workspaceId);
			await this.seedJournalIfEmpty(workspaceId, journal, keyBundle);

			const getToken = async (): Promise<string | undefined> => {
				let token = this.tokenCache.get(workspaceId);
				if (!token) {
					token = await this.cloud.loginAndProvision(
						syncConfig.cloudUrl,
						syncConfig.remoteWorkspaceId,
						serverKey,
					);
					this.tokenCache.set(workspaceId, token);
				}
				return token;
			};

			const client = new SyncClient({
				cloudUrl: syncConfig.cloudUrl,
				remoteWorkspaceId: syncConfig.remoteWorkspaceId,
				getToken,
				fetchFn: this.fetchFn,
			});

			const engine = new SyncEngine({
				localDal: this.localDal,
				workspaceId,
				deviceId: syncConfig.deviceId,
				keyBundle,
				journal,
				client,
			});

			let result: SyncRunResult;
			try {
				result = await engine.sync();
			} catch (err) {
				// Refresh JWT once if expired/rejected
				this.tokenCache.delete(workspaceId);
				throw err;
			}

			const stateAfter = await journal.load();
			const pendingCount = Object.values(stateAfter).filter((e) => e.dirty).length;
			this.setState(workspaceId, {
				status: result.conflicts.length > 0 ? 'conflict' : 'idle',
				lastSync: Date.now(),
				pendingCount,
				conflicts: result.conflicts,
			});

			if (result.pulled > 0 || result.deletedLocally > 0) {
				for (const listener of this.remoteSyncedListeners) {
					listener(workspaceId, result);
				}
			}

			return result;
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			const journal = this.getJournal(workspaceId);
			const stateAfter = await journal.load().catch(() => ({}));
			const pendingCount = Object.values(stateAfter).filter((e) => e.dirty).length;
			const isOffline =
				message.includes('request failed') ||
				message.includes('fetch') ||
				message.includes('ECONNREFUSED') ||
				message.includes('Failed to fetch');

			this.setState(workspaceId, {
				status: isOffline ? 'offline' : 'error',
				lastSync: prev.lastSync,
				pendingCount,
				conflicts: prev.conflicts,
				errorMessage: message,
			});
			return null;
		}
	}

	async syncAllEnabled(): Promise<void> {
		const settings = await this.getAppSettings();
		if (!settings) return;
		const tasks: Promise<unknown>[] = [];
		for (const [id, ws] of Object.entries(settings.workspaces)) {
			if (!isCloudWorkspace(ws) && ws.sync?.enabled) {
				tasks.push(this.syncWorkspace(id));
			}
		}
		await Promise.all(tasks);
	}

	/**
	 * When sync is first enabled on an existing local workspace, queue existing
	 * workspace, category, and instance files into `SyncJournal` so they upload on first sync.
	 */
	private async seedJournalIfEmpty(
		workspaceId: string,
		journal: SyncJournal,
		keyBundle: SyncKeyBundle,
	): Promise<void> {
		const current = await journal.load();
		if (Object.keys(current).length > 0) {
			return;
		}

		const wsFiles: Array<{ path: FileSystemPath; kind: 'json' | 'text' }> = [
			{ path: { scope: 'workspace', type: 'log', workspace: workspaceId, name: 'audit' }, kind: 'text' },
			{ path: { scope: 'workspace', type: 'json', workspace: workspaceId, name: 'sparks' }, kind: 'json' },
			{ path: { scope: 'workspace', type: 'json', workspace: workspaceId, name: 'daily-buckets' }, kind: 'json' },
		];

		for (const item of wsFiles) {
			const exists =
				item.kind === 'json'
					? (await this.localDal.readJson(item.path)) !== null
					: (await this.localDal.readText(item.path)) !== null;
			if (exists) {
				await journal.recordChange(keyBundle, item.path, item.kind, false);
			}
		}

		const catEntries = await this.localDal
			.listDirectory({ scope: 'workspace', type: 'directory', workspace: workspaceId, name: 'categories' })
			.catch(() => []);

		for (const cat of catEntries) {
			if (!cat.isDirectory) continue;
			const catFiles: Array<{ path: FileSystemPath; kind: 'json' | 'text' }> = [
				{ path: { scope: 'category', type: 'json', workspace: workspaceId, category: cat.name, name: 'data' }, kind: 'json' },
				{ path: { scope: 'category', type: 'json', workspace: workspaceId, category: cat.name, name: 'metadata' }, kind: 'json' },
				{ path: { scope: 'category', type: 'json', workspace: workspaceId, category: cat.name, name: 'reminders' }, kind: 'json' },
				{ path: { scope: 'category', type: 'markdown', workspace: workspaceId, category: cat.name, name: 'template' }, kind: 'text' },
			];
			for (const item of catFiles) {
				const exists =
					item.kind === 'json'
						? (await this.localDal.readJson(item.path)) !== null
						: (await this.localDal.readText(item.path)) !== null;
				if (exists) {
					await journal.recordChange(keyBundle, item.path, item.kind, false);
				}
			}

			const agentEntries = await this.localDal
				.listDirectory({ scope: 'category', type: 'directory', workspace: workspaceId, category: cat.name, name: 'agents' })
				.catch(() => []);
			for (const ag of agentEntries) {
				if (!ag.isFile || !ag.name.endsWith('.md')) continue;
				const name = ag.name.slice(0, -3);
				await journal.recordChange(
					keyBundle,
					{ scope: 'category', type: 'agent', workspace: workspaceId, category: cat.name, name },
					'text',
					false,
				);
			}
		}
	}
}
