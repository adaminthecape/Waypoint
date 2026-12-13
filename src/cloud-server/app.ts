import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express';
import { z } from 'zod';
import { App } from '../core/domain/AppService.js';
import { AppDataManager } from '../core/files/AppDataManager.js';
import { buildCategoryOverview, buildWorkspaceDashboard } from '../core/service/dashboard-queries.js';
import { PipelineError, formatZodIssues, type ErrorKind } from '../core/utils/errors.js';
import type { FileSystemPath } from '../types.js';
import { signJwt, verifyJwt, verifyServerKey } from './jwt.js';
import { CloudSyncStore } from './sync-store.js';
import { assertValidWorkspaceId, type CloudWorkspaceStore } from './workspace-store.js';

export interface CloudAppOptions {
	store: CloudWorkspaceStore;
	syncStore?: CloudSyncStore;
	serverKey: string;
	jwtSecret: string;
	jwtTtlSeconds?: number;
	verbose?: boolean;
	onDalChanged?: (workspace: string, key: FileSystemPath, method: string) => void;
}

const loginBodySchema = z.object({
	apiKey: z.string().min(1),
	deviceName: z.string().min(1).max(64).optional(),
});

const fileSystemPathSchema = z.object({
	scope: z.enum(['app-settings', 'workspace', 'category', 'instance']),
	type: z.enum(['directory', 'log', 'json', 'markdown', 'agent']),
	workspace: z.string().optional(),
	category: z.string().optional(),
	instance: z.string().optional(),
	stage: z.string().optional(),
	name: z.string().optional(),
});

const keyOnlyBodySchema = z.object({
	key: fileSystemPathSchema,
});

const writeJsonBodySchema = z.object({
	key: fileSystemPathSchema,
	value: z.unknown(),
});

const writeTextBodySchema = z.object({
	key: fileSystemPathSchema,
	content: z.string(),
});

const syncPullBodySchema = z.object({
	blobIds: z.array(z.string().min(1)).max(1000),
});

const syncPushChangeSchema = z.object({
	blobId: z.string().min(1),
	ciphertext: z.string().nullable(),
	expectedHash: z.string().nullable().optional(),
	deleted: z.boolean().optional(),
	deviceId: z.string().min(1).max(128),
});

const syncPushBodySchema = z.object({
	changes: z.array(syncPushChangeSchema).max(500),
});

function parseBody<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
	const result = schema.safeParse(input);
	if (!result.success) {
		throw new PipelineError(`Invalid request: ${formatZodIssues(result.error)}`, 'invalid');
	}
	return result.data;
}

const HTTP_STATUS: Record<ErrorKind, number> = {
	invalid: 400,
	not_found: 404,
	conflict: 409,
	failed: 422,
};

const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
	if (err instanceof PipelineError) {
		res.status(HTTP_STATUS[err.kind]).json({ error: err.message });
		return;
	}
	if (
		typeof err === 'object' &&
		err !== null &&
		'type' in err &&
		err.type === 'entity.parse.failed'
	) {
		res.status(400).json({ error: 'Request body is not valid JSON.' });
		return;
	}
	console.error(err);
	res.status(500).json({ error: 'Internal server error.' });
};

function requireJwt(jwtSecret: string): RequestHandler {
	return (req, res, next) => {
		const header = req.get('authorization') ?? '';
		const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
		if (!token) {
			res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
			return;
		}
		const payload = verifyJwt(token, jwtSecret);
		if (!payload) {
			res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Invalid or expired token' });
			return;
		}
		next();
	};
}

/**
 * Builds the standalone Express app for the cloud workspace server.
 * Completely independent of `src/api/` so it can be extracted into its own app later.
 */
