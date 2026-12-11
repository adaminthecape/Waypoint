<script setup lang="ts">
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import { canOpenLocalFolder } from '@/services/platform.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

defineProps<{
	workspaces: Record<string, WorkspaceConfig>;
	activeWorkspaceId: string | null;
	cloudStates?: Record<string, CloudConnectionState>;
	loading: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	configure: [id: string];
	remove: [id: string];
	reconnect: [id: string];
	importWorkspace: [];
}>();

const supportsLocalFolder = canOpenLocalFolder();

function statusLabel(state?: CloudConnectionState): string {
	switch (state?.status) {
		case 'connected':
			return 'Connected';
		case 'connecting':
			return 'Connecting...';
		case 'error':
			return 'Error';
		default:
			return 'Disconnected';
	}
}
</script>

<template>
	<UiCard padding="md">
		<section class="workspace-list" aria-labelledby="workspaces-heading">
			<div class="list-header">
				<UiHeading id="workspaces-heading" :level="2">Workspaces</UiHeading>
				<UiButton
					size="sm"
					variant="secondary"
					icon="folder-open"
					:disabled="loading"
					@click="emit('importWorkspace')"
				>
					Import (.json)
				</UiButton>
			</div>

			<p v-if="Object.keys(workspaces).length === 0" class="empty-note">
				{{
					supportsLocalFolder
						? 'No workspaces configured yet. Add one below to connect a folder or cloud server.'
						: 'No workspaces yet. Create a browser workspace, import a .json export, or connect a self-hosted LAN server below.'
				}}
			</p>

			<ul v-else class="items">
				<li
					v-for="(ws, id) in workspaces"
					:key="id"
					class="workspace-item"
					:class="{ active: id === activeWorkspaceId }"
				>
					<div class="workspace-info">
						<div class="workspace-title">
							<AppIcon
								:name="isCloudWorkspace(ws) ? 'cloud' : 'workspace'"
								class="source-icon"
								:title="isCloudWorkspace(ws) ? 'Cloud workspace' : 'Local workspace'"
							/>
							<strong>{{ ws.name }}</strong>
							<code>{{ id }}</code>
							<UiBadge v-if="id === activeWorkspaceId" variant="accent">Active</UiBadge>
							<UiBadge
								v-if="isCloudWorkspace(ws)"
								:variant="cloudStates?.[String(id)]?.status === 'connected' ? 'accent' : 'default'"
							>
								{{ statusLabel(cloudStates?.[String(id)]) }}
							</UiBadge>
						</div>

						<p v-if="isCloudWorkspace(ws)" class="workspace-path">
							{{ ws.cloudUrl }} ({{ ws.remoteWorkspaceId }})
						</p>
						<p v-else-if="supportsLocalFolder" class="workspace-path">{{ ws.path }}</p>
						<p v-else class="workspace-path">Stored in browser</p>

						<p
							v-if="isCloudWorkspace(ws) && cloudStates?.[String(id)]?.errorMessage"
							class="workspace-error"
						>
							{{ cloudStates[String(id)].errorMessage }}
						</p>
						<p v-if="ws.description" class="workspace-desc">{{ ws.description }}</p>
					</div>

					<div class="workspace-actions">
						<UiButton
							v-if="isCloudWorkspace(ws) && cloudStates?.[String(id)]?.status !== 'connected'"
							size="sm"
							variant="secondary"
							icon="reset"
							:disabled="loading || cloudStates?.[String(id)]?.status === 'connecting'"
							@click="emit('reconnect', String(id))"
						>
							Reconnect
						</UiButton>
						<UiButton
							size="sm"
							variant="secondary"
							:disabled="loading || id === activeWorkspaceId"
							@click="emit('select', String(id))"
						>
							{{ id === activeWorkspaceId ? 'Selected' : 'Select' }}
						</UiButton>
						<UiButton
							size="sm"
							variant="secondary"
							:disabled="loading"
							@click="emit('configure', String(id))"
						>
							Configure
						</UiButton>
						<UiButton
							size="sm"
							variant="danger"
							icon="trash"
							:disabled="loading"
							@click="emit('remove', String(id))"
						>
							{{ !supportsLocalFolder && !isCloudWorkspace(ws) ? 'Delete' : 'Remove' }}
						</UiButton>
					</div>
				</li>
			</ul>
		</section>
	</UiCard>
</template>

<style scoped>
.workspace-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	text-align: left;
}

.list-header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.empty-note {
	margin: 0;
	color: var(--text);
	font-size: 0.9rem;
}

.items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.workspace-item {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
}

.workspace-item.active {
	border-color: var(--accent-border);
}

.workspace-info {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	flex: 1 1 200px;
	min-width: 0;
}

.workspace-title {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.45rem;
	color: var(--text-h);
}

.source-icon {
	color: var(--accent);
}

.workspace-title code {
	font-family: var(--mono);
	font-size: 0.8rem;
	color: var(--text);
	background: var(--code-bg);
	padding: 0.1rem 0.4rem;
	border-radius: var(--radius-sm);
	overflow-wrap: anywhere;
}

.workspace-path,
.workspace-desc,
.workspace-error {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
	word-break: break-all;
}

.workspace-error {
	color: #f87171;
}

.workspace-actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}
</style>
