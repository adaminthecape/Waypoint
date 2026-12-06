import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { FileSystemPath } from '../types.js';
import { verifyJwt } from './jwt.js';
import type { CloudWorkspaceStore } from './workspace-store.js';

export interface CloudWsOptions {
	server: HttpServer;
	store: CloudWorkspaceStore;
	jwtSecret: string;
	authTimeoutMs?: number;
	heartbeatIntervalMs?: number;
}

interface ClientState {
	workspace: string | null;
	isAlive: boolean;
	authTimer: NodeJS.Timeout | null;
}

export interface CloudWsController {
	broadcastChange: (workspace: string, key: FileSystemPath, method: string) => void;
	close: () => Promise<void>;
}

/**
 * Attaches the `/ws` WebSocket sync server to an existing HTTP server.
 * Clients authenticate via an initial `{ type: 'auth', token, workspace }` frame
 * and receive `{ type: 'dal:changed', workspace, key, method, timestamp }` broadcasts.
 */
export function attachCloudWebSocket(options: CloudWsOptions): CloudWsController {
	const {
		server,
		store,
		jwtSecret,
		authTimeoutMs = 5000,
		heartbeatIntervalMs = 30000,
	} = options;

	const wss = new WebSocketServer({ server, path: '/ws' });
	const clients = new Map<WebSocket, ClientState>();

	const sendJson = (ws: WebSocket, payload: unknown) => {
		if (ws.readyState === WebSocket.OPEN) {
			ws.send(JSON.stringify(payload));
		}
	};

	const clearAuthTimer = (state: ClientState) => {
		if (state.authTimer) {
			clearTimeout(state.authTimer);
			state.authTimer = null;
		}
	};

	wss.on('connection', (ws) => {
		const state: ClientState = {
			workspace: null,
			isAlive: true,
			authTimer: setTimeout(() => {
				if (!state.workspace) {
					sendJson(ws, { type: 'error', error: 'Authentication timeout.' });
					ws.close(4001, 'Authentication timeout');
				}
			}, authTimeoutMs),
		};
		clients.set(ws, state);

		ws.on('pong', () => {
			state.isAlive = true;
		});

		ws.on('message', async (raw) => {
			let msg: { type?: unknown; token?: unknown; workspace?: unknown };
			try {
				msg = JSON.parse(raw.toString('utf8'));
			} catch {
				sendJson(ws, { type: 'error', error: 'Invalid JSON message.' });
				return;
			}

			if (msg.type === 'ping') {
				state.isAlive = true;
				sendJson(ws, { type: 'pong', timestamp: Date.now() });
				return;
			}

			if (msg.type !== 'auth') {
				if (!state.workspace) {
					sendJson(ws, { type: 'error', error: 'Authenticate first.' });
					ws.close(4001, 'Unauthorized');
				}
				return;
			}

			const token = typeof msg.token === 'string' ? msg.token : '';
			const workspace = typeof msg.workspace === 'string' ? msg.workspace : '';

			if (!verifyJwt(token, jwtSecret)) {
				clearAuthTimer(state);
				sendJson(ws, { type: 'error', error: 'Invalid or expired token.' });
				ws.close(4001, 'Unauthorized');
				return;
			}

			try {
				const exists = await store.workspaceExists(workspace);
				if (!exists) {
					clearAuthTimer(state);
					sendJson(ws, { type: 'error', error: `Workspace not found: ${workspace}` });
					ws.close(4004, 'Workspace not found');
					return;
				}
			} catch (err) {
				clearAuthTimer(state);
				sendJson(ws, {
					type: 'error',
					error: err instanceof Error ? err.message : 'Invalid workspace.',
				});
				ws.close(4000, 'Invalid workspace');
				return;
			}

			clearAuthTimer(state);
			state.workspace = workspace;
			state.isAlive = true;
			sendJson(ws, { type: 'connected', workspace });
		});

		ws.on('close', () => {
			clearAuthTimer(state);
			clients.delete(ws);
		});
	});

	const heartbeat = setInterval(() => {
		for (const [ws, state] of clients.entries()) {
			if (!state.isAlive) {
				clearAuthTimer(state);
				clients.delete(ws);
				ws.terminate();
				continue;
			}
			state.isAlive = false;
			ws.ping();
		}
	}, heartbeatIntervalMs);

	return {
		broadcastChange(workspace, key, method) {
			const message = JSON.stringify({
				type: 'dal:changed',
				workspace,
				key,
				method,
				timestamp: Date.now(),
			});
			for (const [ws, state] of clients.entries()) {
				if (state.workspace === workspace && ws.readyState === WebSocket.OPEN) {
					ws.send(message);
				}
			}
		},
		close() {
			clearInterval(heartbeat);
			for (const [ws, state] of clients.entries()) {
				clearAuthTimer(state);
				ws.terminate();
			}
			clients.clear();
			return new Promise<void>((resolve) => {
				wss.close(() => resolve());
			});
		},
	};
}
