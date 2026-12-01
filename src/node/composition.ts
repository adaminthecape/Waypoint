import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeFolderInspector } from './fs/NodeFolderInspector.js';
import { AppConfigStore } from '../core/config/app-config.js';
import { WorkspaceRegistry } from '../core/config/workspace-config.js';
import { DataAccessApi } from '../core/files/DataAccessApi.js';
import { createDefaultPipelineService } from '../core/service/default.js';
import type { PipelineService } from '../core/service/pipeline-service.js';
import { EnvCredentialStore } from './env/env.js';
import { NodeFileSystem } from './fs/NodeFileSystem.js';
import { FileSettingsStore } from './fs/FileSettingsStore.js';
import { createSpeech, type SpeechEngine } from './speech/index.js';
import { createNodeSttClient } from './speech/stt.js';

export interface NodeApp {
	service: PipelineService;
	speech: SpeechEngine;
}

/**
 * The Node composition root. It is the only place that knows the app folder and the host
 * adapters, so the core code and the entry points receive ready-made services.
 */
export function createNodeApp(): NodeApp {
	const appRoot = fileURLToPath(new URL('../..', import.meta.url));
	const credentials = new EnvCredentialStore();
	const settings = new FileSettingsStore(appRoot, (path) => new NodeFileSystem(path));
	const config = new AppConfigStore(settings, credentials);
	const dal = new DataAccessApi({
		appRoot,
		fs: new NodeFileSystem(appRoot),
		folderInspector: new NodeFolderInspector(appRoot),
		getAppSettings: async () => {
			const settings = await config.get();
			if (!settings) throw new Error('No app settings found');
			return settings;
		},
	});
	const workspaces = new WorkspaceRegistry(config, dal);
	const modelsDir = join(appRoot, 'models');
	const speech = createSpeech(modelsDir, () => config.getVoiceSettings());
	const service = createDefaultPipelineService({
		dal,
		config,
		workspaces,
		stt: createNodeSttClient(modelsDir),
	});
	return {
		service,
		speech,
	};
}
