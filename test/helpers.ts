import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppConfigStore } from '../src/core/config/app-config.js';
import { WorkspaceRegistry } from '../src/core/config/workspace-config.js';
import { DataAccessApi } from '../src/core/files/DataAccessApi.js';
import type { Stage } from '../src/core/pipeline/utils.js';
import type { PipelineServiceDeps } from '../src/core/service/pipeline-service.js';
import type { AgentRuntime } from '../src/core/llm/runner.js';
import type { CredentialStore, SettingsStore } from '../src/core/ports.js';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';
import { DataAccessLayer } from '../src/types.js';
import { AppDataManager } from '../src/core/files/AppDataManager.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';

// Test-only: the on-disk root of each temp workspace, for cleanup and for assertions on raw files.
// TODO: Convert to `const roots = new WeakMap<WorkspaceFileApi, string>();`
const roots = new WeakMap<WorkspaceFileApi, string>();

// After — relies only on WorkspaceFileApi
export async function createTempWorkspace(): Promise<WorkspaceFileApi> {
	const root = await mkdtemp(join(tmpdir(), 'agent-pipeline-test-'));
	const fs = new NodeFileSystem(root);
	const config = mainWorkspaceConfig(root);
	const dal = new DataAccessApi({
		appRoot: root,
		fs,
		folderInspector: new NodeFolderInspector(root),
		getAppSettings: () => config.get()
	});
	const ws = new WorkspaceFileApi(dal, 'main');
	roots.set(ws, root);
	return ws;
}

export function workspaceRoot(ws: WorkspaceFileApi): string {
	const root = roots.get(ws);
	if (!root) throw new Error('Not a temp workspace from createTempWorkspace().');
	return root;
}

export async function removeWorkspace(ws: WorkspaceFileApi): Promise<void> {
	await rm(workspaceRoot(ws), { recursive: true, force: true });
}

/** An in-memory SettingsStore holding `text` as the saved file would (null means nothing saved yet). */
export function memorySettings(
	text: string | null = null,
): SettingsStore & { text: string | null } {
	const store = {
		text,
		async read() {
			return store.text === null ? null : JSON.parse(store.text);
		},
		async write(next: unknown) {
			store.text = JSON.stringify(next, null, 2);
		},
	};
	return store;
}

/** A CredentialStore backed by a plain object. */
export function credentials(values: Record<string, string> = {}): CredentialStore {
	return { lookup: async (name) => values[name] };
}

/** App settings with the `main` workspace pointing at `root`, held in memory like the composition root's config. */
function mainWorkspaceConfig(root: string): AppConfigStore {
	return new AppConfigStore(
		memorySettings(
			JSON.stringify({
				workspaces: { main: { name: 'main', path: root } },
				selected_workspace: 'main',
			}),
		),
		credentials(),
	);
}

export function getApp(root: string): App {
	const config = mainWorkspaceConfig(root);
	const dal: DataAccessLayer = new DataAccessApi({
		appRoot: root,
		fs: new NodeFileSystem(root),
		folderInspector: new NodeFolderInspector(root),
		getAppSettings: () => config.get(),
	});
	return new App(new AppDataManager(dal));
}

/**
 * Service dependencies for a temp workspace. The registry selects the workspace, and the
 * workspace's files are reached through the same NodeFileSystem as the test helpers.
 */
export function serviceDeps(
	ws: WorkspaceFileApi,
	loadAgents: () => Promise<AgentRuntime>,
): PipelineServiceDeps {
	const root = workspaceRoot(ws);
	const config = mainWorkspaceConfig(root);
	const dal = new DataAccessApi({
		appRoot: root,
		fs: new NodeFileSystem(root),
		folderInspector: new NodeFolderInspector(root),
		getAppSettings: () => config.get(),
	});
	const workspaces = new WorkspaceRegistry(config, dal);
	const app = getApp(root);
	return { config, workspaces, loadAgents, app };
}

const unusedFolders = {
	nearestExisting: async () => {
		throw new Error('Folder checks are not used in this test.');
	},
	isWritable: async () => {
		throw new Error('Folder checks are not used in this test.');
	},
};

export async function addCategory(
	dal: WorkspaceFileApi,
	name: string,
	title = `${name} title`,
): Promise<void> {
	await dal.provisionCategory(name, {
		metadata: { title },
		data: {},
		reminders: { reminders: [] },
		template: '',
	});
}

/** Audit notes in order, for the workspace's audit log. */
export async function logAuditNotes(dal: WorkspaceFileApi): Promise<string[]> {
	return (await dal.readAuditLog()).map((entry) => entry.notes);
}

/** Stores the agent prompt for a stage or `chat` in a category. Category creation does not accept agent files. */
export async function writeAgentFile(
	dal: WorkspaceFileApi,
	category: string,
	name: Stage | 'chat',
	text: string,
): Promise<void> {
	await dal.getCategoryApi(category).saveAgentText(name, text);
}
