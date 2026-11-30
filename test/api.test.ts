import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/api/app.js';
import { createPipelineService } from '../src/core/service/pipeline-service.js';
import {
	getApp,
	addCategory,
	createTempWorkspace,
	removeWorkspace,
	serviceDeps,
	workspaceRoot,
} from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';

const TOKEN = 'test-token-0123456789';

let ws: WorkspaceFileApi;
let app: App;
let server: Server;
let base: string;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	await addCategory(ws, 'garden', 'Garden');
	const service = createPipelineService(
		serviceDeps(ws, async () => ({
			provider: 'ollama',
			baseUrl: '',
			apiKey: '',
			model: 'test-model',
			maxIterations: 1,
			timeoutMs: 1000,
			tools: {},
		})),
	);
	server = createApiApp(service, { token: TOKEN }).listen(0, '127.0.0.1');
	await new Promise<void>((resolve) => server.once('listening', () => resolve()));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
	await new Promise<void>((resolve) => server.close(() => resolve()));
	await removeWorkspace(ws);
});

function send(
	method: string,
	path: string,
	body?: unknown,
	authorization: string | null = `Bearer ${TOKEN}`,
): Promise<Response> {
	const headers: Record<string, string> = {};
	if (body !== undefined) headers['content-type'] = 'application/json';
	if (authorization !== null) headers.authorization = authorization;
	return fetch(base + path, {
		method,
		headers,
		body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
	});
}

describe('HTTP API', () => {
	it('rejects requests without the right bearer token and changes nothing', async () => {
		const missing = await send('POST', '/api/categories', { name: 'tidy', title: 'Tidy' }, null);
		expect(missing.status).toBe(401);
		expect(missing.headers.get('www-authenticate')).toBe('Bearer');

		const wrong = await send(
			'POST',
			'/api/categories',
			{ name: 'tidy', title: 'Tidy' },
			'Bearer nope',
		);
		expect(wrong.status).toBe(401);

		const wrongScheme = await send('GET', '/api/workspaces', undefined, `Basic ${TOKEN}`);
		expect(wrongScheme.status).toBe(401);

		const badJsonWithoutToken = await send('POST', '/api/categories', '{not json', null);
		expect(badJsonWithoutToken.status).toBe(401);

		expect(existsSync(join(workspaceRoot(ws), 'categories', 'tidy'))).toBe(false);
	});

	it('creates a category and lists its instances', async () => {
		const created = await send('POST', '/api/categories', { name: 'tidy', title: 'Tidy' });
		expect(created.status).toBe(201);

		const list = await send('GET', '/api/instances?category=tidy&stage=pending');
		expect(list.status).toBe(200);
		expect(await list.json()).toEqual([]);
	});

	it('rejects a file request without a category', async () => {
		const res = await send('GET', '/api/instances/1/file');
		expect(res.status).toBe(400);
	});

	it('stores a category template on create and reads and replaces it', async () => {
		const created = await send('POST', '/api/categories', {
			name: 'chores',
			title: 'Chores',
			template: '- [ ] vacuum',
		});
		expect(created.status).toBe(201);

		const read = await send('GET', '/api/categories/chores/template');
		expect(read.status).toBe(200);
		expect(await read.json()).toEqual({ template: '- [ ] vacuum' });

		const updated = await send('PUT', '/api/categories/chores/template', { template: '## Notes' });
		expect(updated.status).toBe(204);
		expect(await (await send('GET', '/api/categories/chores/template')).json()).toEqual({
			template: '## Notes',
		});
	});

	it('returns 400 for invalid bodies, invalid JSON, and invalid query values', async () => {
		const missingTitle = await send('POST', '/api/categories', { name: 'garden' });
		expect(missingTitle.status).toBe(400);
		expect((await missingTitle.json()).error).toMatch(/^Invalid request: title/);

		const badJson = await send('POST', '/api/categories', '{not json');
		expect(badJson.status).toBe(400);

		const badStage = await send('GET', '/api/instances?stage=bogus');
		expect(badStage.status).toBe(400);
	});

	it('maps error kinds to status codes: conflict 409, not found 404, other failures 422', async () => {
		const duplicate = await send('POST', '/api/categories', { name: 'garden', title: 'Garden' });
		expect(duplicate.status).toBe(409);
		expect((await duplicate.json()).error).toMatch(/already exists/);

		const unknown = await send('POST', '/api/instances/999999/transition', {
			target: 'active',
		});
		expect(unknown.status).toBe(404);

		const missingAgent = await send('POST', '/api/instances', { category: 'missing' });
		expect(missingAgent.status).toBe(404);
	});

	it('rejects an invalid transition target and an empty settings body with 400', async () => {
		const badTarget = await send('POST', '/api/instances/x/transition', { target: 'bogus' });
		expect(badTarget.status).toBe(400);

		const badProvider = await send('PUT', '/api/settings/provider', {});
		expect(badProvider.status).toBe(400);
	});
});
