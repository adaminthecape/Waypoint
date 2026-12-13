import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCloudServer, type CloudServerInstance } from '../src/cloud-server/server.js';
import { DataAccessApi } from '../src/core/files/DataAccessApi.js';
import {
	decryptSyncPayload,
	deriveBlobId,
	encryptSyncPayload,
	generateSyncKeyBase64,
	importSyncKey,
} from '../src/core/sync/crypto.js';
import { SyncClient } from '../src/core/sync/SyncClient.js';
import { SyncEngine } from '../src/core/sync/SyncEngine.js';
import { SyncJournal, SyncTrackingDal } from '../src/core/sync/SyncTrackingDal.js';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';
import type { FileSystemPath } from '../src/types.js';

const SERVER_KEY = 'sync-test-server-key-123456';
const JWT_SECRET = 'sync-test-jwt-secret-abcdef123456';

let cloudRoot: string;
let deviceARoot: string;
let deviceBRoot: string;
let serverInstance: CloudServerInstance;
let baseUrl: string;

beforeEach(async () => {
	cloudRoot = await mkdtemp(join(tmpdir(), 'cloud-sync-server-'));
	deviceARoot = await mkdtemp(join(tmpdir(), 'cloud-sync-devA-'));
	deviceBRoot = await mkdtemp(join(tmpdir(), 'cloud-sync-devB-'));

	serverInstance = await createCloudServer({
		host: '127.0.0.1',
		port: 0,
		cloudRoot,
		serverKey: SERVER_KEY,
		jwtSecret: JWT_SECRET,
		jwtTtlSeconds: 3600,
	});
	serverInstance.httpServer.listen(0, '127.0.0.1');
	await new Promise<void>((resolve) =>
		serverInstance.httpServer.once('listening', () => resolve()),
	);
	const port = (serverInstance.httpServer.address() as AddressInfo).port;
	baseUrl = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
	await serverInstance.close();
	await rm(cloudRoot, { recursive: true, force: true });
	await rm(deviceARoot, { recursive: true, force: true });
	await rm(deviceBRoot, { recursive: true, force: true });
});

