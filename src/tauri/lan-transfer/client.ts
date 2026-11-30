import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export interface LanTransferStatusEvent {
	role: 'receiver' | 'sender' | 'idle';
	phase:
		| 'idle'
		| 'waiting'
		| 'scanning'
		| 'connecting'
		| 'transferring'
		| 'receiving'
		| 'importing'
		| 'completed'
		| 'error';
	message: string;
	bytesSent: number | null;
	bytesTotal: number | null;
	peerName: string | null;
}

export interface WaitingInfo {
	port: number;
	pin: string;
	deviceName: string;
	targetWorkspaceId: string;
	targetWorkspaceName: string;
}

export interface DiscoveredDevice {
	id: string;
	deviceName: string;
	workspaceName: string;
	host: string;
	port: number;
	status: string;
}

export interface IncomingBundleEvent {
	targetWorkspaceId: string;
	senderDevice: string;
	payloadJson: string;
}

export function setLanTransferEnabled(enabled: boolean): Promise<void> {
	return invoke('lan_set_enabled', { enabled });
}

export function startLanWaiting(params: {
	targetWorkspaceId: string;
	targetWorkspaceName: string;
	deviceName?: string;
}): Promise<WaitingInfo> {
	return invoke<WaitingInfo>('lan_start_waiting', params);
}

export function stopLanWaiting(): Promise<void> {
	return invoke('lan_stop_waiting');
}

export function scanLanDevices(timeoutMs?: number): Promise<DiscoveredDevice[]> {
	return invoke<DiscoveredDevice[]>('lan_scan_devices', { timeoutMs });
}

export function sendLanBundle(params: {
	host: string;
	port: number;
	pin: string;
	senderDevice?: string;
	payloadJson: string;
}): Promise<void> {
	return invoke('lan_send_bundle', params);
}

export function reportLanImportResult(params: {
	success: boolean;
	message: string;
	peerName?: string;
}): Promise<void> {
	return invoke('lan_report_import_result', params);
}

export function onLanTransferStatus(
	handler: (event: LanTransferStatusEvent) => void,
): Promise<UnlistenFn> {
	return listen<LanTransferStatusEvent>('lan-transfer://status', (e) => handler(e.payload));
}

export function onLanDeviceFound(
	handler: (device: DiscoveredDevice) => void,
): Promise<UnlistenFn> {
	return listen<DiscoveredDevice>('lan-transfer://device-found', (e) => handler(e.payload));
}

export function onLanIncomingBundle(
	handler: (bundle: IncomingBundleEvent) => void,
): Promise<UnlistenFn> {
	return listen<IncomingBundleEvent>('lan-transfer://incoming-bundle', (e) => handler(e.payload));
}
