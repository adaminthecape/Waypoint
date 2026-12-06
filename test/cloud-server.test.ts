import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { signJwt, verifyJwt, verifyServerKey } from '../src/cloud-server/jwt.js';
import { createCloudServer, type CloudServerInstance } from '../src/cloud-server/server.js';
import type { FileSystemPath } from '../src/types.js';

const SERVER_KEY = 'lan-shared-secret-key-123456';
const JWT_SECRET = 'jwt-signing-secret-abcdef123456';

let cloudRoot: string;
let serverInstance: CloudServerInstance;
let baseUrl: string;
let wsUrl: string;

beforeEach(async () => {
	cloudRoot = await mkdtemp(join(tmpdir(), 'cloud-server-test-'));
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
	wsUrl = `ws://127.0.0.1:${port}/ws`;
});

afterEach(async () => {
	await serverInstance.close();
	await rm(cloudRoot, { recursive: true, force: true });
});

async function login(apiKey = SERVER_KEY): Promise<string> {
	const res = await fetch(`${baseUrl}/auth/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ apiKey, deviceName: 'test-device' }),
	});
	expect(res.status).toBe(200);
	const body = (await res.json()) as { token: string };
	return body.token;
}

async function dalCall(
	token: string,
	wid: string,
	method: string,
	body: Record<string, unknown>,
): Promise<Response> {
	return fetch(`${baseUrl}/workspaces/${wid}/dal/${method}`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${token}`,
		},
		body: JSON.stringify(body),
	});
}

describe('cloud-server JWT utilities', () => {
	it('signs and verifies valid tokens and rejects expired or tampered ones', () => {
		const token = signJwt('device:laptop', JWT_SECRET, 60, 1000);
		expect(verifyJwt(token, JWT_SECRET, 1030)?.sub).toBe('device:laptop');
		expect(verifyJwt(token, JWT_SECRET, 1060)).toBeNull();
		expect(verifyJwt(token, 'wrong-secret', 1030)).toBeNull();
		expect(verifyJwt(`${token}tamper`, JWT_SECRET, 1030)).toBeNull();
	});

	it('verifies server keys in constant time', () => {
		expect(verifyServerKey(SERVER_KEY, SERVER_KEY)).toBe(true);
		expect(verifyServerKey('wrong-key', SERVER_KEY)).toBe(false);
		expect(verifyServerKey('', SERVER_KEY)).toBe(false);
	});
});

