<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { DiscoveredDevice } from '@tauri/lan-transfer/client.js';
import type { ConflictStrategy } from '@core/lan-transfer/index.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import { useAppState } from '@/state/appState.js';
import { useLanTransferState } from '@/state/lanTransferState.js';

const emit = defineEmits<{
	back: [];
}>();

const { state: appState, initializeAppState } = useAppState();
const {
	enabled,
	status,
	waitingInfo,
	discoveredDevices,
	scanning,
	transferring,
	conflictStrategy,
	lastImportResult,
	lastImportedWorkspaceId,
	error,
	startWaiting,
	stopWaiting,
	scanDevices,
	sendWorkspace,
	openImportedWorkspace,
	setConflictStrategy,
	clearError,
} = useLanTransferState();

const mode = ref<'receive' | 'send'>('receive');
const targetWorkspaceId = ref<string>('');
const sourceWorkspaceId = ref<string>('');
const deviceName = ref<string>('');
const selectedDevice = ref<DiscoveredDevice | null>(null);
const pairingPin = ref<string>('');
const manualHost = ref<string>('');
const manualPort = ref<string>('');

const workspaceEntries = computed(() => Object.entries(appState.settings?.workspaces ?? {}));

watch(
	workspaceEntries,
	(entries) => {
		if (entries.length === 0) return;
		const fallback = appState.activeWorkspaceId ?? entries[0][0];
		if (!targetWorkspaceId.value) targetWorkspaceId.value = fallback;
		if (!sourceWorkspaceId.value) sourceWorkspaceId.value = fallback;
	},
	{ immediate: true },
);

onMounted(() => {
	if (!appState.initialized) {
		void initializeAppState();
	}
});

const progressPercent = computed<number | null>(() => {
	if (!status.value.bytesTotal || status.value.bytesTotal <= 0) {
		return null;
	}
	const sent = status.value.bytesSent ?? 0;
	return Math.min(100, Math.round((sent / status.value.bytesTotal) * 100));
});

async function handleStartWaiting(): Promise<void> {
	const ws = appState.settings?.workspaces?.[targetWorkspaceId.value];
	if (!ws) return;
	await startWaiting(targetWorkspaceId.value, ws.name, deviceName.value || undefined);
}

function handleConflictChange(event: Event): void {
	const value = (event.target as HTMLSelectElement).value as ConflictStrategy;
	setConflictStrategy(value);
}

function handleSelectDevice(device: DiscoveredDevice): void {
	selectedDevice.value = device;
	manualHost.value = device.host;
	manualPort.value = String(device.port);
	clearError();
}

async function handleSend(): Promise<void> {
	if (!sourceWorkspaceId.value) return;
	const target = selectedDevice.value
		? { host: selectedDevice.value.host, port: selectedDevice.value.port }
		: { host: manualHost.value.trim(), port: Number(manualPort.value) };

	if (!target.host || !Number.isFinite(target.port) || target.port <= 0) {
		return;
	}

	await sendWorkspace(
		sourceWorkspaceId.value,
		target,
		pairingPin.value,
		deviceName.value || undefined,
	);
}

async function handleOpenImported(): Promise<void> {
	await openImportedWorkspace();
	emit('back');
}
</script>

