<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { LocalWorkspaceConfig } from '@core/config/app-config.js';
import type { WorkspaceSyncState } from '@core/sync/SyncCoordinator.js';
import type { EnableSyncInput } from '@/state/syncState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = defineProps<{
	workspaceId: string;
	workspace: LocalWorkspaceConfig;
	syncState: WorkspaceSyncState;
	busy?: boolean;
	generatedKey?: string | null;
	errorMessage?: string | null;
}>();

const emit = defineEmits<{
	enable: [payload: EnableSyncInput];
	disable: [];
	syncNow: [];
}>();

const cloudUrl = ref('');
const remoteWorkspaceId = ref('');
const deviceId = ref('desktop');
const serverKey = ref('');
const encryptionKey = ref('');

watch(
	() => [props.workspaceId, props.workspace] as const,
	([wid, ws]) => {
		cloudUrl.value = ws.sync?.cloudUrl ?? '';
		remoteWorkspaceId.value = ws.sync?.remoteWorkspaceId ?? wid;
		deviceId.value = ws.sync?.deviceId ?? 'desktop';
		serverKey.value = '';
		encryptionKey.value = '';
	},
	{ immediate: true },
);

const isEnabled = computed(() => Boolean(props.workspace.sync?.enabled));

const statusLabel = computed(() => {
	if (!isEnabled.value) return 'Disabled';
	switch (props.syncState.status) {
		case 'syncing':
			return 'Syncing…';
		case 'offline':
			return `Offline (${props.syncState.pendingCount} pending)`;
		case 'conflict':
			return `Conflict (${props.syncState.conflicts.length})`;
		case 'error':
			return 'Error';
		case 'idle':
			return props.syncState.pendingCount > 0
				? `${props.syncState.pendingCount} pending`
				: 'Synced';
		default:
			return 'Disabled';
	}
});

const badgeVariant = computed<'default' | 'accent'>(() =>
	isEnabled.value && props.syncState.status === 'idle' ? 'accent' : 'default',
);

const lastSyncText = computed(() => {
	if (!props.syncState.lastSync) return null;
	return new Date(props.syncState.lastSync).toLocaleTimeString([], {
		hour: '2-digit',
		minute: '2-digit',
	});
});

const canSubmit = computed(
	() => cloudUrl.value.trim().length > 0 && remoteWorkspaceId.value.trim().length > 0,
);

function handleEnable(): void {
	if (!canSubmit.value) return;
	emit('enable', {
		cloudUrl: cloudUrl.value.trim(),
		remoteWorkspaceId: remoteWorkspaceId.value.trim(),
		deviceId: deviceId.value.trim() || 'desktop',
		serverKey: serverKey.value,
		encryptionKey: encryptionKey.value || undefined,
	});
}
</script>

<template>
	<UiCard padding="md" class="sync-card">
		<div class="sync-header">
			<div class="sync-title-group">
				<UiHeading :level="2" class="sync-heading">
					<AppIcon name="cloud" /> Zero-Knowledge Sync
				</UiHeading>
				<p class="sync-subtitle">
					Local-first storage stays on disk; encrypted blobs sync via your self-hosted or Tailscale
					<code>cloud-server</code>.
				</p>
			</div>
			<div class="sync-status-group">
				<UiBadge :variant="badgeVariant">{{ statusLabel }}</UiBadge>
				<span v-if="lastSyncText" class="last-sync-text">Last: {{ lastSyncText }}</span>
			</div>
		</div>

		<UiBanner
			v-if="errorMessage || syncState.errorMessage"
			variant="error"
			:message="errorMessage || syncState.errorMessage || null"
		/>

		<UiBanner
			v-if="generatedKey"
			variant="info"
			title="Save this workspace encryption key"
			:message="`Paste this key on your other devices to decrypt synced data: ${generatedKey}`"
		/>

		<UiBanner
			v-if="syncState.conflicts.length > 0"
			variant="warning"
			:message="`Concurrent offline edits detected on ${syncState.conflicts.length} item(s). Conflict copies were saved alongside your local files.`"
		/>

		<div class="sync-grid">
			<UiInput
				v-model="cloudUrl"
				label="Cloud Server URL (e.g. Tailscale HTTPS)"
				placeholder="https://my-pc.tailnet.ts.net"
				:disabled="busy"
			/>
			<UiInput
				v-model="remoteWorkspaceId"
				label="Remote Workspace ID"
				placeholder="my-workspace"
				:disabled="busy"
			/>
			<UiInput
				v-model="deviceId"
				label="Device Name"
				placeholder="laptop"
				:disabled="busy"
			/>
			<UiInput
				v-model="serverKey"
				label="Server Key"
				type="password"
				:placeholder="isEnabled ? '(unchanged)' : 'CLOUD_SERVER_KEY'"
				:disabled="busy"
			/>
			<UiInput
				v-model="encryptionKey"
				class="full-width"
				label="Encryption Key (leave blank to auto-generate, or paste from another device)"
				type="password"
				:placeholder="isEnabled ? '(stored in credential store)' : 'Auto-generate 256-bit key'"
				:disabled="busy"
			/>
		</div>

		<div class="sync-actions">
			<UiButton
				v-if="isEnabled"
				variant="secondary"
				icon="reset"
				:loading="syncState.status === 'syncing'"
				:disabled="busy"
				@click="emit('syncNow')"
			>
				Sync Now
			</UiButton>
			<div class="sync-primary-actions">
				<UiButton
					v-if="isEnabled"
					variant="ghost"
					:disabled="busy"
					@click="emit('disable')"
				>
					Disable Sync
				</UiButton>
				<UiButton
					variant="primary"
					icon="check"
					:loading="busy"
					:disabled="busy || !canSubmit"
					@click="handleEnable"
				>
					{{ isEnabled ? 'Save & Sync' : 'Enable Zero-Knowledge Sync' }}
				</UiButton>
			</div>
		</div>
	</UiCard>
</template>

<style scoped>
.sync-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.sync-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: var(--space-md);
	flex-wrap: wrap;
}

.sync-title-group {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.sync-heading {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
}

.sync-subtitle {
	margin: 0;
	font-size: 0.88rem;
	color: var(--text);
	opacity: 0.85;
}

.sync-status-group {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
}

.last-sync-text {
	font-size: 0.8rem;
	color: var(--text);
	opacity: 0.75;
}

.sync-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: var(--space-sm);
}

.full-width {
	grid-column: 1 / -1;
}

.sync-actions {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: var(--space-sm);
	flex-wrap: wrap;
}

.sync-primary-actions {
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	margin-left: auto;
}
</style>
