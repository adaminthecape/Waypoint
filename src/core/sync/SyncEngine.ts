import type { DataAccessLayer, FileSystemPath } from '../../types.js';
import { parseJson } from '../utils/json.js';
import {
	decryptSyncPayload,
	encryptSyncPayload,
	type SyncKeyBundle,
} from './crypto.js';
import type { SyncClient } from './SyncClient.js';
import type { SyncJournal } from './SyncTrackingDal.js';
import type { SyncPushChange, SyncPushConflict } from './types.js';

interface SyncEnvelope {
	path: FileSystemPath;
	kind: 'json' | 'text';
	content: unknown;
}

export interface SyncConflictInfo {
	blobId: string;
	path: FileSystemPath;
	conflictCopyPath?: FileSystemPath;
	reason: 'concurrent_edit' | 'push_race';
}

export interface SyncRunResult {
	pulled: number;
	pushed: number;
	deletedLocally: number;
	conflicts: SyncConflictInfo[];
}

export interface SyncEngineOptions {
	localDal: DataAccessLayer;
	workspaceId: string;
	deviceId: string;
	keyBundle: SyncKeyBundle;
	journal: SyncJournal;
	client: SyncClient;
}

function makeConflictCopyKey(path: FileSystemPath, remoteDeviceId: string): FileSystemPath {
	const safeDevice = remoteDeviceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'remote';
	const baseName = path.name ?? path.instance ?? 'item';
	return {
		...path,
		name: `${baseName}.conflict.${safeDevice}`,
	};
}

/**
 * Reconciles a local workspace (`localDal` + `SyncJournal`) with a zero-knowledge
 * `cloud-server` sync endpoint using client-side AES-256-GCM encryption.
 */
export class SyncEngine {
	private readonly localDal: DataAccessLayer;
	private readonly workspaceId: string;
	private readonly deviceId: string;
	private readonly keyBundle: SyncKeyBundle;
	private readonly journal: SyncJournal;
	private readonly client: SyncClient;

	constructor(options: SyncEngineOptions) {
		this.localDal = options.localDal;
		this.workspaceId = options.workspaceId;
		this.deviceId = options.deviceId;
		this.keyBundle = options.keyBundle;
		this.journal = options.journal;
		this.client = options.client;
	}

	private withWorkspace(path: FileSystemPath): FileSystemPath {
		return { ...path, workspace: this.workspaceId };
	}

	private async ensureParentDirs(path: FileSystemPath): Promise<void> {
		if (path.scope === 'category' && path.category) {
			await this.localDal.createDirectory({
				scope: 'category',
				type: 'directory',
				workspace: this.workspaceId,
				category: path.category,
				name: path.category,
			});
			if (path.type === 'agent') {
				await this.localDal.createDirectory({
					scope: 'category',
					type: 'directory',
					workspace: this.workspaceId,
					category: path.category,
					name: 'agents',
				});
			}
		} else if (path.scope === 'instance' && path.category && path.stage) {
			await this.localDal.createDirectory({
				scope: 'instance',
				type: 'directory',
				workspace: this.workspaceId,
				category: path.category,
				stage: path.stage,
				name: path.stage,
			});
		}
	}

	private async writeLocalEnvelope(
		targetPath: FileSystemPath,
		kind: 'json' | 'text',
		content: unknown,
	): Promise<void> {
		const scoped = this.withWorkspace(targetPath);
		await this.ensureParentDirs(scoped);
		if (kind === 'json') {
			await this.localDal.writeJson(scoped, content);
		} else {
			await this.localDal.writeText(scoped, String(content ?? ''));
		}
	}

	private async deleteLocalPath(targetPath: FileSystemPath, kind: 'json' | 'text'): Promise<void> {
		const scoped = this.withWorkspace(targetPath);
		if (kind === 'json') {
			await this.localDal.deleteJson(scoped);
		} else {
			await this.localDal.deleteText(scoped);
		}
	}

