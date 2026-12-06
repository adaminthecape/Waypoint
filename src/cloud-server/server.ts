import 'dotenv/config';
import { createServer, type Server as HttpServer } from 'node:http';
import { createCloudApp } from './app.js';
import { loadCloudServerConfig, type CloudServerConfig } from './config.js';
import { CloudWorkspaceStore } from './workspace-store.js';
import { attachCloudWebSocket, type CloudWsController } from './ws.js';

export interface CloudServerInstance {
	httpServer: HttpServer;
	ws: CloudWsController;
	store: CloudWorkspaceStore;
	close: () => Promise<void>;
}

/**
 * Creates and initializes the standalone cloud workspace server (HTTP + WebSocket).
 */
export async function createCloudServer(config: CloudServerConfig): Promise<CloudServerInstance> {
	const store = new CloudWorkspaceStore(config.cloudRoot);
	await store.init();

	let wsController: CloudWsController | null = null;

	const app = createCloudApp({
		store,
		serverKey: config.serverKey,
		jwtSecret: config.jwtSecret,
		jwtTtlSeconds: config.jwtTtlSeconds,
		onDalChanged: (workspace, key, method) => {
			wsController?.broadcastChange(workspace, key, method);
		},
	});

	const httpServer = createServer(app);
	wsController = attachCloudWebSocket({
		server: httpServer,
		store,
		jwtSecret: config.jwtSecret,
	});

	const ws = wsController;

	return {
		httpServer,
		ws,
		store,
		close: async () => {
			await ws.close();
			await new Promise<void>((resolve, reject) => {
				httpServer.close((err) => (err ? reject(err) : resolve()));
			});
		},
	};
}

const isEntrypoint =
	process.argv[1] &&
	(process.argv[1].endsWith('cloud-server/server.ts') ||
		process.argv[1].endsWith('cloud-server\\server.ts') ||
		process.argv[1].endsWith('cloud-server/server.js') ||
		process.argv[1].endsWith('cloud-server\\server.js'));

if (isEntrypoint) {
	const config = loadCloudServerConfig();
	const server = await createCloudServer(config);
	server.httpServer.listen(config.port, config.host, () => {
		console.log(`agent-pipeline cloud server listening on http://${config.host}:${config.port}`);
		console.log(`cloud workspace root: ${config.cloudRoot}`);
	});
}