<template>
	<main class="mx-auto flex w-full max-w-4xl flex-col gap-5 p-6 text-left">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="m-0 flex items-center gap-2 text-2xl font-bold text-heading">
					<AppIcon name="wifi" />
					<span>LAN Workspace Transfer</span>
				</h1>
				<p class="mt-1 text-sm text-text">
					One-shot local network transfer between two devices running Agent Pipeline.
				</p>
			</div>
			<button
				type="button"
				class="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-heading hover:border-accent-border cursor-pointer"
				@click="emit('back')"
			>
				<AppIcon name="arrow-left" />
				<span>Back to Dashboard</span>
			</button>
		</header>

		<ErrorBanner :message="error" />

		<section
			v-if="!enabled"
			class="rounded-lg border border-border bg-surface p-5 text-sm text-text"
		>
			LAN Workspace Transfer is currently disabled. Enable it in <strong>Settings</strong> to
			receive or send workspaces over your local network.
		</section>

		<template v-else>
			<!-- Real-time Status Banner -->
			<section class="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex items-center gap-2">
						<span class="text-xs font-semibold uppercase tracking-wide text-text">Status:</span>
						<span class="rounded bg-bg px-2 py-0.5 text-xs font-semibold text-heading border border-border">
							{{ status.phase }}
						</span>
					</div>
					<span v-if="status.peerName" class="text-xs text-text">
						Peer: <strong class="text-heading">{{ status.peerName }}</strong>
					</span>
				</div>
				<p class="m-0 text-sm text-heading">{{ status.message }}</p>
				<div v-if="progressPercent !== null" class="h-2 w-full overflow-hidden rounded bg-bg border border-border">
					<div
						class="h-full bg-accent transition-all duration-150"
						:style="{ width: `${progressPercent}%` }"
					/>
				</div>
			</section>

			<!-- Mode Switcher -->
			<div class="flex gap-2">
				<button
					type="button"
					class="rounded-md border px-4 py-2 text-sm font-medium cursor-pointer"
					:class="
						mode === 'receive'
							? 'border-accent-border bg-accent-bg text-heading'
							: 'border-border bg-bg text-text hover:border-accent-border'
					"
					@click="mode = 'receive'"
				>
					Receive on This Device
				</button>
				<button
					type="button"
					class="rounded-md border px-4 py-2 text-sm font-medium cursor-pointer"
					:class="
						mode === 'send'
							? 'border-accent-border bg-accent-bg text-heading'
							: 'border-border bg-bg text-text hover:border-accent-border'
					"
					@click="mode = 'send'"
				>
					Send to Another Device
				</button>
			</div>

			<!-- RECEIVE MODE (Device A) -->
			<section
				v-if="mode === 'receive'"
				class="flex flex-col gap-4 rounded-lg border border-border p-5"
			>
				<h2 class="m-0 text-lg font-semibold text-heading">Receive Workspace</h2>

				<div class="grid gap-4 sm:grid-cols-2">
					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">Target Workspace</span>
						<select
							v-model="targetWorkspaceId"
							:disabled="Boolean(waitingInfo)"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
						>
							<option v-for="[id, ws] in workspaceEntries" :key="id" :value="id">
								{{ ws.name }} ({{ id }})
							</option>
						</select>
					</label>

					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">If Category/Task Exists</span>
						<select
							:value="conflictStrategy"
							:disabled="Boolean(waitingInfo)"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
							@change="handleConflictChange"
						>
							<option value="skip">Skip existing items (safe)</option>
							<option value="overwrite">Overwrite existing items</option>
						</select>
					</label>
				</div>

				<label class="flex flex-col gap-1 text-sm">
					<span class="font-medium text-heading">Device Name (optional)</span>
					<input
						v-model="deviceName"
						type="text"
						placeholder="e.g. Desktop PC"
						:disabled="Boolean(waitingInfo)"
						class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
					/>
				</label>

				<div class="flex flex-wrap items-center gap-3">
					<button
						v-if="!waitingInfo"
						type="button"
						:disabled="!targetWorkspaceId"
						class="rounded-md border border-accent-border bg-accent px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
						@click="handleStartWaiting"
					>
						Set Status to Waiting
					</button>
					<button
						v-else
						type="button"
						class="rounded-md border border-border bg-bg px-4 py-2 text-sm font-medium text-heading hover:border-accent-border cursor-pointer"
						@click="stopWaiting"
					>
						Stop Waiting
					</button>
				</div>

				<div
					v-if="waitingInfo"
					class="flex flex-col gap-2 rounded-md border border-accent-border bg-accent-bg p-4"
				>
					<p class="m-0 text-sm text-heading">
						Advertising as <strong>{{ waitingInfo.deviceName }}</strong> on port
						<strong>{{ waitingInfo.port }}</strong> for workspace
						<strong>{{ waitingInfo.targetWorkspaceName }}</strong>.
					</p>
					<div class="flex items-center gap-3">
						<span class="text-sm text-text">One-Time Pairing PIN:</span>
						<code class="rounded bg-bg px-3 py-1 text-xl font-bold tracking-widest text-heading border border-border">
							{{ waitingInfo.pin }}
						</code>
					</div>
				</div>

				<div
					v-if="lastImportResult"
					class="flex flex-col gap-2 rounded-md border border-border bg-surface p-4"
				>
					<p class="m-0 text-sm font-semibold text-heading">
						Import Complete: {{ lastImportResult.categoriesImported }} categories,
						{{ lastImportResult.instancesImported }} tasks imported
						({{ lastImportResult.instancesSkipped }} skipped).
					</p>
					<ul v-if="lastImportResult.conflicts.length > 0" class="m-0 pl-5 text-xs text-text">
						<li v-for="(note, idx) in lastImportResult.conflicts.slice(0, 10)" :key="idx">
							{{ note }}
						</li>
					</ul>
					<div v-if="lastImportedWorkspaceId" class="pt-1">
						<button
							type="button"
							class="rounded-md border border-accent-border bg-accent px-3 py-1.5 text-sm font-medium text-white cursor-pointer"
							@click="handleOpenImported"
						>
							Open Imported Workspace
						</button>
					</div>
				</div>
			</section>

			<!-- SEND MODE (Device B) -->
			<section
				v-else
				class="flex flex-col gap-4 rounded-lg border border-border p-5"
			>
				<h2 class="m-0 text-lg font-semibold text-heading">Send Workspace</h2>

				<div class="grid gap-4 sm:grid-cols-2">
					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">Source Workspace to Send</span>
						<select
							v-model="sourceWorkspaceId"
							:disabled="transferring"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
						>
							<option v-for="[id, ws] in workspaceEntries" :key="id" :value="id">
								{{ ws.name }} ({{ id }})
							</option>
						</select>
					</label>

					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">This Device Name (optional)</span>
						<input
							v-model="deviceName"
							type="text"
							placeholder="e.g. Android Phone"
							:disabled="transferring"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
						/>
					</label>
				</div>

				<div class="flex items-center gap-3">
					<button
						type="button"
						:disabled="scanning || transferring"
						class="rounded-md border border-accent-border bg-accent-bg px-4 py-2 text-sm font-medium text-heading cursor-pointer disabled:opacity-50"
						@click="scanDevices"
					>
						{{ scanning ? 'Scanning LAN...' : 'Scan for Waiting Devices' }}
					</button>
				</div>

				<div v-if="discoveredDevices.length > 0" class="flex flex-col gap-2">
					<span class="text-xs font-semibold uppercase tracking-wide text-text">
						Discovered Devices (tap to select)
					</span>
					<button
						v-for="dev in discoveredDevices"
						:key="dev.id"
						type="button"
						class="flex items-center justify-between rounded-md border p-3 text-left cursor-pointer"
						:class="
							selectedDevice?.id === dev.id
								? 'border-accent-border bg-accent-bg'
								: 'border-border bg-bg hover:border-accent-border'
						"
						@click="handleSelectDevice(dev)"
					>
						<div>
							<div class="font-semibold text-heading">{{ dev.deviceName }}</div>
							<div class="text-xs text-text">
								Target: {{ dev.workspaceName }} • {{ dev.host }}:{{ dev.port }}
							</div>
						</div>
						<span class="rounded border border-border bg-surface px-2 py-0.5 text-xs text-heading">
							{{ dev.status }}
						</span>
					</button>
				</div>

				<div class="grid gap-4 sm:grid-cols-3">
					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">Target Host / IP</span>
						<input
							v-model="manualHost"
							type="text"
							placeholder="192.168.1.42"
							:disabled="transferring"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
						/>
					</label>

					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">Port</span>
						<input
							v-model="manualPort"
							type="number"
							placeholder="12345"
							:disabled="transferring"
							class="rounded-md border border-border bg-bg px-3 py-2 text-heading"
						/>
					</label>

					<label class="flex flex-col gap-1 text-sm">
						<span class="font-medium text-heading">6-Digit Pairing PIN</span>
						<input
							v-model="pairingPin"
							type="text"
							inputmode="numeric"
							maxlength="6"
							placeholder="123456"
							:disabled="transferring"
							class="rounded-md border border-border bg-bg px-3 py-2 font-mono tracking-widest text-heading"
						/>
					</label>
				</div>

				<div>
					<button
						type="button"
						:disabled="transferring || !sourceWorkspaceId || !manualHost.trim() || !manualPort || pairingPin.trim().length !== 6"
						class="rounded-md border border-accent-border bg-accent px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
						@click="handleSend"
					>
						{{ transferring ? 'Transferring...' : 'Start Transfer' }}
					</button>
				</div>
			</section>
		</template>
	</main>
</template>
