import { computed, ref, readonly } from 'vue';
import {
	isCloudWorkspace,
	type AppConfig,
	type CloudWorkspaceConfig,
	type LocalWorkspaceConfig,
	type WorkspaceConfig,
} from '@core/config/app-config.js';
import {
	canOpenLocalFolder,
	openWorkspaceFolder as openFolderInPlatformExplorer,
} from '@/services/platform.js';
import { getCloudService, getPipelineService } from '@/services/tauriApp.js';
import {
	emptyAppConfig,
	ensureSettingsLoaded,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import { createAsyncRunner } from '@/state/asyncState.js';

export interface NewLocalWorkspaceInput {
	type?: 'local';
	id: string;
	name: string;
	path: string;
	description?: string;
	select?: boolean;
}

export interface NewCloudWorkspaceInput {
	type: 'cloud';
	id: string;
	name: string;
	cloudUrl: string;
	remoteWorkspaceId?: string;
	serverKey: string;
	description?: string;
	select?: boolean;
}

export type NewWorkspaceInput = NewLocalWorkspaceInput | NewCloudWorkspaceInput;

const activeWorkspaceId = ref<string | null>(null);
const runner = createAsyncRunner();

function resolvePreferredWorkspaceId(config: AppConfig | null): string | null {
	if (!config) {
		return null;
	}
	const ids = Object.keys(config.workspaces);
	if (activeWorkspaceId.value && ids.includes(activeWorkspaceId.value)) {
		return activeWorkspaceId.value;
	}
	if (config.selected_workspace && ids.includes(config.selected_workspace)) {
		return config.selected_workspace;
	}
	return ids[0] ?? null;
}

/** Ensures settings are loaded and resolves the active workspace ID. */
export async function initializeWorkspaceSelection(): Promise<string | null> {
	const loaded = await ensureSettingsLoaded();
	const preferred = resolvePreferredWorkspaceId(loaded);
	activeWorkspaceId.value = preferred;
	return preferred;
}

/** Switches the active workspace and persists the selection in app settings. */
export async function selectWorkspace(wid: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		if (settings.value && settings.value.selected_workspace !== wid) {
			const saved = await saveAppSettings({
				...settings.value,
				selected_workspace: wid,
			});
			if (!saved) {
				return false;
			}
		}
		activeWorkspaceId.value = wid;
		return true;
	});
	return ok ?? false;
}

/** Adds a local or cloud workspace to app settings and optionally selects it. */
export async function addWorkspace(input: NewWorkspaceInput): Promise<boolean> {
	const id = input.id.trim();
	const name = input.name.trim();
	const description = input.description?.trim();

	const { settings } = useSettingsState();
	const current = settings.value ?? emptyAppConfig();
	if (current.workspaces[id]) {
		runner.setError(`Workspace "${id}" already exists.`);
		return false;
	}

	const shouldSelect = input.select ?? !activeWorkspaceId.value;

	if (input.type === 'cloud') {
		const cloudUrl = input.cloudUrl.trim().replace(/\/+$/, '');
		const remoteWorkspaceId = (input.remoteWorkspaceId ?? id).trim();
		const serverKey = input.serverKey;
		if (!id || !name || !cloudUrl || !remoteWorkspaceId || !serverKey) {
			runner.setError('Workspace ID, name, server URL, remote ID, and server key are required.');
			return false;
		}
		const credential_ref = `CLOUD_WS_${id.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()}_TOKEN`;
		const cloudConfig: CloudWorkspaceConfig = {
			type: 'cloud',
			name,
			cloudUrl,
			remoteWorkspaceId,
			credential_ref,
			...(description ? { description } : {}),
		};
		const updated: AppConfig = {
			...current,
			workspaces: {
				...current.workspaces,
				[id]: cloudConfig,
			},
			selected_workspace: shouldSelect ? id : current.selected_workspace,
		};

		const ok = await runner.run(async () => {
			const [cloud, service] = await Promise.all([getCloudService(), getPipelineService()]);
			const token = await cloud.loginAndProvision(cloudUrl, remoteWorkspaceId, serverKey);
			await service.setSecret(credential_ref, token);
			try {
				const saved = await saveAppSettings(updated);
				if (!saved) {
					await service.deleteSecret(credential_ref).catch(() => {});
					return false;
				}
				await cloud.connect(id, cloudConfig);
			} catch (err) {
				await saveAppSettings(current).catch(() => {});
				await service.deleteSecret(credential_ref).catch(() => {});
				throw err;
			}
			if (shouldSelect) {
				activeWorkspaceId.value = id;
			}
			return true;
		});
		return ok ?? false;
	}

	const path = input.path.trim();
	if (!id || !name || !path) {
		runner.setError('Workspace ID, name, and folder path are required.');
		return false;
	}

	const updated: AppConfig = {
		...current,
		workspaces: {
			...current.workspaces,
			[id]: {
				name,
				path,
				...(description ? { description } : {}),
			},
		},
		selected_workspace: shouldSelect ? id : current.selected_workspace,
	};

	const ok = await runner.run(async () => {
		const saved = await saveAppSettings(updated);
		if (!saved) {
			return false;
		}
		try {
			const service = await getPipelineService();
			await service.provisionWorkspace(id);
		} catch (err) {
			await saveAppSettings(current).catch(() => {});
			throw err;
		}
		if (shouldSelect) {
			activeWorkspaceId.value = id;
		}
		return true;
	});
	return ok ?? false;
}

