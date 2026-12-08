import { computed, readonly, ref, watch } from 'vue';
import type {
	ConflictStrategy,
	ImportBundleResult,
} from '@core/lan-transfer/index.js';
import {
	onLanDeviceFound,
	onLanIncomingBundle,
	onLanTransferStatus,
	reportLanImportResult,
	scanLanDevices,
	sendLanBundle,
	setLanTransferEnabled,
	startLanWaiting,
	stopLanWaiting,
	type DiscoveredDevice,
	type LanTransferStatusEvent,
	type WaitingInfo,
} from '@tauri/lan-transfer/client.js';
import { getPipelineService } from '@/services/tauriApp.js';

export type { DiscoveredDevice };
import { loadAppSettings, saveAppSettings, useSettingsState } from '@/state/settingsState.js';
import { refreshCategories } from '@/state/categoryState.js';
import { loadDashboard } from '@/state/dashboardState.js';
import { selectWorkspace } from '@/state/appState.js';

const DEFAULT_STATUS: LanTransferStatusEvent = {
	role: 'idle',
	phase: 'idle',
	message: 'Ready',
	bytesSent: null,
	bytesTotal: null,
	peerName: null,
};

const status = ref<LanTransferStatusEvent>({ ...DEFAULT_STATUS });
const waitingInfo = ref<WaitingInfo | null>(null);
const discoveredDevices = ref<DiscoveredDevice[]>([]);
const scanning = ref(false);
const transferring = ref(false);
const conflictStrategy = ref<ConflictStrategy>('skip');
const lastImportResult = ref<ImportBundleResult | null>(null);
const lastImportedWorkspaceId = ref<string | null>(null);
const error = ref<string | null>(null);

let listenersInitialized = false;

async function ensureListeners(): Promise<void> {
	if (listenersInitialized) {
		return;
	}
	listenersInitialized = true;

	await onLanTransferStatus((evt) => {
		status.value = evt;
		if (evt.phase === 'idle') {
			waitingInfo.value = null;
		}
		if (evt.phase === 'error') {
			error.value = evt.message;
		}
	});

	await onLanDeviceFound((device) => {
		const idx = discoveredDevices.value.findIndex((d) => d.id === device.id);
		if (idx >= 0) {
			discoveredDevices.value[idx] = device;
		} else {
			discoveredDevices.value = [...discoveredDevices.value, device];
		}
	});

	await onLanIncomingBundle(async (incoming) => {
		try {
			const service = await getPipelineService();
			const parsed = JSON.parse(incoming.payloadJson);
			const result = await service.importWorkspaceBundle(
				incoming.targetWorkspaceId,
				parsed,
				conflictStrategy.value,
			);
			lastImportResult.value = result;
			lastImportedWorkspaceId.value = incoming.targetWorkspaceId;

			await refreshCategories();
			await loadDashboard();

			await reportLanImportResult({
				success: true,
				message: `Imported ${result.categoriesImported} categories, ${result.instancesImported} tasks (${result.instancesSkipped} skipped).`,
				peerName: incoming.senderDevice,
			});
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			error.value = msg;
			await reportLanImportResult({
				success: false,
				message: `Import failed: ${msg}`,
				peerName: incoming.senderDevice,
			});
		}
	});
}

export function useLanTransferState() {
	const { settings } = useSettingsState();

	const enabled = computed(() => Boolean(settings.value?.lan_transfer_enabled));

	watch(
		enabled,
		(isEnabled) => {
			void setLanTransferEnabled(isEnabled).catch(() => {});
			if (isEnabled) {
				void ensureListeners();
			} else {
				waitingInfo.value = null;
				discoveredDevices.value = [];
				status.value = { ...DEFAULT_STATUS };
			}
		},
		{ immediate: true },
	);

	async function toggleEnabled(nextEnabled: boolean): Promise<boolean> {
		error.value = null;
		const current = settings.value ?? (await loadAppSettings());
		if (!current) {
			error.value = 'Settings could not be loaded.';
			return false;
		}
		const ok = await saveAppSettings({
			...current,
			lan_transfer_enabled: nextEnabled,
		});
		if (ok) {
			await setLanTransferEnabled(nextEnabled);
			if (nextEnabled) {
				await ensureListeners();
			}
		}
		return ok;
	}

	async function startWaiting(
		targetWorkspaceId: string,
		targetWorkspaceName: string,
		deviceName?: string,
	): Promise<void> {
		error.value = null;
		lastImportResult.value = null;
		await ensureListeners();
		await setLanTransferEnabled(true);
		waitingInfo.value = await startLanWaiting({
			targetWorkspaceId,
			targetWorkspaceName,
			deviceName,
		});
	}

	async function stopWaiting(): Promise<void> {
		error.value = null;
		await stopLanWaiting();
		waitingInfo.value = null;
	}

	async function scanDevices(): Promise<void> {
		error.value = null;
		discoveredDevices.value = [];
		scanning.value = true;
		try {
			await ensureListeners();
			await setLanTransferEnabled(true);
			const results = await scanLanDevices(2500);
			discoveredDevices.value = results;
		} catch (err) {
			error.value = err instanceof Error ? err.message : String(err);
		} finally {
			scanning.value = false;
		}
	}

	async function sendWorkspace(
		sourceWorkspaceId: string,
		device: Pick<DiscoveredDevice, 'host' | 'port'>,
		pin: string,
		senderDevice?: string,
	): Promise<boolean> {
		error.value = null;
		transferring.value = true;
		try {
			await ensureListeners();
			await setLanTransferEnabled(true);
			const service = await getPipelineService();
			const bundle = await service.exportWorkspaceBundle(sourceWorkspaceId);
			const payloadJson = JSON.stringify(bundle);
			await sendLanBundle({
				host: device.host,
				port: device.port,
				pin,
				senderDevice,
				payloadJson,
			});
			return true;
		} catch (err) {
			error.value = err instanceof Error ? err.message : String(err);
			return false;
		} finally {
			transferring.value = false;
		}
	}

	async function openImportedWorkspace(): Promise<void> {
		if (!lastImportedWorkspaceId.value) {
			return;
		}
		await selectWorkspace(lastImportedWorkspaceId.value);
		await loadDashboard();
	}

	function setConflictStrategy(next: ConflictStrategy): void {
		conflictStrategy.value = next;
	}

	function clearError(): void {
		error.value = null;
	}

	return {
		enabled,
		status: readonly(status),
		waitingInfo: readonly(waitingInfo),
		discoveredDevices: readonly(discoveredDevices),
		scanning: readonly(scanning),
		transferring: readonly(transferring),
		conflictStrategy: readonly(conflictStrategy),
		lastImportResult: readonly(lastImportResult),
		lastImportedWorkspaceId: readonly(lastImportedWorkspaceId),
		error: readonly(error),
		toggleEnabled,
		startWaiting,
		stopWaiting,
		scanDevices,
		sendWorkspace,
		openImportedWorkspace,
		setConflictStrategy,
		clearError,
	};
}
