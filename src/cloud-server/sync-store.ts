import type { FileSystemInterface } from '../core/ports.js';
import { sha256Hex } from '../core/sync/crypto.js';
import type {
	SyncManifest,
	SyncManifestEntry,
	SyncPullBlob,
	SyncPushChange,
	SyncPushConflict,
	SyncPushResponse,
} from '../core/sync/types.js';
import { PipelineError } from '../core/utils/errors.js';
import { assertValidWorkspaceId } from './workspace-store.js';

const VALID_BLOB_ID = /^[a-f0-9]{16,128}$/;

export function assertValidBlobId(blobId: string): void {
	if (!VALID_BLOB_ID.test(blobId)) {
		throw new PipelineError(`Invalid sync blobId "${blobId}".`, 'invalid');
	}
}

/**
 * Zero-knowledge encrypted blob & manifest store for `cloud-server`.
 * Uses `FileSystemInterface` with POSIX-style keys under `<wid>/_sync/blobs/<blobId>.enc`
 * and `<wid>/_sync/manifest.json` so storage is decoupled from Node.
 */
export class CloudSyncStore {
	constructor(private readonly fs: FileSystemInterface) {}

	private syncDir(wid: string): string {
		assertValidWorkspaceId(wid);
		return `${wid}/_sync`;
	}

	private blobsDir(wid: string): string {
		return `${this.syncDir(wid)}/blobs`;
	}

	private manifestKey(wid: string): string {
		return `${this.syncDir(wid)}/manifest.json`;
	}

	private blobKey(wid: string, blobId: string): string {
		assertValidBlobId(blobId);
		return `${this.blobsDir(wid)}/${blobId}.enc`;
	}

	private async ensureSyncDirs(wid: string): Promise<void> {
		await this.fs.ensureDirectory(this.blobsDir(wid));
	}

	async getManifest(wid: string): Promise<SyncManifest> {
		assertValidWorkspaceId(wid);
		const raw = await this.fs.readTextIfExists(this.manifestKey(wid));
		if (raw === null) {
			return {};
		}
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return {};
		}
		return parsed as SyncManifest;
	}

	private async saveManifest(wid: string, manifest: SyncManifest): Promise<void> {
		await this.ensureSyncDirs(wid);
		await this.fs.writeText(this.manifestKey(wid), JSON.stringify(manifest, null, 2));
	}

	async pullBlobs(wid: string, blobIds: string[]): Promise<Record<string, SyncPullBlob>> {
		const manifest = await this.getManifest(wid);
		const blobs: Record<string, SyncPullBlob> = {};

		for (const blobId of blobIds) {
			assertValidBlobId(blobId);
			const meta = manifest[blobId];
			if (!meta) {
				continue;
			}
			if (meta.deleted) {
				blobs[blobId] = { ciphertext: null, meta };
				continue;
			}
			const ciphertext = await this.fs.readTextIfExists(this.blobKey(wid, blobId));
			if (ciphertext !== null) {
				blobs[blobId] = { ciphertext, meta };
			}
		}

		return blobs;
	}

	async pushChanges(wid: string, changes: SyncPushChange[]): Promise<SyncPushResponse> {
		await this.ensureSyncDirs(wid);
		const manifest = await this.getManifest(wid);
		const applied: Record<string, SyncManifestEntry> = {};
		const conflicts: SyncPushConflict[] = [];

		for (const change of changes) {
			assertValidBlobId(change.blobId);
			const existing = manifest[change.blobId];
			const currentHash = existing?.hash ?? null;

			if (change.expectedHash !== undefined && change.expectedHash !== currentHash) {
				if (existing) {
					conflicts.push({ blobId: change.blobId, serverMeta: existing });
					continue;
				}
			}

			const now = Date.now();
			const entry: SyncManifestEntry = change.deleted
				? {
						hash: '',
						updatedAt: now,
						deviceId: change.deviceId,
						deleted: true,
					}
				: {
						hash: await sha256Hex(change.ciphertext ?? ''),
						updatedAt: now,
						deviceId: change.deviceId,
					};

			if (change.deleted) {
				await this.fs.removePath(this.blobKey(wid, change.blobId));
			} else {
				if (change.ciphertext === null) {
					throw new PipelineError(
						`Ciphertext is required for non-deleted blob "${change.blobId}".`,
						'invalid',
					);
				}
				await this.fs.writeText(this.blobKey(wid, change.blobId), change.ciphertext);
			}

			manifest[change.blobId] = entry;
			applied[change.blobId] = entry;
		}

		if (Object.keys(applied).length > 0) {
			await this.saveManifest(wid, manifest);
		}

		return { applied, conflicts };
	}
}
