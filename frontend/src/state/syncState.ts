import { reactive, readonly } from 'vue';
import type { LocalWorkspaceConfig } from '@core/config/app-config.js';
import { CachedPipelineService } from '@core/service/cached-pipeline-service.js';
import type { WorkspaceSyncState } from '@core/sync/SyncCoordinator.js';
import type { SyncRunResult } from '@core/sync/SyncEngine.js';
import { getAiRuntimeService, getPipelineService, getSyncService } from '@/services/tauriApp.js';
import { useAppState } from '@/state/appState.js';
import { useSettingsState } from '@/state/settingsState.js';

export interface EnableSyncInput {
	cloudUrl: string;
	remoteWorkspaceId: string;
	serverKey: string;
	deviceId: string;
	encryptionKey?: string;
}

const syncStates = reactive<Record<string, WorkspaceSyncState>>({});
let listenersInitialized = false;
let unsubscribeState: (() => void) | null = null;
let unsubscribeRemote: (() => void) | null = null;

async function clearWorkspaceCache(wid: string): Promise<void> {
	try {
		const service = await getPipelineService();
		if (service instanceof CachedPipelineService) {
			service.clearCache(wid);
		}
	} catch {
		// Ignore if service is not yet initialized.
	}
}

export async function initSyncListeners(): Promise<void> {
	if (listenersInitialized) {
		return;
	}
	listenersInitialized = true;
	try {
		const sync = await getSyncService();
		const { settings } = useSettingsState();
		if (settings.value) {
			for (const [id, ws] of Object.entries(settings.value.workspaces)) {
				if (ws.type !== 'cloud' && ws.sync?.enabled) {
					syncStates[id] = sync.getState(id);
				}
			}
		}

		unsubscribeState?.();
		unsubscribeState = sync.onStateChange((workspaceId, state) => {
			syncStates[workspaceId] = { ...state };
		});

		unsubscribeRemote?.();
		unsubscribeRemote = sync.onRemoteSynced((workspaceId) => {
			void clearWorkspaceCache(workspaceId);
		});
	} catch {
		listenersInitialized = false;
	}
}

export function getWorkspaceSyncState(workspaceId: string): WorkspaceSyncState {
	return (
		syncStates[workspaceId] ?? {
			status: 'disabled',
			lastSync: null,
			pendingCount: 0,
			conflicts: [],
		}
	);
}

export async function syncWorkspaceNow(workspaceId: string): Promise<SyncRunResult | null> {
	await initSyncListeners();
	const sync = await getSyncService();
	const result = await sync.syncWorkspace(workspaceId);
	syncStates[workspaceId] = sync.getState(workspaceId);
	return result;
}

export async function enableWorkspaceSync(
	workspaceId: string,
	input: EnableSyncInput,
): Promise<{ generatedKey?: string }> {
	await initSyncListeners();
	const { settings } = useSettingsState();
	const { updateWorkspace } = useAppState();
	const ws = settings.value?.workspaces?.[workspaceId];
	if (!ws || ws.type === 'cloud') {
		throw new Error('Zero-knowledge sync is only supported on local workspaces.');
	}
	const localWs = ws as LocalWorkspaceConfig;

	const credentialRef = `SYNC_SERVER_KEY_${workspaceId.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}`;
	const encryptionKeyRef = `SYNC_ENC_KEY_${workspaceId.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}`;

	const runtime = await getAiRuntimeService();
	if (input.serverKey.trim()) {
		await runtime.setSecret(credentialRef, input.serverKey.trim());
	}

	const sync = await getSyncService();
	let generatedKey: string | undefined;
	if (input.encryptionKey && input.encryptionKey.trim()) {
		await sync.importAndStoreKey(encryptionKeyRef, input.encryptionKey.trim());
	} else {
		const hasExisting = await runtime.hasSecret(encryptionKeyRef);
		if (!hasExisting) {
			generatedKey = await sync.generateAndStoreKey(encryptionKeyRef);
		}
	}

	await updateWorkspace(workspaceId, {
		...localWs,
		sync: {
			enabled: true,
			cloudUrl: input.cloudUrl.trim().replace(/\/+$/, ''),
			remoteWorkspaceId: input.remoteWorkspaceId.trim(),
			credential_ref: credentialRef,
			encryption_key_ref: encryptionKeyRef,
			deviceId: input.deviceId.trim() || 'desktop',
		},
	});

	await syncWorkspaceNow(workspaceId);
	return { generatedKey };
}

export async function disableWorkspaceSync(workspaceId: string): Promise<void> {
	const { settings } = useSettingsState();
	const { updateWorkspace } = useAppState();
	const ws = settings.value?.workspaces?.[workspaceId];
	if (!ws || ws.type === 'cloud' || !ws.sync) {
		return;
	}
	const localWs = ws as LocalWorkspaceConfig;
	await updateWorkspace(workspaceId, {
		...localWs,
		sync: {
			...localWs.sync!,
			enabled: false,
		},
	});
	syncStates[workspaceId] = {
		status: 'disabled',
		lastSync: null,
		pendingCount: 0,
		conflicts: [],
	};
}

export function useSyncState() {
	return {
		syncStates: readonly(syncStates),
		initSyncListeners,
		getWorkspaceSyncState,
		syncWorkspaceNow,
		enableWorkspaceSync,
		disableWorkspaceSync,
	};
}
