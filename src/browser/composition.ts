import { AppConfigStore, isCloudWorkspace } from '../core/config/app-config.js';
import { WorkspaceRegistry } from '../core/config/workspace-config.js';
import { CloudConnectionManager, type CloudService } from '../core/cloud/CloudConnectionManager.js';
import { DataAccessApi } from '../core/files/DataAccessApi.js';
import { RoutingDataAccessLayer } from '../core/files/RoutingDataAccessLayer.js';
import { createDefaultPipelineService } from '../core/service/default.js';
import { CachedPipelineService } from '../core/service/cached-pipeline-service.js';
import type { PipelineService } from '../core/service/pipeline-service.js';
import { RoutingLlmClient } from '../core/llm/router.js';
import { ModelLoadTracker } from '../core/llm/local/model-load.js';
import { BrowserCredentialStore } from './env/credentials.js';
import { IndexedDbFileSystem } from './fs/file-system.js';
import { IndexedDbFolderInspector } from './fs/folders.js';
import { IndexedDbSettingsStore } from './fs/settings.js';
import { createInBrowserLlmClient } from './llm/index.js';
import { BrowserSttClient } from './speech/client.js';

export interface BrowserApp {
	service: PipelineService;
	cloud: CloudService;
	/** Download and load status of the in-browser model, for the sidebar. */
	modelLoad: ModelLoadTracker;
	speech: undefined;
}

const BROWSER_APP_ROOT = 'waypoint';

export async function createBrowserApp(): Promise<BrowserApp> {
	if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
		void navigator.storage.persist().catch(() => {});
	}

	const fs = new IndexedDbFileSystem(BROWSER_APP_ROOT);
	const credentials = new BrowserCredentialStore();
	const settings = new IndexedDbSettingsStore(fs);
	const config = new AppConfigStore(settings, credentials);
	const localDal = new DataAccessApi({
		appRoot: BROWSER_APP_ROOT,
		fs,
		folderInspector: new IndexedDbFolderInspector(),
		getAppSettings: () => config.get(),
	});
	const cloud = new CloudConnectionManager({ credentials });
	const dal = new RoutingDataAccessLayer({
		localDal,
		getAppSettings: () => config.get(),
		getRemoteDal: (workspaceId, wsConfig) => cloud.getRemoteDal(workspaceId, wsConfig),
	});
	const workspaces = new WorkspaceRegistry(config, dal, (wsConfig) =>
		cloud.provisionAndConnect(wsConfig.name, wsConfig),
	);
	const modelLoad = new ModelLoadTracker();
	const service = new CachedPipelineService(
		createDefaultPipelineService({
			dal,
			config,
			workspaces,
			credentials,
			llm: new RoutingLlmClient({
				'in-browser': createInBrowserLlmClient(modelLoad),
			}),
			stt: new BrowserSttClient(),
		}),
	);

	// Connect any configured cloud workspaces in the background without blocking startup
	const currentConfig = await config.get();
	for (const [id, ws] of Object.entries(currentConfig.workspaces)) {
		if (isCloudWorkspace(ws)) {
			cloud.connect(id, ws).catch(() => {});
		}
	}

	return {
		service,
		cloud,
		modelLoad,
		speech: undefined,
	};
}
