<script setup lang="ts">
import { computed } from 'vue';
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import { isCloudWorkspace, type Integration, type WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import type { ModelLoadStatus } from '@core/llm/local/model-load.js';
import type { ActiveView } from '@/state/navigationState.js';
import { APP_META } from '@/config/appMeta.js';
import { formatTimerDisplay } from '@/state/focusState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import SidebarAiPicker from '@/components/sidebar/SidebarAiPicker.vue';
import SidebarCategoryItem from '@/components/sidebar/SidebarCategoryItem.vue';
import SidebarModelLoad from '@/components/sidebar/SidebarModelLoad.vue';
import SidebarWorkspaceSwitcher from '@/components/sidebar/SidebarWorkspaceSwitcher.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiSidebarDrawer from '@/components/ui/UiSidebarDrawer.vue';
import { categoryKey } from '@/state/sidebarState.js';

const props = withDefaults(
	defineProps<{
		open: boolean;
		persistent?: boolean;
		activeView: ActiveView;
		workspaces: Record<string, WorkspaceConfig>;
		activeWorkspaceId?: string | null;
		cloudStates?: Record<string, CloudConnectionState>;
		highlightedWorkspaceId: string | null;
		highlightedCategoryKey: string | null;
		highlightedTaskKey: string | null;
		expandedWorkspaceIds?: readonly string[];
		expandedCategoryKeys: readonly string[];
		workspaceCategories: Record<string, readonly CategoryMetadata[]>;
		loadingWorkspaces: Record<string, boolean>;
		categoryInstances: Record<string, readonly InstanceSummary[]>;
		loadingCategories: Record<string, boolean>;
		integrations?: Record<string, Integration>;
		selectedIntegrationId?: string | null;
		selectedModel?: string;
		availableModels?: readonly string[];
		modelsLoading?: boolean;
		modelsFallbackReason?: string | null;
		aiSelectionDisabled?: boolean;
		modelLoad?: ModelLoadStatus;
		focusActive?: boolean;
		focusStatus?: 'idle' | 'active' | 'summarizing' | 'summary';
		focusElapsedSeconds?: number;
		focusContextLabel?: string;
	}>(),
	{
		persistent: false,
		activeWorkspaceId: null,
		expandedWorkspaceIds: () => [],
		integrations: () => ({}),
		selectedIntegrationId: null,
		selectedModel: '',
		availableModels: () => [],
		modelsLoading: false,
		modelsFallbackReason: null,
		aiSelectionDisabled: false,
		modelLoad: () => ({ state: 'idle' }),
		focusActive: false,
		focusStatus: 'idle',
		focusElapsedSeconds: 0,
		focusContextLabel: '',
	},
);

const emit = defineEmits<{
	close: [];
	toggleWorkspace: [workspaceId: string];
	selectWorkspace: [workspaceId: string];
	reconnectWorkspace: [workspaceId: string];
	toggleCategory: [workspaceId: string, categoryId: string];
	selectCategory: [workspaceId: string, categoryId: string];
	selectTask: [workspaceId: string, categoryId: string, taskId: string];
	selectIntegration: [id: string];
	selectModel: [model: string];
	refreshModels: [];
	openSettings: [];
	returnToFocus: [];
	openSparks: [];
	openDailyBuckets: [];
	openCompletedToday: [];
}>();

const selectedWorkspaceId = computed<string | null>(() => {
	if (props.activeWorkspaceId && props.workspaces[props.activeWorkspaceId]) {
		return props.activeWorkspaceId;
	}
	if (props.highlightedWorkspaceId && props.workspaces[props.highlightedWorkspaceId]) {
		return props.highlightedWorkspaceId;
	}
	return Object.keys(props.workspaces)[0] ?? null;
});

const selectedWorkspace = computed(() =>
	selectedWorkspaceId.value ? props.workspaces[selectedWorkspaceId.value] ?? null : null,
);

const isSelectedWorkspaceOffline = computed(() => {
	const wid = selectedWorkspaceId.value;
	const ws = selectedWorkspace.value;
	return Boolean(wid && ws && isCloudWorkspace(ws) && props.cloudStates?.[wid]?.status !== 'connected');
});

const selectedCategories = computed(() =>
	selectedWorkspaceId.value ? props.workspaceCategories[selectedWorkspaceId.value] ?? [] : [],
);

function catId(category: CategoryMetadata): string {
	return category.name ?? category.title;
}

function highlightedTaskForCategory(wid: string, cid: string): string | null {
	if (!props.highlightedTaskKey) {
		return null;
	}
	const prefix = `${wid}:${cid}:`;
	return props.highlightedTaskKey.startsWith(prefix)
		? props.highlightedTaskKey.slice(prefix.length)
		: null;
}
</script>

<template>
	<UiSidebarDrawer
		:open="open"
		:persistent="persistent"
		:title="APP_META.name"
		:logo-src="APP_META.logoSrc"
		:logo-alt="APP_META.logoAlt"
		@close="emit('close')"
	>
		<section v-if="focusActive" class="sidebar-focus-card" aria-label="Active Focus Mode">
			<div class="sidebar-focus-header">
				<span class="sidebar-focus-title-row">
					<AppIcon name="bullseye" class="sidebar-focus-icon" aria-hidden="true" />
					<span class="sidebar-focus-title">
						{{ focusStatus === 'summary' ? 'Focus Summary Ready' : 'Focus Mode Active' }}
					</span>
				</span>
				<span class="sidebar-focus-timer">{{ formatTimerDisplay(focusElapsedSeconds) }}</span>
			</div>
			<p v-if="focusContextLabel" class="sidebar-focus-context">{{ focusContextLabel }}</p>
			<UiButton
				v-if="activeView !== 'focus'"
				variant="primary"
				size="xs"
				icon="bullseye"
				block
				@click="emit('returnToFocus')"
			>
				Return to Focus Mode
			</UiButton>
		</section>

		<section class="sidebar-quick-nav" aria-label="Cadence">
			<UiButton
				variant="secondary"
				size="xs"
				icon="assistant"
				tooltip="Sparks"
				tooltip-position="bottom"
				aria-label="Sparks"
				block
				class="quick-nav-btn"
				@click="emit('openSparks')"
			/>
			<UiButton
				variant="secondary"
				size="xs"
				icon="category"
				tooltip="Daily Buckets"
				tooltip-position="bottom"
				aria-label="Daily Buckets"
				block
				:active="activeView === 'daily-buckets'"
				class="quick-nav-btn"
				@click="emit('openDailyBuckets')"
			/>
			<UiButton
				variant="secondary"
				size="xs"
				icon="check"
				tooltip="Completed Today"
				tooltip-position="left"
				aria-label="Completed Today"
				block
				:active="activeView === 'completed-today'"
				class="quick-nav-btn"
				@click="emit('openCompletedToday')"
			/>
		</section>

		<p v-if="Object.keys(workspaces).length === 0" class="empty-state">
			No workspaces configured yet.
		</p>

		<template v-else-if="selectedWorkspaceId">
			<SidebarWorkspaceSwitcher
				:workspaces="workspaces"
				:selected-workspace-id="selectedWorkspaceId"
				:cloud-states="cloudStates"
				:highlighted="selectedWorkspaceId === highlightedWorkspaceId"
				@select-workspace="(id) => emit('selectWorkspace', id)"
			/>

			<div v-if="isSelectedWorkspaceOffline" class="sidebar-offline">
				<span class="sidebar-note">
					{{ cloudStates?.[selectedWorkspaceId]?.status === 'connecting' ? 'Connecting...' : 'Cloud offline' }}
				</span>
				<UiButton
					v-if="cloudStates?.[selectedWorkspaceId]?.status !== 'connecting'"
					variant="ghost"
					size="xs"
					color="accent"
					label="Reconnect"
					class="reconnect-link"
					@click="emit('reconnectWorkspace', selectedWorkspaceId)"
				/>
			</div>
			<p v-else-if="loadingWorkspaces[selectedWorkspaceId]" class="sidebar-note">
				Loading categories...
			</p>
			<p v-else-if="selectedCategories.length === 0" class="sidebar-note">No categories</p>
			<div v-else class="category-tree">
				<SidebarCategoryItem
					v-for="cat in selectedCategories"
					:key="catId(cat)"
					:workspace-id="selectedWorkspaceId"
					:category="cat"
					:expanded="expandedCategoryKeys.includes(categoryKey(selectedWorkspaceId, catId(cat)))"
					:highlighted="highlightedCategoryKey === categoryKey(selectedWorkspaceId, catId(cat))"
					:highlighted-task-id="highlightedTaskForCategory(selectedWorkspaceId, catId(cat))"
					:loading="Boolean(loadingCategories[categoryKey(selectedWorkspaceId, catId(cat))])"
					:instances="categoryInstances[categoryKey(selectedWorkspaceId, catId(cat))] ?? []"
					@toggle="(wid, cid) => emit('toggleCategory', wid, cid)"
					@select="(wid, cid) => emit('selectCategory', wid, cid)"
					@select-task="(wid, cid, tid) => emit('selectTask', wid, cid, tid)"
				/>
			</div>
		</template>

		<template #footer>
			<SidebarModelLoad :status="modelLoad" />
			<SidebarAiPicker
				:integrations="integrations"
				:selected-integration-id="selectedIntegrationId"
				:selected-model="selectedModel"
				:models="availableModels"
				:models-loading="modelsLoading"
				:models-fallback-reason="modelsFallbackReason"
				:disabled="aiSelectionDisabled"
				@select-integration="(id) => emit('selectIntegration', id)"
				@select-model="(model) => emit('selectModel', model)"
				@refresh-models="emit('refreshModels')"
			/>
			<UiButton
				variant="secondary"
				size="sm"
				icon="cog"
				label="Settings"
				block
				:active="activeView === 'settings'"
				class="settings-link"
				@click="emit('openSettings')"
			/>
		</template>
	</UiSidebarDrawer>
</template>

<style scoped>
.sidebar-quick-nav {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: var(--space-xs);
}

.quick-nav-btn {
	padding: 0.35rem 0.25rem;
}

.sidebar-focus-card {
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
	padding: 0.65rem 0.75rem;
	margin-bottom: 0.65rem;
	border: 1px solid var(--accent-border);
	border-radius: var(--radius-md);
	background: color-mix(in srgb, var(--accent) 10%, var(--code-bg));
}

.sidebar-focus-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.4rem;
}