	async sync(): Promise<SyncRunResult> {
		const state = await this.journal.load();
		const remoteManifest = await this.client.getManifest();

		let pulled = 0;
		let deletedLocally = 0;
		const conflicts: SyncConflictInfo[] = [];
		const conflictedInPull = new Set<string>();

		// 1. Identify remote entries that differ from our last synced baseline
		const toPull: string[] = [];
		for (const [blobId, remoteMeta] of Object.entries(remoteManifest)) {
			const localEntry = state[blobId];
			if (localEntry?.syncedHash === remoteMeta.hash) {
				continue;
			}
			toPull.push(blobId);
		}

		// 2. Pull and apply remote changes (saving conflict copies if locally dirty)
		if (toPull.length > 0) {
			const pulledBlobs = await this.client.pullBlobs(toPull);
			for (const [blobId, blob] of Object.entries(pulledBlobs)) {
				const localEntry = state[blobId];

				if (blob.meta.deleted) {
					if (localEntry && !localEntry.dirty) {
						await this.deleteLocalPath(localEntry.path, localEntry.kind);
						await this.journal.markSynced(
							blobId,
							localEntry.path,
							localEntry.kind,
							blob.meta.hash,
							true,
						);
						deletedLocally++;
					} else if (localEntry?.dirty) {
						conflictedInPull.add(blobId);
						conflicts.push({
							blobId,
							path: this.withWorkspace(localEntry.path),
							reason: 'concurrent_edit',
						});
					}
					continue;
				}

				if (!blob.ciphertext) continue;
				const plaintext = await decryptSyncPayload(this.keyBundle, blob.ciphertext);
				const envelope = parseJson<SyncEnvelope>(plaintext, 'Sync envelope');

				if (localEntry?.dirty) {
					conflictedInPull.add(blobId);
					const conflictCopy = makeConflictCopyKey(envelope.path, blob.meta.deviceId);
					await this.writeLocalEnvelope(conflictCopy, envelope.kind, envelope.content);
					conflicts.push({
						blobId,
						path: this.withWorkspace(envelope.path),
						conflictCopyPath: this.withWorkspace(conflictCopy),
						reason: 'concurrent_edit',
					});
					continue;
				}

				await this.writeLocalEnvelope(envelope.path, envelope.kind, envelope.content);
				await this.journal.markSynced(
					blobId,
					envelope.path,
					envelope.kind,
					blob.meta.hash,
					false,
				);
				pulled++;
			}
		}

		// 3. Push local dirty changes (skipping entries already flagged as concurrent_edit in pull)
		const refreshedState = await this.journal.load();
		const dirtyEntries = Object.values(refreshedState).filter(
			(e) => e.dirty && !conflictedInPull.has(e.blobId),
		);
		const pushChanges: SyncPushChange[] = [];
		const entryByBlobId = new Map(dirtyEntries.map((e) => [e.blobId, e]));

		for (const entry of dirtyEntries) {
			if (entry.deleted) {
				pushChanges.push({
					blobId: entry.blobId,
					ciphertext: null,
					expectedHash: entry.syncedHash ?? null,
					deleted: true,
					deviceId: this.deviceId,
				});
				continue;
			}

			const scoped = this.withWorkspace(entry.path);
			const content =
				entry.kind === 'json'
					? await this.localDal.readJson(scoped)
					: await this.localDal.readText(scoped);

			if (content === null) {
				pushChanges.push({
					blobId: entry.blobId,
					ciphertext: null,
					expectedHash: entry.syncedHash ?? null,
					deleted: true,
					deviceId: this.deviceId,
				});
				continue;
			}

			const envelope: SyncEnvelope = {
				path: entry.path,
				kind: entry.kind,
				content,
			};
			const ciphertext = await encryptSyncPayload(this.keyBundle, JSON.stringify(envelope));
			pushChanges.push({
				blobId: entry.blobId,
				ciphertext,
				expectedHash: entry.syncedHash ?? null,
				deleted: false,
				deviceId: this.deviceId,
			});
		}

		let pushed = 0;
		if (pushChanges.length > 0) {
			const pushRes = await this.client.pushChanges(pushChanges);
			for (const [blobId, appliedMeta] of Object.entries(pushRes.applied)) {
				const entry = entryByBlobId.get(blobId);
				if (entry) {
					await this.journal.markSynced(
						blobId,
						entry.path,
						entry.kind,
						appliedMeta.hash,
						Boolean(appliedMeta.deleted),
					);
					pushed++;
				}
			}
			for (const c of pushRes.conflicts as SyncPushConflict[]) {
				const entry = entryByBlobId.get(c.blobId);
				if (entry) {
					conflicts.push({
						blobId: c.blobId,
						path: this.withWorkspace(entry.path),
						reason: 'push_race',
					});
				}
			}
		}

		return { pulled, pushed, deletedLocally, conflicts };
	}
}
