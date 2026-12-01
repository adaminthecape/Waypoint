import { AppConfigStore } from '../core/config/app-config.js';
import { WorkspaceRegistry } from '../core/config/workspace-config.js';
import { DataAccessApi } from '../core/files/DataAccessApi.js';
import { createDefaultPipelineService } from '../core/service/default.js';
import type { PipelineService } from '../core/service/pipeline-service.js';
import { EnvCredentialStore } from './env/env.js';
// import { createSpeech, type SpeechEngine } from '../node/speech/index.js';
import { TauriFileSystem } from './fs/file-system.js';
import { App } from '../core/domain/AppService.js';
import { AppDataManager } from '../core/files/AppDataManager.js';
import { TauriSettingsStore } from './fs/settings.js';
import { TauriFolderInspector } from './fs/folders.js';
import { TauriLlmClient } from './llm/client.js';
import { TauriSttClient } from './speech/client.js';
import { appDataDir } from '@tauri-apps/api/path';

export interface TauriApp {
	app: App;
	service: PipelineService;
	speech: undefined;
	// speech: SpeechEngine | undefined;
}

export async function createTauriApp(): Promise<TauriApp> {
	const appRoot = await appDataDir();
	const credentials = new EnvCredentialStore();
	const settings = new TauriSettingsStore(appRoot);
	const config = new AppConfigStore(settings, credentials);
	const dal = new DataAccessApi({
		appRoot,
		fs: new TauriFileSystem(appRoot),
		folderInspector: new TauriFolderInspector(appRoot),
		getAppSettings: () => config.get()
	});
	const workspaces = new WorkspaceRegistry(config, dal);
	// const speech = createSpeech(`${appRoot}/models`, () => config.getVoiceSettings());
	const service = createDefaultPipelineService({
		dal,
		config,
		workspaces,
		llm: new TauriLlmClient(),
		stt: new TauriSttClient(),
	});
	const adm = new AppDataManager(dal);
	const app = new App(adm);
	return {
		app,
		service,
		speech: undefined,
	};
}