async function loginAndProvision(wid: string): Promise<string> {
	const loginRes = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ apiKey: SERVER_KEY, deviceName: 'test-device' }),
	});
	expect(loginRes.status).toBe(200);
	const { token } = (await loginRes.json()) as { token: string };

	const provRes = await fetch(`${baseUrl}/workspaces/${wid}/provision`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${token}` },
	});
	expect([200, 201]).toContain(provRes.status);
	return token;
}

function makeLocalDal(root: string, workspaceId: string): DataAccessApi {
	const fs = new NodeFileSystem(root);
	const folderInspector = new NodeFolderInspector(root);
	return new DataAccessApi({
		appRoot: root,
		fs,
		folderInspector,
		getAppSettings: async () => ({
			workspaces: {
				[workspaceId]: { name: workspaceId, path: '.' },
			},
			integrations: {},
		}),
	});
}

describe('zero-knowledge sync crypto', () => {
	it('encrypts/decrypts round-trip and derives workspace-independent blob IDs', async () => {
		const keyB64 = generateSyncKeyBase64();
		const bundle = await importSyncKey(keyB64);
		const otherBundle = await importSyncKey(generateSyncKeyBase64());

		const ciphertext = await encryptSyncPayload(bundle, '{"secret":"hello"}');
		expect(ciphertext).not.toContain('secret');
		expect(await decryptSyncPayload(bundle, ciphertext)).toBe('{"secret":"hello"}');
		await expect(decryptSyncPayload(otherBundle, ciphertext)).rejects.toThrow();

		const idA = await deriveBlobId(bundle, {
			scope: 'category',
			type: 'json',
			workspace: 'ws-laptop',
			category: 'work',
			name: 'metadata',
		});
		const idB = await deriveBlobId(bundle, {
			scope: 'category',
			type: 'json',
			workspace: 'ws-phone',
			category: 'work',
			name: 'metadata',
		});
		expect(idA).toBe(idB);
		expect(idA).toMatch(/^[a-f0-9]{64}$/);
	});
});

describe('zero-knowledge cloud-server sync', () => {
	it('syncs encrypted JSON and Markdown across two local-first devices without exposing plaintext', async () => {
		const token = await loginAndProvision('remote-ws');
		const keyBundle = await importSyncKey(generateSyncKeyBase64());

		const dalA = makeLocalDal(deviceARoot, 'local-a');
		const journalA = new SyncJournal(dalA, 'local-a');
		const trackingA = new SyncTrackingDal(dalA, journalA, keyBundle);
		const engineA = new SyncEngine({
			localDal: dalA,
			workspaceId: 'local-a',
			deviceId: 'laptop',
			keyBundle,
			journal: journalA,
			client: new SyncClient({
				cloudUrl: baseUrl,
				remoteWorkspaceId: 'remote-ws',
				getToken: async () => token,
			}),
		});

		const dalB = makeLocalDal(deviceBRoot, 'local-b');
		const journalB = new SyncJournal(dalB, 'local-b');
		const engineB = new SyncEngine({
			localDal: dalB,
			workspaceId: 'local-b',
			deviceId: 'phone',
			keyBundle,
			journal: journalB,
			client: new SyncClient({
				cloudUrl: baseUrl,
				remoteWorkspaceId: 'remote-ws',
				getToken: async () => token,
			}),
		});

		// Device A writes offline via SyncTrackingDal
		const catDirA: FileSystemPath = {
			scope: 'category',
			type: 'directory',
			workspace: 'local-a',
			category: 'errands',
			name: 'errands',
		};
		await trackingA.createDirectory(catDirA);

		const metaKeyA: FileSystemPath = {
			scope: 'category',
			type: 'json',
			workspace: 'local-a',
			category: 'errands',
			name: 'metadata',
		};
		await trackingA.writeJson(metaKeyA, { title: 'Errands', secretNote: 'buy milk' });

		const stageDirA: FileSystemPath = {
			scope: 'instance',
			type: 'directory',
			workspace: 'local-a',
			category: 'errands',
			stage: 'pending',
			name: 'pending',
		};
		await trackingA.createDirectory(stageDirA);

		const taskKeyA: FileSystemPath = {
			scope: 'instance',
			type: 'markdown',
			workspace: 'local-a',
			category: 'errands',
			stage: 'pending',
			instance: 'task-1',
		};
		await trackingA.writeText(taskKeyA, '# Buy milk\nSuper secret grocery list');

		// Sync Device A -> cloud-server
		const pushResult = await engineA.sync();
		expect(pushResult.pushed).toBe(2);
		expect(pushResult.conflicts).toHaveLength(0);

		// Verify cloud-server only stores opaque encrypted blobs
		const blobsDir = join(cloudRoot, 'remote-ws', '_sync', 'blobs');
		const blobFiles = await readdir(blobsDir);
		expect(blobFiles).toHaveLength(2);
		for (const file of blobFiles) {
			const raw = await readFile(join(blobsDir, file), 'utf8');
			expect(raw).not.toContain('Errands');
			expect(raw).not.toContain('buy milk');
			expect(raw).not.toContain('Super secret grocery list');
		}

		// Device B (empty) syncs from cloud-server
		const pullResult = await engineB.sync();
		expect(pullResult.pulled).toBe(2);
		expect(pullResult.conflicts).toHaveLength(0);

		const metaB = await dalB.readJson({ ...metaKeyA, workspace: 'local-b' });
		expect(metaB).toEqual({ title: 'Errands', secretNote: 'buy milk' });

		const taskB = await dalB.readText({ ...taskKeyA, workspace: 'local-b' });
		expect(taskB).toBe('# Buy milk\nSuper secret grocery list');

		// Device A deletes task-1 and syncs; Device B pulls deletion
		await trackingA.deleteText(taskKeyA);
		const delPush = await engineA.sync();
		expect(delPush.pushed).toBe(1);

		const delPull = await engineB.sync();
		expect(delPull.deletedLocally).toBe(1);
		expect(await dalB.readText({ ...taskKeyA, workspace: 'local-b' })).toBeNull();
	});

	it('preserves a conflict copy when two devices edit the same document offline', async () => {
		const token = await loginAndProvision('conflict-ws');
		const keyBundle = await importSyncKey(generateSyncKeyBase64());

		const dalA = makeLocalDal(deviceARoot, 'ws-a');
		const journalA = new SyncJournal(dalA, 'ws-a');
		const trackingA = new SyncTrackingDal(dalA, journalA, keyBundle);
		const engineA = new SyncEngine({
			localDal: dalA,
			workspaceId: 'ws-a',
			deviceId: 'desktop',
			keyBundle,
			journal: journalA,
			client: new SyncClient({
				cloudUrl: baseUrl,
				remoteWorkspaceId: 'conflict-ws',
				getToken: async () => token,
			}),
		});

		const dalB = makeLocalDal(deviceBRoot, 'ws-b');
		const journalB = new SyncJournal(dalB, 'ws-b');
		const trackingB = new SyncTrackingDal(dalB, journalB, keyBundle);
		const engineB = new SyncEngine({
			localDal: dalB,
			workspaceId: 'ws-b',
			deviceId: 'mobile',
			keyBundle,
			journal: journalB,
			client: new SyncClient({
				cloudUrl: baseUrl,
				remoteWorkspaceId: 'conflict-ws',
				getToken: async () => token,
			}),
		});

		const sparksA: FileSystemPath = {
			scope: 'workspace',
			type: 'json',
			workspace: 'ws-a',
			name: 'sparks',
		};
		const sparksB: FileSystemPath = { ...sparksA, workspace: 'ws-b' };

		// Both devices edit sparks offline
		await trackingA.writeJson(sparksA, { from: 'desktop' });
		await trackingB.writeJson(sparksB, { from: 'mobile' });

		// Desktop pushes first
		await engineA.sync();

		// Mobile syncs second -> keeps local edit and saves desktop's version as conflict copy
		const resB = await engineB.sync();
		expect(resB.conflicts).toHaveLength(1);
		expect(resB.conflicts[0].reason).toBe('concurrent_edit');
		expect(resB.conflicts[0].conflictCopyPath).toBeDefined();

		expect(await dalB.readJson(sparksB)).toEqual({ from: 'mobile' });
		expect(await dalB.readJson(resB.conflicts[0].conflictCopyPath!)).toEqual({ from: 'desktop' });
	});
});
