<script setup lang="ts">
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import AppIcon from '@/components/common/AppIcon.vue';
import SidebarCategoryItem from '@/components/sidebar/SidebarCategoryItem.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { categoryKey } from '@/state/sidebarState.js';

const props = defineProps<{
	workspaceId: string;
	workspace: WorkspaceConfig;
	cloudState?: CloudConnectionState;
	highlighted: boolean;
	highlightedCategoryKey: string | null;
	highlightedTaskKey: string | null;
	expanded: boolean;
	loading: boolean;
	categories: readonly CategoryMetadata[];
	expandedCategoryKeys: readonly string[];
	categoryInstances: Record<string, readonly InstanceSummary[]>;
	loadingCategories: Record<string, boolean>;
}>();

const emit = defineEmits<{
	toggle: [workspaceId: string];
	selectWorkspace: [workspaceId: string];
	reconnectWorkspace: [workspaceId: string];
	toggleCategory: [workspaceId: string, categoryId: string];
	selectCategory: [workspaceId: string, categoryId: string];
	selectTask: [workspaceId: string, categoryId: string, taskId: string];
}>();

function isCloudOffline(): boolean {
	return isCloudWorkspace(props.workspace) && props.cloudState?.status !== 'connected';
}

function catId(category: CategoryMetadata): string {
	return category.name ?? category.title;
}

function highlightedTaskForCategory(
	wid: string,
	cid: string,
	highlightedTaskKey: string | null,
): string | null {
	if (!highlightedTaskKey) {
		return null;
	}
	const prefix = `${wid}:${cid}:`;
	return highlightedTaskKey.startsWith(prefix) ? highlightedTaskKey.slice(prefix.length) : null;
}
</script>

<template>
	<div class="sidebar-workspace">
		<div class="workspace-row" :class="{ highlighted }">
			<UiButton
				variant="ghost"
				size="xs"
				:icon="expanded ? 'chevron-down' : 'chevron-right'"
				class="chevron-btn"
				:aria-expanded="expanded"
				:aria-label="expanded ? 'Collapse workspace' : 'Expand workspace'"
				@click="emit('toggle', workspaceId)"
			/>
			<UiButton
				variant="ghost"
				size="xs"
				align="start"
				class="workspace-select"
				:class="{ offline: isCloudOffline() }"
				@click="emit('selectWorkspace', workspaceId)"
			>
				<AppIcon
					:name="isCloudWorkspace(workspace) ? 'cloud' : expanded ? 'folder-open' : 'workspace'"
					class="folder-icon"
				/>
				<span class="workspace-name">{{ workspace.name }}</span>
				<span
					v-if="isCloudWorkspace(workspace)"
					class="cloud-dot"
					:class="cloudState?.status ?? 'disconnected'"
					:title="`Cloud: ${cloudState?.status ?? 'disconnected'}`"
				/>
			</UiButton>
		</div>

		<div v-if="expanded" class="workspace-children">
			<div v-if="isCloudOffline()" class="sidebar-offline">
				<span class="sidebar-note">
					{{ cloudState?.status === 'connecting' ? 'Connecting...' : 'Cloud offline' }}
				</span>
				<UiButton
					v-if="cloudState?.status !== 'connecting'"
					variant="ghost"
					size="xs"
					color="accent"
					label="Reconnect"
					class="reconnect-link"
					@click="emit('reconnectWorkspace', workspaceId)"
				/>
			</div>
			<p v-else-if="loading" class="sidebar-note">Loading categories...</p>
			<p v-else-if="categories.length === 0" class="sidebar-note">No categories</p>
			<SidebarCategoryItem
				v-for="cat in categories"
				v-else
				:key="catId(cat)"
				:workspace-id="workspaceId"
				:category="cat"
				:expanded="expandedCategoryKeys.includes(categoryKey(workspaceId, catId(cat)))"
				:highlighted="highlightedCategoryKey === categoryKey(workspaceId, catId(cat))"
				:highlighted-task-id="
					highlightedTaskForCategory(workspaceId, catId(cat), highlightedTaskKey)
				"
				:loading="Boolean(loadingCategories[categoryKey(workspaceId, catId(cat))])"
				:instances="categoryInstances[categoryKey(workspaceId, catId(cat))] ?? []"
				@toggle="(wid, cid) => emit('toggleCategory', wid, cid)"
				@select="(wid, cid) => emit('selectCategory', wid, cid)"
				@select-task="(wid, cid, tid) => emit('selectTask', wid, cid, tid)"
			/>
		</div>
	</div>
</template>

<style scoped>
.sidebar-workspace {
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
}

.workspace-row {
	display: flex;
	align-items: center;
	gap: 0.15rem;
	border-radius: var(--radius-md);
}

.workspace-row:hover,
.workspace-row.highlighted {
	background: var(--accent-bg);
}

.chevron-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.55rem;
	height: 2rem;
	padding: 0;
	border: none;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--text-h);
	cursor: pointer;
	flex-shrink: 0;
}

.chevron-btn:hover {
	color: var(--accent);
}

.workspace-select {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 0.5rem;
	padding: 0.45rem 0.55rem 0.45rem 0.15rem;
	border: none;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
	font-weight: 500;
	text-align: left;
	cursor: pointer;
}

.workspace-name {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chevron {
	font-size: 0.72rem;
	opacity: 0.75;
}

.folder-icon {
	font-size: 0.85rem;
	color: var(--accent);
	flex-shrink: 0;
}

.workspace-children {
	margin-left: 1.15rem;
	padding-left: 0.5rem;
	border-left: 1px solid var(--border);
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	margin-top: 0.15rem;
	margin-bottom: 0.25rem;
}

.sidebar-note {
	margin: 0.15rem 0;
	padding: 0.2rem 0.4rem;
	font-size: 0.8rem;
	opacity: 0.75;
	text-align: left;
}

.cloud-dot {
	width: 0.45rem;
	height: 0.45rem;
	border-radius: 999px;
	flex-shrink: 0;
	margin-left: auto;
	background: #9ca3af;
}

.cloud-dot.connected {
	background: #22c55e;
}

.cloud-dot.connecting {
	background: #f59e0b;
}

.cloud-dot.error {
	background: #ef4444;
}

.workspace-select.offline {
	opacity: 0.75;
}

.sidebar-offline {
	display: flex;
	align-items: center;
	gap: 0.4rem;
}

.reconnect-link {
	background: transparent;
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	color: var(--accent);
	font-size: 0.75rem;
	padding: 0.1rem 0.4rem;
	cursor: pointer;
}
</style>