export function createCloudApp(options: CloudAppOptions): Express {
	const {
		store,
		syncStore = new CloudSyncStore(store.fs),
		serverKey,
		jwtSecret,
		jwtTtlSeconds = 60 * 60 * 24 * 7,
		verbose = false,
		onDalChanged,
	} = options;
	const app = express();

	// Allow cross-origin requests from Tauri WebView (localhost:3161 / tauri.localhost)
	app.use((req, res, next) => {
		const origin = req.get('origin');
		if (origin) {
			res.set('Access-Control-Allow-Origin', origin);
			res.set('Vary', 'Origin');
		} else {
			res.set('Access-Control-Allow-Origin', '*');
		}
		res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
		res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
		if (req.method === 'OPTIONS') {
			res.status(204).end();
			return;
		}
		next();
	});

	if (verbose) {
		app.use((req, res, next) => {
			const start = Date.now();
			res.on('finish', () => {
				const origin = req.get('origin') ?? '-';
				console.log(
					`[cloud-server] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start}ms, origin=${origin})`,
				);
			});
			next();
		});
	}

	app.use(express.json({ limit: '10mb' }));

	// Unauthenticated health check for quick reachability probes
	app.get('/health', (_req, res) => {
		res.json({ ok: true });
	});

	// Exchange shared server key for a signed JWT
	app.post('/auth/login', (req, res) => {
		const { apiKey, deviceName } = parseBody(loginBodySchema, req.body);
		if (!verifyServerKey(apiKey, serverKey)) {
			res.status(401).json({ error: 'Invalid server key.' });
			return;
		}
		const subject = deviceName ? `device:${deviceName}` : 'lan-client';
		const token = signJwt(subject, jwtSecret, jwtTtlSeconds);
		res.json({ token, expiresIn: jwtTtlSeconds });
	});

	const auth = requireJwt(jwtSecret);

	app.get('/workspaces', auth, async (_req, res) => {
		const workspaces = await store.listWorkspaces();
		res.json({ workspaces });
	});

	app.post('/workspaces/:wid/provision', auth, async (req, res) => {
		const wid = String(req.params.wid);
		const result = await store.provisionWorkspace(wid);
		res.status(result.created ? 201 : 200).json(result);
	});

	app.get('/workspaces/:wid/dashboard', auth, async (req, res) => {
		const wid = String(req.params.wid);
		assertValidWorkspaceId(wid);
		const dal = await store.getDal(wid);
		const data = await buildWorkspaceDashboard(new App(new AppDataManager(dal)), wid);
		res.json(data);
	});

	app.get('/workspaces/:wid/categories/:cid/overview', auth, async (req, res) => {
		const wid = String(req.params.wid);
		const cid = String(req.params.cid);
		assertValidWorkspaceId(wid);
		const dal = await store.getDal(wid);
		const data = await buildCategoryOverview(new App(new AppDataManager(dal)), wid, cid);
		res.json(data);
	});

	app.get('/workspaces/:wid/sync/manifest', auth, async (req, res) => {
		const wid = String(req.params.wid);
		assertValidWorkspaceId(wid);
		if (!(await store.workspaceExists(wid))) {
			throw new PipelineError(`Cloud workspace not found: ${wid}`, 'not_found');
		}
		const manifest = await syncStore.getManifest(wid);
		res.json({ manifest });
	});

	app.post('/workspaces/:wid/sync/pull', auth, async (req, res) => {
		const wid = String(req.params.wid);
		assertValidWorkspaceId(wid);
		if (!(await store.workspaceExists(wid))) {
			throw new PipelineError(`Cloud workspace not found: ${wid}`, 'not_found');
		}
		const { blobIds } = parseBody(syncPullBodySchema, req.body);
		const blobs = await syncStore.pullBlobs(wid, blobIds);
		res.json({ blobs });
	});

	app.post('/workspaces/:wid/sync/push', auth, async (req, res) => {
		const wid = String(req.params.wid);
		assertValidWorkspaceId(wid);
		if (!(await store.workspaceExists(wid))) {
			throw new PipelineError(`Cloud workspace not found: ${wid}`, 'not_found');
		}
		const { changes } = parseBody(syncPushBodySchema, req.body);
		const result = await syncStore.pushChanges(wid, changes);
		if (Object.keys(result.applied).length > 0) {
			onDalChanged?.(wid, { scope: 'workspace', type: 'json', workspace: wid, name: '_sync' }, 'sync:push');
		}
		res.json(result);
	});

	app.post('/workspaces/:wid/dal/:method', auth, async (req, res) => {
		const wid = String(req.params.wid);
		const method = String(req.params.method);
		assertValidWorkspaceId(wid);
		const dal = await store.getDal(wid);

		const notify = (key: FileSystemPath) => {
			onDalChanged?.(wid, key, method);
		};

		switch (method) {
			case 'readJson': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				const data = await dal.readJson(scoped);
				res.json({ data });
				return;
			}
			case 'writeJson': {
				const { key, value } = parseBody(writeJsonBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.writeJson(scoped, value);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'updateJson': {
				const { key, value } = parseBody(writeJsonBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.updateJson(scoped, value);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'deleteJson': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.deleteJson(scoped);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'readText': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				const data = await dal.readText(scoped);
				res.json({ data });
				return;
			}
			case 'writeText': {
				const { key, content } = parseBody(writeTextBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.writeText(scoped, content);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'updateText': {
				const { key, content } = parseBody(writeTextBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.updateText(scoped, content);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'appendText': {
				const { key, content } = parseBody(writeTextBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.appendText(scoped, content);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'deleteText': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.deleteText(scoped);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'createDirectory':
			case 'openDirectory': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.createDirectory(scoped);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'deleteDirectory': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				await dal.deleteDirectory(scoped);
				notify(scoped);
				res.json({ ok: true });
				return;
			}
			case 'checkDirectory': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				const exists = await dal.checkDirectory(scoped);
				res.json({ data: exists });
				return;
			}
			case 'listDirectory': {
				const { key } = parseBody(keyOnlyBodySchema, req.body);
				const scoped = store.normalizeScopedKey(wid, key);
				const entries = await dal.listDirectory(scoped);
				res.json({ data: entries });
				return;
			}
			default:
				throw new PipelineError(`Unsupported DAL method: ${method}`, 'invalid');
		}
	});

	app.use(handleError);
	return app;
}
