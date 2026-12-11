import { AppConfigStore, isCloudWorkspace, type AppConfig } from '../core/config/app-config.js';
import { LOCAL_MODEL_PRESETS } from '../core/llm/local/client.js';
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
const DEFAULT_BROWSER_INTEGRATION_ID = 'in-browser';

/**
 * Ensures browser mode always has an `'in-browser'` AI integration configured and selected
 * when no valid `'in-browser'` integration is currently active.
 */
export async function ensureDefaultBrowserIntegration(config: AppConfigStore): Promise<AppConfig> {
	const current = await config.get();
	const existingInBrowser = Object.entries(current.integrations).find(
		([, item]) => item.backend === 'in-browser',
	);

	const selected = current.selected_integration
		? current.integrations[current.selected_integration]
		: undefined;

	if (existingInBrowser && selected?.backend === 'in-browser') {
		return current;
	}

	const defaultModel = LOCAL_MODEL_PRESETS[0]?.id ?? 'HuggingFaceTB/SmolLM2-135M-Instruct';
	const integrationId = existingInBrowser?.[0] ?? DEFAULT_BROWSER_INTEGRATION_ID;
	const nextIntegrations = existingInBrowser
		? current.integrations
		: {
				...current.integrations,
				[integrationId]: {
					backend: 'in-browser' as const,
					base_url: '',
					api_key_ref: '',
					model: defaultModel,
				},
			};

	const nextConfig: AppConfig = {
		...current,
		integrations: nextIntegrations,
		selected_integration: integrationId,
	};
	await config.save(nextConfig);
	return nextConfig;
}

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
			stt: new BrowserSttClient(modelLoad),
		}),
	);

	// Ensure an in-browser integration is always available & selected, and connect cloud workspaces
	const currentConfig = await ensureDefaultBrowserIntegration(config);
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