/** Updates a workspace's configuration in app settings. */
export async function updateWorkspace(
	wid: string,
	patch: Partial<WorkspaceConfig>,
): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.workspaces[wid]) {
		runner.setError(`Workspace "${wid}" not found.`);
		return false;
	}

	const existing = current.workspaces[wid];
	const name = (patch.name ?? existing.name).trim();
	const rawDescription = patch.description !== undefined ? patch.description : existing.description;
	const description = rawDescription?.trim();

	let updatedWorkspace: WorkspaceConfig;
	if (isCloudWorkspace(existing)) {
		const cloudPatch = patch as Partial<CloudWorkspaceConfig>;
		const cloudUrl = (cloudPatch.cloudUrl ?? existing.cloudUrl).trim().replace(/\/+$/, '');
		const remoteWorkspaceId = (cloudPatch.remoteWorkspaceId ?? existing.remoteWorkspaceId).trim();
		if (!name || !cloudUrl || !remoteWorkspaceId) {
			runner.setError('Workspace name, server URL, and remote workspace ID are required.');
			return false;
		}
		updatedWorkspace = {
			type: 'cloud',
			name,
			cloudUrl,
			remoteWorkspaceId,
			credential_ref: existing.credential_ref,
			...(description ? { description } : {}),
		};
	} else {
		const localExisting = existing as LocalWorkspaceConfig;
		const localPatch = patch as Partial<LocalWorkspaceConfig>;
		const path = (localPatch.path ?? localExisting.path).trim();
		if (!name || !path) {
			runner.setError('Workspace name and folder path are required.');
			return false;
		}
		updatedWorkspace = {
			name,
			path,
			...(description ? { description } : {}),
		};
	}

	return saveAppSettings({
		...current,
		workspaces: {
			...current.workspaces,
			[wid]: updatedWorkspace,
		},
	});
}

/** Removes a workspace from app settings and updates the active selection if needed. */
export async function removeWorkspace(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	const existing = current?.workspaces?.[wid];
	if (!current || !existing) {
		return false;
	}

	const { [wid]: _removed, ...remaining } = current.workspaces;
	const nextActive =
		activeWorkspaceId.value === wid ? Object.keys(remaining)[0] ?? null : activeWorkspaceId.value;

	if (!canOpenLocalFolder() && !isCloudWorkspace(existing)) {
		try {
			const service = await getPipelineService();
			await service.deleteWorkspaceData(wid);
		} catch {
			// Continue removing from settings even if storage cleanup fails
		}
	}

	const saved = await saveAppSettings({
		...current,
		workspaces: remaining,
		selected_workspace: nextActive ?? undefined,
	});
	if (saved) {
		activeWorkspaceId.value = nextActive;
		if (isCloudWorkspace(existing)) {
			try {
				const cloud = await getCloudService();
				cloud.disconnect(wid);
			} catch {
				// Ignore if not initialized
			}
			try {
				const service = await getPipelineService();
				await service.deleteSecret(existing.credential_ref).catch(() => {});
			} catch {
				// Ignore if not initialized
			}
		}
	}
	return saved;
}

