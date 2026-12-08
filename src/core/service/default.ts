import { App } from '../domain/AppService.js';
import type { AppConfigStore } from '../config/app-config.js';
import type { WorkspaceRegistry } from '../config/workspace-config.js';
import type { LlmClient } from '../llm/openai.js';
import type { AgentRuntime } from '../llm/runner.js';
import { TOOL_REGISTRY } from '../llm/tools/index.js';
import type { CredentialStore, SttClient } from '../ports.js';
import { createPipelineService, type PipelineService } from './pipeline-service.js';
import { DataAccessLayer } from '../../types.js';
import { AppDataManager } from '../files/AppDataManager.js';

export interface AppServices {
	dal: DataAccessLayer;
	config: AppConfigStore;
	workspaces: WorkspaceRegistry;
	credentials?: CredentialStore;
	llm?: LlmClient;
	stt?: SttClient;
}

/**
 * Builds the pipeline service from injected app stores. The Node composition root supplies
 * the stores, so core code never reaches the host file system directly.
 */
export function createDefaultPipelineService(services: AppServices): PipelineService {
	const loadAgentRuntime = async (): Promise<AgentRuntime> => ({
		...(await services.config.getAgentSettings()),
		tools: TOOL_REGISTRY,
		llm: services.llm,
	});
	const adm = new AppDataManager(services.dal);
	const app = new App(adm);
	return createPipelineService({
		config: services.config,
		workspaces: services.workspaces,
		loadAgents: loadAgentRuntime,
		app,
		credentials: services.credentials,
		llm: services.llm,
		stt: services.stt,
	});
}