.sidebar-focus-title-row {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	min-width: 0;
}

.sidebar-focus-icon {
	color: var(--accent);
	flex-shrink: 0;
}

.sidebar-focus-title {
	font-size: 0.82rem;
	font-weight: 600;
	color: var(--text-h);
}

.sidebar-focus-timer {
	font-family: var(--mono);
	font-variant-numeric: tabular-nums;
	font-size: 0.75rem;
	font-weight: 600;
	color: var(--text-h);
	padding: 0.1rem 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--bg);
	border: 1px solid var(--border);
	flex-shrink: 0;
}

.sidebar-focus-context {
	margin: 0;
	font-size: 0.78rem;
	color: var(--text);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.category-tree {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
}

.sidebar-offline {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	padding: 0.15rem 0.3rem;
}

.sidebar-note {
	margin: 0.1rem 0;
	padding: 0.2rem 0.35rem;
	font-size: 0.78rem;
	opacity: 0.75;
	text-align: left;
}

.reconnect-link {
	padding: 0.1rem 0.35rem;
	font-size: 0.75rem;
}

.sidebar-footer {
	padding: 0.75rem 0.85rem;
	border-top: 1px solid var(--border);
}

.settings-link {
	background: transparent;
	color: var(--text-h);
	font-weight: 500;
}

.settings-link:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.settings-link.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}
</style>
