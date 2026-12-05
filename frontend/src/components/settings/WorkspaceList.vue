<script setup lang="ts">
import type { WorkspaceConfig } from '@core/config/app-config.js';

defineProps<{
	workspaces: Record<string, WorkspaceConfig>;
	activeWorkspaceId: string | null;
	loading: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	configure: [id: string];
	remove: [id: string];
}>();
</script>

<template>
	<section class="workspace-list" aria-labelledby="workspaces-heading">
		<h2 id="workspaces-heading">Workspaces</h2>

		<p v-if="Object.keys(workspaces).length === 0" class="empty-note">
			No workspaces configured yet. Add one below to connect a folder.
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
						<strong>{{ ws.name }}</strong>
						<code>{{ id }}</code>
						<span v-if="id === activeWorkspaceId" class="active-badge">Active</span>
					</div>
					<p class="workspace-path">{{ ws.path }}</p>
					<p v-if="ws.description" class="workspace-desc">{{ ws.description }}</p>
				</div>

				<div class="workspace-actions">
					<button
						type="button"
						class="btn-select"
						:disabled="loading || id === activeWorkspaceId"
						@click="emit('select', id)"
					>
						{{ id === activeWorkspaceId ? 'Selected' : 'Select' }}
					</button>
					<button
						type="button"
						class="btn-configure"
						:disabled="loading"
						@click="emit('configure', id)"
					>
						Configure
					</button>
					<button
						type="button"
						class="btn-remove"
						:disabled="loading"
						@click="emit('remove', id)"
					>
						Remove
					</button>
				</div>
			</li>
		</ul>
	</section>
</template>

<style scoped>
.workspace-list {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	text-align: left;
}

.workspace-list h2 {
	margin: 0;
	font-size: 1.1rem;
}

.empty-note {
	margin: 0;
	font-size: 0.9rem;
}

.items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
}

.workspace-item {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 1rem;
	padding: 0.85rem 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.workspace-item.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.workspace-info {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	min-width: 0;
}

.workspace-title {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.5rem;
	color: var(--text-h);
}

.active-badge {
	font-size: 0.75rem;
	font-weight: 600;
	padding: 0.1rem 0.45rem;
	border-radius: var(--radius-pill);
	background: var(--accent);
	color: var(--bg);
}

.workspace-path {
	font-family: var(--mono);
	font-size: 0.85rem;
	word-break: break-all;
}

.workspace-desc {
	font-size: 0.85rem;
}

.workspace-actions {
	display: flex;
	gap: 0.5rem;
	flex-shrink: 0;
}

button {
	padding: 0.4rem 0.75rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	cursor: pointer;
	font: inherit;
	font-size: 0.85rem;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}

.btn-select {
	border-color: var(--accent-border);
}
</style>
