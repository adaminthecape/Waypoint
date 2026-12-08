import type { FileSystemPath } from '../../types.js';
import type { CloudWorkspaceConfig } from '../config/app-config.js';
import { RemoteDataAccessApi } from '../files/RemoteDataAccessApi.js';
import type { CredentialStore } from '../ports.js';
import { PipelineError } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';

export type CloudSyncStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface CloudConnectionState {
	status: CloudSyncStatus;
	lastSync: number | null;
	errorMessage?: string;
}

export interface CloudDalChangeEvent {
	workspaceId: string;
	remoteWorkspaceId: string;
	key: FileSystemPath;
	method: string;
	timestamp: number;
}

export interface WebSocketLike {
	readonly readyState: number;
	send(data: string): void;
	close(code?: number, reason?: string): void;
	onopen: ((ev: unknown) => void) | null;
	onclose: ((ev: { code?: number; reason?: string }) => void) | null;
	onerror: ((ev: unknown) => void) | null;
	onmessage: ((ev: { data: unknown }) => void) | null;
}

export interface CloudService {
	getState(workspaceId: string): CloudConnectionState;
	onStatusChange(
		listener: (workspaceId: string, state: CloudConnectionState) => void,
	): () => void;
	onDalChanged(listener: (event: CloudDalChangeEvent) => void): () => void;
	connect(workspaceId: string, wsConfig: CloudWorkspaceConfig): Promise<void>;
	disconnect(workspaceId: string): void;
	loginAndProvision(
		cloudUrl: string,
		remoteWorkspaceId: string,
		serverKey: string,
	): Promise<string>;
	testConnection(cloudUrl: string, serverKey: string): Promise<void>;
}

export interface CloudConnectionManagerOptions {
	credentials: CredentialStore;
	fetchFn?: typeof fetch;
	webSocketFactory?: (url: string) => WebSocketLike;
	heartbeatIntervalMs?: number;
	reconnectDelayMs?: number;
}

function isVerboseLogging(): boolean {
	try {
		const storage = (globalThis as { localStorage?: { getItem?: (k: string) => string | null } })
			.localStorage;
		return storage?.getItem?.('cloud_debug') === '1';
	} catch {
		return false;
	}
}

function logDebug(message: string, detail?: unknown): void {
	if (isVerboseLogging()) {
		if (detail !== undefined) {
			console.debug(`[cloud-client] ${message}`, detail);
		} else {
			console.debug(`[cloud-client] ${message}`);
		}
	}
}

const WS_OPEN = 1;

function normalizeBaseUrl(url: string): string {
	return url.replace(/\/+$/, '');
}

function toWebSocketUrl(httpUrl: string): string {
	const clean = normalizeBaseUrl(httpUrl);
	if (clean.startsWith('https://')) {
		return `wss://${clean.slice('https://'.length)}/ws`;
	}
	if (clean.startsWith('http://')) {
		return `ws://${clean.slice('http://'.length)}/ws`;
	}
	return `${clean}/ws`;
}

/**
 * Manages real-time WebSocket connections, authentication/provisioning,
 * and `RemoteDataAccessApi` instances for configured cloud workspaces.
 */
export class CloudConnectionManager implements CloudService {
	private readonly credentials: CredentialStore;
	private readonly fetchFn: typeof fetch;
	private readonly webSocketFactory: (url: string) => WebSocketLike;
	private readonly heartbeatIntervalMs: number;
	private readonly reconnectDelayMs: number;

	private readonly states = new Map<string, CloudConnectionState>();
	private readonly sockets = new Map<string, WebSocketLike>();
	private readonly heartbeats = new Map<string, ReturnType<typeof setInterval>>();
	private readonly reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
	private readonly manualDisconnects = new Set<string>();
	private readonly configs = new Map<string, CloudWorkspaceConfig>();
	private readonly remoteDals = new Map<string, { key: string; dal: RemoteDataAccessApi }>();

	private readonly statusListeners = new Set<
		(workspaceId: string, state: CloudConnectionState) => void
	>();
	private readonly changeListeners = new Set<(event: CloudDalChangeEvent) => void>();

