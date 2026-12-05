<script setup lang="ts">
import { computed, onMounted } from 'vue';
import AppSidebar from '@/components/sidebar/AppSidebar.vue';
import SidebarTrigger from '@/components/sidebar/SidebarTrigger.vue';
import DashboardView from '@/views/DashboardView.vue';
import CategoryOverviewView from '@/views/CategoryOverviewView.vue';
import TaskOverviewView from '@/views/TaskOverviewView.vue';
import SettingsView from '@/views/SettingsView.vue';
import WorkspaceSettingsView from '@/views/WorkspaceSettingsView.vue';
import CategorySettingsView from '@/views/CategorySettingsView.vue';
import LanTransferView from '@/views/LanTransferView.vue';
import AiQueueView from '@/views/AiQueueView.vue';
import { useAppState } from '@/state/appState.js';
import { useDashboardState } from '@/state/dashboardState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { categoryKey, useSidebarState } from '@/state/sidebarState.js';
import { useThemeState } from '@/state/themeState.js';
import { useLanTransferState } from '@/state/lanTransferState.js';

const {
	activeView,
	activeCategoryTarget,
	activeTaskTarget,
	settingsWorkspaceId,
	settingsCategoryTarget,
	navigateTo,
	openCategoryOverview,
	openTaskOverview,
} = useNavigationState();
const {
	state: appState,
	initializeAppState,
	selectWorkspace,
	selectIntegration,
	setIntegrationModel,
	refreshModels,
} = useAppState();
const { loadDashboard } = useDashboardState();
const sidebar = useSidebarState();
useThemeState();
const { enabled: lanTransferEnabled } = useLanTransferState();

const highlightedWorkspaceId = computed<string | null>(() => {
	if (activeView.value === 'dashboard') {
		return appState.activeWorkspaceId;
	}
	if (activeView.value === 'workspace-settings') {
		return settingsWorkspaceId.value ?? appState.activeWorkspaceId;
	}
	return null;
});

const highlightedCategoryKey = computed<string | null>(() => {
	if (activeView.value === 'category-overview' && activeCategoryTarget.value) {
		return categoryKey(
			activeCategoryTarget.value.workspaceId,
			activeCategoryTarget.value.categoryId,
		);
	}
	if (activeView.value === 'category-settings' && settingsCategoryTarget.value) {
		return categoryKey(
			settingsCategoryTarget.value.workspaceId,
			settingsCategoryTarget.value.categoryId,
		);
	}
	return null;
});

const highlightedTaskKey = computed<string | null>(() => {
	if (activeView.value === 'task-overview' && activeTaskTarget.value) {
		const { workspaceId, categoryId, taskId } = activeTaskTarget.value;
		return `${workspaceId}:${categoryId}:${taskId}`;
	}
	return null;
});

async function handleSelectWorkspace(wid: string): Promise<void> {
	await selectWorkspace(wid);
	await loadDashboard();
	navigateTo('dashboard');
}

async function handleSelectCategory(wid: string, cid: string): Promise<void> {
	if (appState.activeWorkspaceId !== wid) {
		await selectWorkspace(wid);
		await loadDashboard();
	}
	openCategoryOverview(wid, cid);
}

async function handleSelectTask(wid: string, cid: string, tid: string): Promise<void> {
	if (appState.activeWorkspaceId !== wid) {
		await selectWorkspace(wid);
		await loadDashboard();
	}
	openTaskOverview(wid, cid, tid);
}

function handleOpenSettings(): void {
	navigateTo('settings');
}

onMounted(() => {
	if (!appState.initialized) {
		void initializeAppState();
	}
});
</script>

<template>
	<div class="app-shell">
		<AppSidebar
			:open="sidebar.isOpen.value"
			:active-view="activeView"
			:workspaces="appState.settings?.workspaces ?? {}"
			:highlighted-workspace-id="highlightedWorkspaceId"
			:highlighted-category-key="highlightedCategoryKey"
			:highlighted-task-key="highlightedTaskKey"
			:expanded-workspace-ids="sidebar.expandedWorkspaceIds.value"
			:expanded-category-keys="sidebar.expandedCategoryKeys.value"
			:workspace-categories="sidebar.workspaceCategories as any"
			:loading-workspaces="sidebar.loadingWorkspaces"
			:category-instances="sidebar.categoryInstances"
			:loading-categories="sidebar.loadingCategories"
			:lan-transfer-enabled="lanTransferEnabled"
			:integrations="appState.integrations"
			:selected-integration-id="appState.selectedIntegrationId"
			:selected-model="appState.selectedModel"
			:available-models="appState.availableModels"
			:models-loading="appState.modelsLoading"
			:models-fallback-reason="appState.modelsFallbackReason"
			:ai-selection-disabled="appState.loading"
			@close="sidebar.closeSidebar"
			@toggle-workspace="sidebar.toggleWorkspaceDropdown"
			@select-workspace="handleSelectWorkspace"
			@toggle-category="sidebar.toggleCategoryDropdown"
			@select-category="handleSelectCategory"
			@select-task="handleSelectTask"
			@select-integration="selectIntegration"
			@select-model="setIntegrationModel"
			@refresh-models="refreshModels"
			@open-settings="handleOpenSettings"
			@open-lan-transfer="navigateTo('lan-transfer')"
		/>

		<div class="app-main">
			<DashboardView
				v-if="activeView === 'dashboard'"
				@open-settings="navigateTo('settings')"
			/>
			<CategoryOverviewView
				v-else-if="activeView === 'category-overview'"
				@back="navigateTo('dashboard')"
			/>
			<TaskOverviewView
				v-else-if="activeView === 'task-overview'"
				@back-to-category="openCategoryOverview"
				@back-to-workspace="navigateTo('dashboard')"
			/>
			<WorkspaceSettingsView
				v-else-if="activeView === 'workspace-settings'"
				@back="navigateTo('dashboard')"
			/>
			<CategorySettingsView
				v-else-if="activeView === 'category-settings'"
				@back="navigateTo('dashboard')"
			/>
			<LanTransferView
				v-else-if="activeView === 'lan-transfer'"
				@back="navigateTo('dashboard')"
			/>
			<AiQueueView
				v-else-if="activeView === 'ai-queue'"
				@back="navigateTo('settings')"
			/>
			<SettingsView
				v-else
				@back="navigateTo('dashboard')"
			/>
		</div>

		<SidebarTrigger v-if="!sidebar.isOpen.value" @open="sidebar.openSidebar" />
	</div>
</template>

<style scoped>
.app-shell {
	display: flex;
	flex-direction: row;
	min-height: 100svh;
	width: 100%;
}

.app-main {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
}
</style>
