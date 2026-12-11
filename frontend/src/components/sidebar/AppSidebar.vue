<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import type { Integration, WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import type { ModelLoadStatus } from '@core/llm/local/model-load.js';
import type { ActiveView } from '@/state/navigationState.js';
import { formatTimerDisplay } from '@/state/focusState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import SidebarAiPicker from '@/components/sidebar/SidebarAiPicker.vue';
import SidebarModelLoad from '@/components/sidebar/SidebarModelLoad.vue';
import SidebarWorkspaceItem from '@/components/sidebar/SidebarWorkspaceItem.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		persistent?: boolean;
		activeView: ActiveView;
		workspaces: Record<string, WorkspaceConfig>;
		cloudStates?: Record<string, CloudConnectionState>;
		highlightedWorkspaceId: string | null;
		highlightedCategoryKey: string | null;
		highlightedTaskKey: string | null;
		expandedWorkspaceIds: readonly string[];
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
}>();

function onKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape' && props.open && !props.persistent) {
		emit('close');
	}
}

watch(
	() => props.open && !props.persistent,
	(active) => {
		if (typeof document === 'undefined') {
			return;
		}
		if (active) {
			document.addEventListener('keydown', onKeydown);
		} else {
			document.removeEventListener('keydown', onKeydown);
		}
	},
	{ immediate: true },
);

onBeforeUnmount(() => {
	if (typeof document !== 'undefined') {
		document.removeEventListener('keydown', onKeydown);
	}
});
</script>

<template>
	<Transition name="sidebar-backdrop-fade">
		<div
			v-if="open && !persistent"
			class="sidebar-backdrop"
			aria-hidden="true"
			@click="emit('close')"
		/>
	</Transition>
	<Transition :name="persistent ? 'sidebar-slide' : 'sidebar-drawer'">
		<aside
			v-if="open"
			class="app-sidebar"
			:class="{ overlay: !persistent }"
			aria-label="Application sidebar"
		>
			<header class="sidebar-header">
				<div class="brand">
					<img src="/favicon.svg" alt="Waypoint logo" class="brand-logo" />
					<span class="brand-title">Waypoint</span>
				</div>
				<UiButton
					variant="ghost"
					size="xs"
					icon="close"
					class="close-btn"
					aria-label="Close sidebar"
					tooltip="Close sidebar"
					tooltip-position="left"
					@click="emit('close')"
				/>
			</header>

			<div class="sidebar-body">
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

				<h2 class="section-heading">Workspaces</h2>

				<p v-if="Object.keys(workspaces).length === 0" class="empty-state">
					No workspaces configured yet.
				</p>

				<div v-else class="workspace-tree">
					<SidebarWorkspaceItem
						v-for="(ws, wid) in workspaces"
						:key="wid"
						:workspace-id="String(wid)"
						:workspace="ws"
						:cloud-state="cloudStates?.[String(wid)]"
						:highlighted="wid === highlightedWorkspaceId"
						:highlighted-category-key="highlightedCategoryKey"
						:highlighted-task-key="highlightedTaskKey"
						:expanded="expandedWorkspaceIds.includes(String(wid))"
						:loading="Boolean(loadingWorkspaces[String(wid)])"
						:categories="workspaceCategories[String(wid)] ?? []"
						:expanded-category-keys="expandedCategoryKeys"
						:category-instances="categoryInstances"
						:loading-categories="loadingCategories"
						@toggle="(id) => emit('toggleWorkspace', id)"
						@select-workspace="(id) => emit('selectWorkspace', id)"
						@reconnect-workspace="(id) => emit('reconnectWorkspace', id)"
						@toggle-category="(w, c) => emit('toggleCategory', w, c)"
						@select-category="(w, c) => emit('selectCategory', w, c)"
						@select-task="(w, c, t) => emit('selectTask', w, c, t)"
					/>
				</div>
			</div>

			<footer class="sidebar-footer">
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
			</footer>
		</aside>
	</Transition>
</template>

<style scoped>
.app-sidebar {
	position: sticky;
	top: 0;
	height: 100svh;
	width: 280px;
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	background: var(--bg);
	border-right: 1px solid var(--border);
	box-sizing: border-box;
	text-align: left;
	overflow: hidden;
}

.app-sidebar.overlay {
	position: fixed;
	top: 0;
	left: 0;
	bottom: 0;
	z-index: 50;
	width: min(85vw, 300px);
	height: 100dvh;
	box-shadow: var(--shadow);
}

.sidebar-backdrop {
	position: fixed;
	inset: 0;
	z-index: 45;
	background: rgba(0, 0, 0, 0.45);
}

.sidebar-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
	padding: 0.9rem 1rem;
	border-bottom: 1px solid var(--border);
}

.brand {
	display: flex;
	align-items: center;
	gap: 0.6rem;
	min-width: 0;
}

.brand-logo {
	width: 24px;
	height: 24px;
	flex-shrink: 0;
}

.brand-title {
	font-size: 1rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.close-btn {
	width: 2rem;
	height: 2rem;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text-h);
	cursor: pointer;
	flex-shrink: 0;
}

.close-btn:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.sidebar-body {
	flex: 1;
	overflow-y: auto;
	padding: 1rem 0.85rem;
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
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

.section-heading {
	margin: 0;
	padding: 0 0.4rem;
	font-size: 0.75rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.06em;
	color: var(--text);
}

.empty-state {
	margin: 0;
	padding: 0.4rem;
	font-size: 0.85rem;
	opacity: 0.75;
}

.workspace-tree {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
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

.settings-icon {
	color: var(--accent);
}

.sidebar-slide-enter-active,
.sidebar-slide-leave-active {
	transition:
		margin-left 0.22s ease,
		opacity 0.22s ease;
}

.sidebar-slide-enter-from,
.sidebar-slide-leave-to {
	margin-left: -280px;
	opacity: 0;
}

.sidebar-drawer-enter-active,
.sidebar-drawer-leave-active {
	transition: transform 0.22s ease;
}

.sidebar-drawer-enter-from,
.sidebar-drawer-leave-to {
	transform: translateX(-100%);
}

.sidebar-backdrop-fade-enter-active,
.sidebar-backdrop-fade-leave-active {
	transition: opacity 0.22s ease;
}

.sidebar-backdrop-fade-enter-from,
.sidebar-backdrop-fade-leave-to {
	opacity: 0;
}
</style>