	constructor(options: CloudConnectionManagerOptions) {
		this.credentials = options.credentials;
		this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
		this.webSocketFactory =
			options.webSocketFactory ?? ((url) => new WebSocket(url) as unknown as WebSocketLike);
		this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 25000;
		this.reconnectDelayMs = options.reconnectDelayMs ?? 3000;
	}

	getState(workspaceId: string): CloudConnectionState {
		return (
			this.states.get(workspaceId) ?? {
				status: 'disconnected',
				lastSync: null,
			}
		);
	}

	isConnected(workspaceId: string): boolean {
		return this.getState(workspaceId).status === 'connected';
	}

	onStatusChange(
		listener: (workspaceId: string, state: CloudConnectionState) => void,
	): () => void {
		this.statusListeners.add(listener);
		return () => this.statusListeners.delete(listener);
	}

	onDalChanged(listener: (event: CloudDalChangeEvent) => void): () => void {
		this.changeListeners.add(listener);
		return () => this.changeListeners.delete(listener);
	}

	private setState(workspaceId: string, next: CloudConnectionState): void {
		this.states.set(workspaceId, next);
		for (const listener of this.statusListeners) {
			listener(workspaceId, next);
		}
	}

	/**
	 * Checks server reachability (`/health`) and verifies `serverKey` (`/auth/login`)
	 * without provisioning a workspace or storing credentials.
	 */
	async testConnection(cloudUrl: string, serverKey: string): Promise<void> {
		const baseUrl = normalizeBaseUrl(cloudUrl);
		logDebug(`testConnection GET ${baseUrl}/health`);
		let healthRes: Response;
		try {
			healthRes = await this.fetchFn(`${baseUrl}/health`);
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			console.warn(`[cloud-client] testConnection failed for ${baseUrl}/health:`, err);
			throw new PipelineError(`Could not reach cloud server at ${baseUrl}: ${detail}`, 'failed');
		}
		if (!healthRes.ok) {
			throw new PipelineError(
				`Cloud server health check failed (HTTP ${healthRes.status}).`,
				'failed',
			);
		}

		const loginRes = await this.fetchFn(`${baseUrl}/auth/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ apiKey: serverKey }),
		});
		if (!loginRes.ok) {
			const body = (await loginRes.json().catch(() => ({}))) as { error?: string };
			throw new PipelineError(
				body.error || `Authentication failed (HTTP ${loginRes.status}).`,
				loginRes.status === 401 ? 'invalid' : 'failed',
			);
		}
	}

	/**
	 * Exchanges a shared server key for a JWT and auto-provisions the workspace on the server.
	 */
	async loginAndProvision(
		cloudUrl: string,
		remoteWorkspaceId: string,
		serverKey: string,
	): Promise<string> {
		const baseUrl = normalizeBaseUrl(cloudUrl);
		logDebug(`loginAndProvision POST ${baseUrl}/auth/login`);
		let loginRes: Response;
		try {
			loginRes = await this.fetchFn(`${baseUrl}/auth/login`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ apiKey: serverKey }),
			});
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			console.warn(`[cloud-client] loginAndProvision failed for ${baseUrl}/auth/login:`, err);
			throw new PipelineError(`Could not reach cloud server at ${baseUrl}: ${detail}`, 'failed');
		}

		if (!loginRes.ok) {
			const body = (await loginRes.json().catch(() => ({}))) as { error?: string };
			throw new PipelineError(
				body.error || `Cloud server login failed (HTTP ${loginRes.status}).`,
				loginRes.status === 401 ? 'invalid' : 'failed',
			);
		}

		const { token } = (await loginRes.json()) as { token?: string };
		if (!token) {
			throw new PipelineError('Cloud server did not return a JWT token.', 'failed');
		}

		const provRes = await this.fetchFn(
			`${baseUrl}/workspaces/${encodeURIComponent(remoteWorkspaceId)}/provision`,
			{
				method: 'POST',
				headers: { Authorization: `Bearer ${token}` },
			},
		);
		if (!provRes.ok) {
			const body = (await provRes.json().catch(() => ({}))) as { error?: string };
			throw new PipelineError(
				body.error || `Failed to provision cloud workspace (HTTP ${provRes.status}).`,
				provRes.status === 400 ? 'invalid' : 'failed',
			);
		}

		return token;
	}

	/**
	 * Ensures a workspace is provisioned on the server using its stored JWT, then connects via WebSocket.
	 */
	async provisionAndConnect(workspaceId: string, config: CloudWorkspaceConfig): Promise<void> {
		const token = await this.credentials.lookup(config.credential_ref);
		if (!token) {
			throw new PipelineError(
				`Missing cloud credentials for workspace "${workspaceId}".`,
				'failed',
			);
		}
		const baseUrl = normalizeBaseUrl(config.cloudUrl);
		const provRes = await this.fetchFn(
			`${baseUrl}/workspaces/${encodeURIComponent(config.remoteWorkspaceId)}/provision`,
			{
				method: 'POST',
				headers: { Authorization: `Bearer ${token}` },
			},
		);
		if (!provRes.ok) {
			const body = (await provRes.json().catch(() => ({}))) as { error?: string };
			throw new PipelineError(
				body.error || `Failed to provision cloud workspace (HTTP ${provRes.status}).`,
				'failed',
			);
		}
		await this.connect(workspaceId, config);
	}

	/**
	 * Opens and authenticates the real-time WebSocket connection for a cloud workspace.
	 */
	async connect(workspaceId: string, config: CloudWorkspaceConfig): Promise<void> {
		this.manualDisconnects.delete(workspaceId);
		this.configs.set(workspaceId, config);
		this.clearTimers(workspaceId);
		this.closeSocket(workspaceId);

		const token = await this.credentials.lookup(config.credential_ref);
		if (!token) {
			const state: CloudConnectionState = {
				status: 'error',
				lastSync: this.getState(workspaceId).lastSync,
				errorMessage: 'Missing authentication token.',
			};
			this.setState(workspaceId, state);
			throw new PipelineError(state.errorMessage!, 'failed');
		}

		this.setState(workspaceId, {
			status: 'connecting',
			lastSync: this.getState(workspaceId).lastSync,
		});

		const wsUrl = toWebSocketUrl(config.cloudUrl);

		return new Promise<void>((resolve, reject) => {
			let settled = false;
			let ws: WebSocketLike;
			try {
				ws = this.webSocketFactory(wsUrl);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				this.setState(workspaceId, {
					status: 'error',
					lastSync: this.getState(workspaceId).lastSync,
					errorMessage: message,
				});
				reject(new PipelineError(`WebSocket connection failed: ${message}`, 'failed'));
				return;
			}

			this.sockets.set(workspaceId, ws);

			ws.onopen = () => {
				ws.send(
					JSON.stringify({
						type: 'auth',
						token,
						workspace: config.remoteWorkspaceId,
					}),
				);
			};

			ws.onmessage = (ev) => {
				let msg: {
					type?: string;
					error?: string;
					workspace?: string;
					key?: FileSystemPath;
					method?: string;
					timestamp?: number;
				};
				try {
					const raw = typeof ev.data === 'string' ? ev.data : String(ev.data);
					msg = parseJson(raw, 'cloud WebSocket message') as typeof msg;
				} catch {
					return;
				}

				if (msg.type === 'connected') {
					this.setState(workspaceId, {
						status: 'connected',
						lastSync: Date.now(),
					});
					this.startHeartbeat(workspaceId, ws);
					if (!settled) {
						settled = true;
						resolve();
					}
					return;
				}

				if (msg.type === 'pong') {
					this.setState(workspaceId, {
						status: 'connected',
						lastSync: Date.now(),
					});
					return;
				}

				if (msg.type === 'dal:changed' && msg.key && msg.method) {
					this.setState(workspaceId, {
						status: 'connected',
						lastSync: msg.timestamp ?? Date.now(),
					});
					for (const listener of this.changeListeners) {
						listener({
							workspaceId,
							remoteWorkspaceId: config.remoteWorkspaceId,
							key: msg.key,
							method: msg.method,
							timestamp: msg.timestamp ?? Date.now(),
						});
					}
					return;
				}

				if (msg.type === 'error') {
					const errMsg = msg.error || 'Cloud server error';
					this.setState(workspaceId, {
						status: 'error',
						lastSync: this.getState(workspaceId).lastSync,
						errorMessage: errMsg,
					});
					if (!settled) {
						settled = true;
						reject(new PipelineError(errMsg, 'failed'));
					}
				}
			};

			ws.onerror = () => {
				const errMsg = 'WebSocket connection error.';
				if (!settled) {
					settled = true;
					this.setState(workspaceId, {
						status: 'error',
						lastSync: this.getState(workspaceId).lastSync,
						errorMessage: errMsg,
					});
					reject(new PipelineError(errMsg, 'failed'));
				}
			};

			ws.onclose = (ev) => {
				this.clearTimers(workspaceId);
				if (this.sockets.get(workspaceId) === ws) {
					this.sockets.delete(workspaceId);
				}
				if (this.manualDisconnects.has(workspaceId)) {
					this.setState(workspaceId, {
						status: 'disconnected',
						lastSync: this.getState(workspaceId).lastSync,
					});
					return;
				}

				const reason = ev?.reason || 'Connection closed.';
				const prev = this.getState(workspaceId);
				if (prev.status !== 'error') {
					this.setState(workspaceId, {
						status: 'disconnected',
						lastSync: prev.lastSync,
						errorMessage: reason,
					});
				}
				if (!settled) {
					settled = true;
					reject(new PipelineError(reason, 'failed'));
				}
				this.scheduleReconnect(workspaceId);
			};
		});
	}

	disconnect(workspaceId: string): void {
		this.manualDisconnects.add(workspaceId);
		this.clearTimers(workspaceId);
		this.closeSocket(workspaceId);
		this.setState(workspaceId, {
			status: 'disconnected',
			lastSync: this.getState(workspaceId).lastSync,
		});
	}

	disconnectAll(): void {
		for (const wid of [...this.sockets.keys(), ...this.reconnectTimers.keys()]) {
			this.disconnect(wid);
		}
	}

	getRemoteDal(workspaceId: string, config: CloudWorkspaceConfig): RemoteDataAccessApi {
		const cacheKey = `${config.cloudUrl}|${config.remoteWorkspaceId}|${config.credential_ref}`;
		const existing = this.remoteDals.get(workspaceId);
		if (existing && existing.key === cacheKey) {
			return existing.dal;
		}
		const dal = new RemoteDataAccessApi({
			cloudUrl: config.cloudUrl,
			remoteWorkspaceId: config.remoteWorkspaceId,
			getToken: () => this.credentials.lookup(config.credential_ref),
			isConnected: () => this.isConnected(workspaceId),
			fetchFn: this.fetchFn,
		});
		this.remoteDals.set(workspaceId, { key: cacheKey, dal });
		return dal;
	}

	private startHeartbeat(workspaceId: string, ws: WebSocketLike): void {
		const timer = setInterval(() => {
			if (ws.readyState === WS_OPEN) {
				ws.send(JSON.stringify({ type: 'ping' }));
			}
		}, this.heartbeatIntervalMs);
		this.heartbeats.set(workspaceId, timer);
	}

	private scheduleReconnect(workspaceId: string): void {
		if (this.manualDisconnects.has(workspaceId)) {
			return;
		}
		const config = this.configs.get(workspaceId);
		if (!config) {
			return;
		}
		const timer = setTimeout(() => {
			this.reconnectTimers.delete(workspaceId);
			if (!this.manualDisconnects.has(workspaceId)) {
				this.connect(workspaceId, config).catch(() => {});
			}
		}, this.reconnectDelayMs);
		this.reconnectTimers.set(workspaceId, timer);
	}

	private closeSocket(workspaceId: string): void {
		const ws = this.sockets.get(workspaceId);
		if (ws) {
			this.sockets.delete(workspaceId);
			ws.onopen = null;
			ws.onmessage = null;
			ws.onerror = null;
			ws.onclose = null;
			try {
				ws.close(1000, 'Client disconnect');
			} catch {
				// Ignore close errors
			}
		}
	}

	private clearTimers(workspaceId: string): void {
		const hb = this.heartbeats.get(workspaceId);
		if (hb) {
			clearInterval(hb);
			this.heartbeats.delete(workspaceId);
		}
		const rc = this.reconnectTimers.get(workspaceId);
		if (rc) {
			clearTimeout(rc);
			this.reconnectTimers.delete(workspaceId);
		}
	}
}
