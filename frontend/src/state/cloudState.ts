import { reactive, readonly } from 'vue';
import type {
	CloudConnectionState,
	CloudDalChangeEvent,
} from '@core/cloud/CloudConnectionManager.js';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import { CachedPipelineService } from '@core/service/cached-pipeline-service.js';
import { getCloudService, getPipelineService } from '@/services/tauriApp.js';
import { useSettingsState } from '@/state/settingsState.js';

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

const cloudStates = reactive<Record<string, CloudConnectionState>>({});
let listenersInitialized = false;
let unsubscribeStatus: (() => void) | null = null;
let unsubscribeChanges: (() => void) | null = null;

/**
 * Initializes reactive listeners for `CloudConnectionManager` status and remote change events.
 */
export async function initCloudListeners(
	onRemoteChange?: (event: CloudDalChangeEvent) => void,
): Promise<void> {
	if (listenersInitialized) {
		return;
	}
	listenersInitialized = true;
	try {
		const cloud = await getCloudService();
		const { settings } = useSettingsState();
		if (settings.value) {
			for (const [id, ws] of Object.entries(settings.value.workspaces)) {
				if (isCloudWorkspace(ws)) {
					cloudStates[id] = cloud.getState(id);
				}
			}
		}

		unsubscribeStatus?.();
		unsubscribeStatus = cloud.onStatusChange((workspaceId, state) => {
			cloudStates[workspaceId] = { ...state };
		});

		unsubscribeChanges?.();
		unsubscribeChanges = cloud.onDalChanged((event) => {
			void clearWorkspaceCache(event.workspaceId);
			onRemoteChange?.(event);
		});
	} catch {
		listenersInitialized = false;
	}
}

/**
 * Attempts to reconnect a configured cloud workspace via WebSocket.
 */
export async function reconnectCloudWorkspace(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const ws = settings.value?.workspaces?.[wid];
	if (!ws || !isCloudWorkspace(ws)) {
		return false;
	}
	try {
		const cloud = await getCloudService();
		cloudStates[wid] = { status: 'connecting', lastSync: cloudStates[wid]?.lastSync ?? null };
		await cloud.connect(wid, ws);
		await clearWorkspaceCache(wid);
		cloudStates[wid] = cloud.getState(wid);
		return true;
	} catch (err) {
		cloudStates[wid] = {
			status: 'error',
			lastSync: cloudStates[wid]?.lastSync ?? null,
			errorMessage: err instanceof Error ? err.message : 'Failed to connect.',
		};
		return false;
	}
}

/**
 * Returns `true` for local workspaces, or for cloud workspaces only when `status === 'connected'`.
 */
export function isWorkspaceUsable(wid: string, ws: WorkspaceConfig | null | undefined): boolean {
	if (!ws) {
		return false;
	}
	if (!isCloudWorkspace(ws)) {
		return true;
	}
	return cloudStates[wid]?.status === 'connected';
}

/**
 * Tests connectivity and authentication against a cloud server without saving or provisioning.
 */
export async function testCloudConnection(
	cloudUrl: string,
	serverKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
	try {
		const cloud = await getCloudService();
		await cloud.testConnection(cloudUrl, serverKey);
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : 'Connection test failed.',
		};
	}
}

export function useCloudState() {
	return {
		cloudStates: readonly(cloudStates),
		initCloudListeners,
		reconnectCloudWorkspace,
		testCloudConnection,
		isWorkspaceUsable,
	};
}
