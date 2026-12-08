import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createCloudServer, type CloudServerInstance } from '../src/cloud-server/server.js';
import { CloudConnectionManager, type WebSocketLike } from '../src/core/cloud/CloudConnectionManager.js';
import {
	AppConfigStore,
	type CloudWorkspaceConfig,
} from '../src/core/config/app-config.js';
import { WorkspaceRegistry } from '../src/core/config/workspace-config.js';
import { App } from '../src/core/domain/AppService.js';
import { AppDataManager } from '../src/core/files/AppDataManager.js';
import { DataAccessApi } from '../src/core/files/DataAccessApi.js';
import { RoutingDataAccessLayer } from '../src/core/files/RoutingDataAccessLayer.js';
import { createDefaultPipelineService } from '../src/core/service/default.js';
import type { CredentialStore } from '../src/core/ports.js';
import { FileSettingsStore } from '../src/node/fs/FileSettingsStore.js';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';

const SERVER_KEY = 'lan-shared-secret-key-123456';
const JWT_SECRET = 'jwt-signing-secret-abcdef123456';

let cloudRoot: string;
let clientRoot: string;
let serverInstance: CloudServerInstance;
let baseUrl: string;
let secrets: Map<string, string>;
let credentials: CredentialStore;
let cloudManager: CloudConnectionManager;

beforeEach(async () => {
	cloudRoot = await mkdtemp(join(tmpdir(), 'cloud-dal-server-'));
	clientRoot = await mkdtemp(join(tmpdir(), 'cloud-dal-client-'));
	secrets = new Map();
	credentials = {
		lookup: async (name) => secrets.get(name),
	};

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

	cloudManager = new CloudConnectionManager({
		credentials,
		webSocketFactory: (url) => new WebSocket(url) as unknown as WebSocketLike,
		reconnectDelayMs: 60000,
	});
});

afterEach(async () => {
	cloudManager.disconnectAll();
	await serverInstance.close();
	await rm(cloudRoot, { recursive: true, force: true });
	await rm(clientRoot, { recursive: true, force: true });
});

function createClientStack() {
	const settings = new FileSettingsStore(clientRoot, (p) => new NodeFileSystem(dirname(p)));
	const config = new AppConfigStore(settings, credentials);
	const localDal = new DataAccessApi({
		appRoot: clientRoot,
		fs: new NodeFileSystem(clientRoot),
		folderInspector: new NodeFolderInspector(clientRoot),
		getAppSettings: () => config.get(),
	});
	const routingDal = new RoutingDataAccessLayer({
		localDal,
		getAppSettings: () => config.get(),
		getRemoteDal: (wid, wsConfig) => cloudManager.getRemoteDal(wid, wsConfig),
	});
	const registry = new WorkspaceRegistry(config, routingDal, (ws) =>
		cloudManager.provisionAndConnect(ws.name, ws),
	);
	const app = new App(new AppDataManager(routingDal));
	const service = createDefaultPipelineService({
		dal: routingDal,
		config,
		workspaces: registry,
		credentials,
	});
	return { config, routingDal, registry, app, service };
}

describe('Phase 2: RoutingDataAccessLayer & CloudConnectionManager', () => {
	it('logs in, auto-provisions, connects, and routes App operations to the cloud server', async () => {
		const { registry, app } = createClientStack();

		// Local workspace
		const localPath = join(clientRoot, 'local-ws');
		await registry.add({ name: 'local', path: localPath });
		await app.addCategory('local', 'inbox', { data: { title: 'Local Inbox' } as any });

		// Cloud workspace (aliased locally as "nas-work", mapped to "work" on server)
		const token = await cloudManager.loginAndProvision(baseUrl, 'work', SERVER_KEY);
		secrets.set('cloud_nas_work', token);

		const cloudWs: CloudWorkspaceConfig = {
			type: 'cloud',
			name: 'nas-work',
			cloudUrl: baseUrl,
			remoteWorkspaceId: 'work',
			credential_ref: 'cloud_nas_work',
		};
		await registry.add(cloudWs);

		expect(cloudManager.isConnected('nas-work')).toBe(true);

		const events: string[] = [];
		cloudManager.onDalChanged((ev) => events.push(`${ev.workspaceId}:${ev.method}`));

		// Perform domain operations through App -> AppDataManager -> RoutingDataAccessLayer -> RemoteDataAccessApi
		await app.addCategory('nas-work', 'projects', { data: { title: 'Cloud Projects' } as any });
		const cloudCats = await app.listCategoryNames('nas-work');
		const localCats = await app.listCategoryNames('local');

		expect(cloudCats).toEqual(['projects']);
		expect(localCats).toEqual(['inbox']);
		expect(events.some((e) => e.startsWith('nas-work:'))).toBe(true);

		// Verify cloud workspace data is unusable when disconnected
		cloudManager.disconnect('nas-work');
		expect(cloudManager.isConnected('nas-work')).toBe(false);
		await expect(app.listCategoryNames('nas-work')).rejects.toThrow(/not connected/i);
	});

	it('rolls back WorkspaceRegistry.add if cloud provisioning/connection fails', async () => {
		const { registry, config } = createClientStack();
		secrets.set('bad_ref', 'invalid-jwt-token');

		await expect(
			registry.add({
				type: 'cloud',
				name: 'broken-cloud',
				cloudUrl: baseUrl,
				remoteWorkspaceId: 'work',
				credential_ref: 'bad_ref',
			}),
		).rejects.toThrow();

		const saved = await config.get();
		expect(saved.workspaces['broken-cloud']).toBeUndefined();
	});

	it('serves workspace dashboard and category overview in single batch requests for cloud workspaces', async () => {
		const { config, registry, service } = createClientStack();

		const token = await cloudManager.loginAndProvision(baseUrl, 'work', SERVER_KEY);
		secrets.set('cloud_nas_work', token);

		const cloudWs: CloudWorkspaceConfig = {
			type: 'cloud',
			name: 'nas-work',
			cloudUrl: baseUrl,
			remoteWorkspaceId: 'work',
			credential_ref: 'cloud_nas_work',
		};
		await registry.add(cloudWs);
		await service.selectWorkspace('nas-work');

		await service.createCategory('projects', 'Cloud Projects', '', { workspaceId: 'nas-work' });
		await service.createCategory('inbox', 'Cloud Inbox', '', { workspaceId: 'nas-work' });
		const created = await service.createNote({ category: 'projects', text: 'Build batch endpoints' });
		await service.waitForAiQueue();

		const dashboard = await service.getWorkspaceDashboard('nas-work');
		expect(dashboard.categories.map((c) => c.title).sort()).toEqual(['Cloud Inbox', 'Cloud Projects']);
		expect(dashboard.instances).toHaveLength(1);
		expect(dashboard.instances[0]).toMatchObject({
			id: created.id,
			category: 'projects',
			stage: 'pending',
			running: false,
		});

		const overview = await service.getCategoryOverview('projects', 'nas-work');
		expect(overview.metadata).toMatchObject({ name: 'projects', title: 'Cloud Projects' });
		expect(overview.instances).toHaveLength(1);
		expect(overview.instances[0]?.id).toBe(created.id);

		// listInstances also uses the batch endpoints when stage is omitted
		const viaListAll = await service.listInstances({ workspaceId: 'nas-work' });
		expect(viaListAll).toEqual(dashboard.instances);

		const viaListCat = await service.listInstances({ workspaceId: 'nas-work', category: 'projects' });
		expect(viaListCat).toEqual(overview.instances);
	});
});