describe('cloud-server HTTP auth and provisioning', () => {
	it('rejects invalid server keys on login and unauthenticated workspace requests', async () => {
		const badLogin = await fetch(`${baseUrl}/auth/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ apiKey: 'wrong-key' }),
		});
		expect(badLogin.status).toBe(401);

		const unauth = await fetch(`${baseUrl}/workspaces`);
		expect(unauth.status).toBe(401);
	});

	it('provisions a workspace idempotently and lists it', async () => {
		const token = await login();

		const first = await fetch(`${baseUrl}/workspaces/work/provision`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(first.status).toBe(201);
		expect(await first.json()).toEqual({ workspace: 'work', created: true });

		const second = await fetch(`${baseUrl}/workspaces/work/provision`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(second.status).toBe(200);
		expect(await second.json()).toEqual({ workspace: 'work', created: false });

		const listRes = await fetch(`${baseUrl}/workspaces`, {
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(listRes.status).toBe(200);
		expect(await listRes.json()).toEqual({ workspaces: ['work'] });
	});
});

describe('cloud-server DAL parity and isolation', () => {
	it('supports JSON, text, and directory operations on a provisioned workspace', async () => {
		const token = await login();
		await fetch(`${baseUrl}/workspaces/work/provision`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
		});

		const catDir: FileSystemPath = {
			scope: 'category',
			type: 'directory',
			workspace: 'work',
			category: 'tasks',
			name: 'tasks',
		};
		expect((await dalCall(token, 'work', 'createDirectory', { key: catDir })).status).toBe(200);
		expect(
			await (await dalCall(token, 'work', 'checkDirectory', { key: catDir })).json(),
		).toEqual({ data: true });

		const jsonKey: FileSystemPath = {
			scope: 'category',
			type: 'json',
			workspace: 'work',
			category: 'tasks',
			name: 'data',
		};
		await dalCall(token, 'work', 'writeJson', { key: jsonKey, value: { title: 'Tasks', a: 1 } });
		await dalCall(token, 'work', 'updateJson', { key: jsonKey, value: { b: 2 } });
		expect(
			await (await dalCall(token, 'work', 'readJson', { key: jsonKey })).json(),
		).toEqual({ data: { title: 'Tasks', a: 1, b: 2 } });

		const textKey: FileSystemPath = {
			scope: 'category',
			type: 'markdown',
			workspace: 'work',
			category: 'tasks',
			name: 'template',
		};
		await dalCall(token, 'work', 'writeText', { key: textKey, content: 'Hello' });
		await dalCall(token, 'work', 'appendText', { key: textKey, content: ' World' });
		expect(
			await (await dalCall(token, 'work', 'readText', { key: textKey })).json(),
		).toEqual({ data: 'Hello World' });

		const listRes = await (await dalCall(token, 'work', 'listDirectory', { key: catDir })).json();
		expect(listRes.data.map((e: { name: string }) => e.name).sort()).toEqual([
			'data.json',
			'template.md',
		]);

		await dalCall(token, 'work', 'deleteJson', { key: jsonKey });
		await dalCall(token, 'work', 'deleteText', { key: textKey });
		expect(
			await (await dalCall(token, 'work', 'readJson', { key: jsonKey })).json(),
		).toEqual({ data: null });
	});

	it('rejects app-settings scope and cross-workspace keys', async () => {
		const token = await login();
		await fetch(`${baseUrl}/workspaces/work/provision`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
		});

		const appSettingsRes = await dalCall(token, 'work', 'readJson', {
			key: { scope: 'app-settings', type: 'json', name: 'settings' },
		});
		expect(appSettingsRes.status).toBe(400);

		const crossWsRes = await dalCall(token, 'work', 'readJson', {
			key: { scope: 'workspace', type: 'json', workspace: 'other', name: 'config' },
		});
		expect(crossWsRes.status).toBe(400);
	});
});

describe('cloud-server WebSocket sync', () => {
	it('authenticates, handles ping, and broadcasts dal:changed on mutations', async () => {
		const token = await login();
		await fetch(`${baseUrl}/workspaces/work/provision`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
		});

		const ws = new WebSocket(wsUrl);
		const messages: Array<{ type: string; workspace?: string; method?: string }> = [];

		await new Promise<void>((resolve, reject) => {
			ws.once('error', reject);
			ws.once('open', () => {
				ws.send(JSON.stringify({ type: 'auth', token, workspace: 'work' }));
			});
			ws.on('message', (raw) => {
				const msg = JSON.parse(raw.toString('utf8'));
				messages.push(msg);
				if (msg.type === 'connected') {
					resolve();
				}
			});
		});

		ws.send(JSON.stringify({ type: 'ping' }));
		await new Promise<void>((resolve) => {
			const check = () => {
				if (messages.some((m) => m.type === 'pong')) resolve();
				else setTimeout(check, 10);
			};
			check();
		});

		const key: FileSystemPath = {
			scope: 'workspace',
			type: 'json',
			workspace: 'work',
			name: 'config',
		};
		await dalCall(token, 'work', 'writeJson', { key, value: { ok: true } });

		await new Promise<void>((resolve) => {
			const check = () => {
				if (messages.some((m) => m.type === 'dal:changed')) resolve();
				else setTimeout(check, 10);
			};
			check();
		});

		const changeEvent = messages.find((m) => m.type === 'dal:changed');
		expect(changeEvent).toMatchObject({
			type: 'dal:changed',
			workspace: 'work',
			method: 'writeJson',
		});

		ws.close();
	});

	it('rejects WebSocket auth with invalid token', async () => {
		const ws = new WebSocket(wsUrl);
		const closeCode = await new Promise<number>((resolve) => {
			ws.once('open', () => {
				ws.send(JSON.stringify({ type: 'auth', token: 'bad-token', workspace: 'work' }));
			});
			ws.once('close', (code) => resolve(code));
		});
		expect(closeCode).toBe(4001);
	});
});