/** Opens a local workspace's folder in the platform's File Explorer. */
export async function openWorkspaceFolder(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const ws = settings.value?.workspaces?.[wid];
	if (!ws) {
		runner.setError(`Workspace "${wid}" not found.`);
		return false;
	}
	if (ws.type === 'cloud') {
		runner.setError('Cloud workspaces do not have a local folder.');
		return false;
	}
	const wsPath = ws.path;
	const ok = await runner.run(async () => {
		await openFolderInPlatformExplorer(wsPath);
		return true;
	});
	return ok ?? false;
}

/**
 * Converts a display name into a unique, URL/path-safe workspace ID.
 */
export function slugifyWorkspaceId(name: string, existingIds: Iterable<string> = []): string {
	const taken = new Set(existingIds);
	const base =
		name
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'workspace';
	if (!taken.has(base)) {
		return base;
	}
	let suffix = 2;
	while (taken.has(`${base}-${suffix}`)) {
		suffix += 1;
	}
	return `${base}-${suffix}`;
}

/**
 * Creates a browser-backed workspace from just a display name (deriving ID and virtual path).
 */
export async function createBrowserWorkspace(name: string, description?: string): Promise<boolean> {
	const trimmedName = name.trim();
	if (!trimmedName) {
		runner.setError('Workspace name is required.');
		return false;
	}
	const { settings } = useSettingsState();
	const existingIds = Object.keys(settings.value?.workspaces ?? {});
	const id = slugifyWorkspaceId(trimmedName, existingIds);
	return addWorkspace({
		type: 'local',
		id,
		name: trimmedName,
		path: `/${id}`,
		description,
		select: true,
	});
}

/**
 * Creates a pre-populated sample workspace so first-time users can explore categories and tasks immediately.
 */
export async function createSampleWorkspace(): Promise<boolean> {
	const { settings } = useSettingsState();
	const existingIds = Object.keys(settings.value?.workspaces ?? {});
	const id = slugifyWorkspaceId('Getting Started', existingIds);

	const created = await addWorkspace({
		type: 'local',
		id,
		name: 'Getting Started',
		path: `/${id}`,
		description: 'Sample workspace to explore Waypoint',
		select: true,
	});
	if (!created) {
		return false;
	}

	const seeded = await runner.run(async () => {
		const service = await getPipelineService();
		await service.createCategory('inbox', 'Inbox', '', { workspaceId: id });
		await service.createCategory('projects', 'Projects', '', { workspaceId: id });
		await service.createNote({
			category: 'inbox',
			text: 'Try chatting with the in-browser AI assistant on this task, or test voice input with the microphone button.',
		});
		await service.createNote({
			category: 'inbox',
			text: 'Click "Add Task" or "Add Category" on the dashboard to organize your own work.',
		});
		await service.createNote({
			category: 'projects',
			text: 'Explore App Settings anytime to switch themes, pick a different WebGPU/Whisper model, or connect a LAN cloud server.',
		});
		return true;
	});
	return seeded ?? false;
}

/** Exposes reactive workspace selection state and management actions. */
export function useWorkspaceState() {
	const { settings } = useSettingsState();
	const activeWorkspace = computed<WorkspaceConfig | null>(() => {
		const id = activeWorkspaceId.value;
		if (!id || !settings.value) {
			return null;
		}
		return settings.value.workspaces[id] ?? null;
	});

	return {
		activeWorkspaceId: readonly(activeWorkspaceId),
		activeWorkspace,
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		initializeWorkspaceSelection,
		selectWorkspace,
		addWorkspace,
		createBrowserWorkspace,
		createSampleWorkspace,
		updateWorkspace,
		removeWorkspace,
		openWorkspaceFolder,
	};
}
