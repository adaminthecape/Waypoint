import { AppConfigStore, isCloudWorkspace } from '../core/config/app-config.js';
import { WorkspaceRegistry } from '../core/config/workspace-config.js';
import { CloudConnectionManager, type CloudService } from '../core/cloud/CloudConnectionManager.js';
import { SyncCoordinator, type SyncService } from '../core/sync/SyncCoordinator.js';
import { DataAccessApi } from '../core/files/DataAccessApi.js';
import { RoutingDataAccessLayer } from '../core/files/RoutingDataAccessLayer.js';
import { createDefaultPipelineService } from '../core/service/default.js';
import { CachedPipelineService } from '../core/service/cached-pipeline-service.js';
import type { PipelineService } from '../core/service/pipeline-service.js';
import { EnvCredentialStore } from './env/env.js';
// import { createSpeech, type SpeechEngine } from '../node/speech/index.js';
import { TauriFileSystem } from './fs/file-system.js';
import { TauriSettingsStore } from './fs/settings.js';
import { TauriFolderInspector } from './fs/folders.js';
import { TauriLlmClient } from './llm/client.js';
import { RoutingLlmClient } from '../core/llm/router.js';
import { ModelLoadTracker } from '../core/llm/local/model-load.js';
import { createInBrowserLlmClient } from '../browser/llm/index.js';
import { TauriNotificationAdapter } from './notifications.js';
import { TauriSttClient } from './speech/client.js';
import { TauriNativeSttAdapter } from './speech/nativeStt.js';
import type { NativeSttAdapter, NotificationPlatformAdapter } from '../core/ports.js';
import { appDataDir } from '@tauri-apps/api/path';

export interface TauriApp {
	service: PipelineService;
	cloud: CloudService;
	sync: SyncService;
	notifications: NotificationPlatformAdapter;
	nativeStt: NativeSttAdapter;
	/** Download and load status of the in-browser model, for the sidebar. */
	modelLoad: ModelLoadTracker;
	speech: undefined;
	// speech: SpeechEngine | undefined;
}

export async function createTauriApp(): Promise<TauriApp> {
	const appRoot = await appDataDir();
	const credentials = new EnvCredentialStore();
	const settings = new TauriSettingsStore(appRoot);
	const config = new AppConfigStore(settings, credentials);
	const localDal = new DataAccessApi({
		appRoot,
		fs: new TauriFileSystem(appRoot),
		folderInspector: new TauriFolderInspector(appRoot),
		getAppSettings: () => config.get(),
	});
	const cloud = new CloudConnectionManager({ credentials });
	const sync = new SyncCoordinator({
		localDal,
		getAppSettings: () => config.get(),
		credentials,
		cloud,
	});
	const dal = new RoutingDataAccessLayer({
		localDal,
		getAppSettings: () => config.get(),
		getRemoteDal: (workspaceId, wsConfig) => cloud.getRemoteDal(workspaceId, wsConfig),
		wrapLocalDal: (workspaceId, wsConfig) => sync.getTrackingDal(workspaceId, wsConfig),
	});
	const workspaces = new WorkspaceRegistry(config, dal, (wsConfig) =>
		cloud.provisionAndConnect(wsConfig.name, wsConfig),
	);
	// const speech = createSpeech(`${appRoot}/models`, () => config.getVoiceSettings());
	const modelLoad = new ModelLoadTracker();
	const service = new CachedPipelineService(
		createDefaultPipelineService({
			dal,
			config,
			workspaces,
			credentials,
			llm: new RoutingLlmClient({
				http: new TauriLlmClient(),
				'in-browser': createInBrowserLlmClient(modelLoad),
			}),
			stt: new TauriSttClient(),
		}),
	);
	sync.onRemoteSynced((wid) => {
		service.clearCache(wid);
	});

	// Connect any configured cloud workspaces and run local-first sync in the background
	const currentConfig = await config.get();
	for (const [id, ws] of Object.entries(currentConfig.workspaces)) {
		if (isCloudWorkspace(ws)) {
			cloud.connect(id, ws).catch(() => {});
		}
	}
	sync.syncAllEnabled().catch(() => {});

	return {
		service,
		cloud,
		sync,
		notifications: new TauriNotificationAdapter(),
		nativeStt: new TauriNativeSttAdapter(),
		modelLoad,
		speech: undefined,
	};
}
