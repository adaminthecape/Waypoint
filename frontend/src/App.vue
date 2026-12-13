<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { isCloudWorkspace } from '@core/config/app-config.js';
import { hasWebGpuSupport, isTauriRuntime } from '@/services/platform.js';
import AppSidebar from '@/components/sidebar/AppSidebar.vue';
import BottomNavBar from '@/components/sidebar/BottomNavBar.vue';
import { buildBreadcrumbs } from '@/components/sidebar/breadcrumbs.js';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import CelebrationOverlay from '@/components/common/CelebrationOverlay.vue';
import SparksModal from '@/components/cadence/SparksModal.vue';
import FiredReminderBanner from '@/components/common/FiredReminderBanner.vue';
import DemoScreenshotButton from '@/components/common/DemoScreenshotButton.vue';
import { buildScreenshotLocationName, isDemoScreenshotEnabled } from '@/services/screenshot.js';
import UiAppShell from '@/components/ui/UiAppShell.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import DashboardView from '@/views/DashboardView.vue';
import CategoryOverviewView from '@/views/CategoryOverviewView.vue';
import TaskOverviewView from '@/views/TaskOverviewView.vue';
import SettingsView from '@/views/SettingsView.vue';
import WorkspaceSettingsView from '@/views/WorkspaceSettingsView.vue';
import CategorySettingsView from '@/views/CategorySettingsView.vue';
import AiQueueView from '@/views/AiQueueView.vue';
import FocusModeView from '@/views/FocusModeView.vue';
import DailyBucketsView from '@/views/DailyBucketsView.vue';
import CompletedTodayView from '@/views/CompletedTodayView.vue';
import VoiceModelTestView from '@/views/VoiceModelTestView.vue';
import { useAppState } from '@/state/appState.js';
import { useDashboardState } from '@/state/dashboardState.js';
import { useNavigationState } from '@/state/navigationState.js';
import {
	createNavigationKey,
	useNavigationHistory,
	type NavigationHistoryEntry,
} from '@/state/navigationHistory.js';
import { categoryKey, useSidebarState } from '@/state/sidebarState.js';
import { useThemeState } from '@/state/themeState.js';
import { useCloudState } from '@/state/cloudState.js';
import { useFocusState } from '@/state/focusState.js';
import { useCadenceState } from '@/state/cadenceState.js';
import { useNotificationState } from '@/state/notificationState.js';

const {
	activeView,
	activeCategoryTarget,
	activeTaskTarget,
	settingsWorkspaceId,
	settingsCategoryTarget,
	navigateTo,
	openCategoryOverview,
	openTaskOverview,
	openFocusMode,
	restoreNavigationState,
} = useNavigationState();
const { openSparks } = useCadenceState();
const {
	entries: historyEntries,
	recordLocation,
	popBack,
	jumpToHistoryIndex,
} = useNavigationHistory();
const {
	state: appState,
	initializeAppState,
	selectWorkspace,
	refreshCategories,
	selectIntegration,
	setIntegrationModel,
	refreshModels,
} = useAppState();
const { loadDashboard, categories: dashboardCategories } = useDashboardState();
const sidebar = useSidebarState();
useThemeState();
const { cloudStates, initCloudListeners, reconnectCloudWorkspace, isWorkspaceUsable } =
	useCloudState();
const { state: focusState } = useFocusState();
const {
	state: notificationState,
	initReminderListeners,
	syncAllRemindersToBackend,
	dismissFiredReminder,
	snoozeFiredReminder,
} = useNotificationState();

const activeWorkspaceDisconnected = computed(() => {
	const wid = appState.activeWorkspaceId;
	if (!wid || !appState.settings?.workspaces?.[wid]) {
		return false;
	}
	const ws = appState.settings.workspaces[wid];
	return isCloudWorkspace(ws) && !isWorkspaceUsable(wid, ws);
});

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

const breadcrumbWorkspaceCategories = computed(() => {
	const merged: Record<string, any> = { ...sidebar.workspaceCategories };
	const wid = appState.activeWorkspaceId;
	if (wid && !merged[wid]?.length) {
		if (dashboardCategories.value.length > 0) {
			merged[wid] = dashboardCategories.value.map((cat) => ({
				name: cat.id,
				title: cat.title,
			}));
		} else if (appState.categories.length > 0) {
			merged[wid] = appState.categories;
		}
	}
	return merged;
});

const breadcrumbs = computed(() =>
	buildBreadcrumbs({
		activeView: activeView.value,
		activeWorkspaceId: appState.activeWorkspaceId,
		activeCategoryTarget: activeCategoryTarget.value,
		activeTaskTarget: activeTaskTarget.value,
		settingsWorkspaceId: settingsWorkspaceId.value,
		settingsCategoryTarget: settingsCategoryTarget.value,
		focusTaskTarget: focusState.attachedTask,
		workspaces: appState.settings?.workspaces ?? {},
		workspaceCategories: breadcrumbWorkspaceCategories.value,
		categoryInstances: sidebar.categoryInstances,
	}),
);

const isFocusSessionActive = computed(() => focusState.status !== 'idle');
const isFocusSessionRunning = computed(
	() => focusState.status === 'active' || focusState.status === 'summarizing',
);
const focusContextLabel = computed(() => {
	if (focusState.attachedTask) {
		return focusState.attachedTask.title || focusState.attachedTask.taskId;
	}
	const wsName = appState.activeWorkspace?.name ?? appState.activeWorkspaceId;
	return wsName ? `${wsName} (General)` : 'Global Workspace';
});

const leaveFocusConfirmOpen = ref(false);
let pendingLeaveAction: (() => void | Promise<void>) | null = null;

function guardLeaveFocusMode(action: () => void | Promise<void>): void {
	if (activeView.value === 'focus' && isFocusSessionRunning.value) {
		pendingLeaveAction = action;
		leaveFocusConfirmOpen.value = true;
		return;
	}
	void action();
}

function handleConfirmLeaveFocus(): void {
	const action = pendingLeaveAction;
	pendingLeaveAction = null;
	leaveFocusConfirmOpen.value = false;
	if (action) {
		void action();
	}
}

function handleCancelLeaveFocus(): void {
	pendingLeaveAction = null;
	leaveFocusConfirmOpen.value = false;
}

function handleReturnToFocus(): void {
	openFocusMode();
	if (!sidebar.isPersistentMode.value) {
		sidebar.closeSidebar();
	}
}

function handleSelectBreadcrumb(id: string): void {
	if (id === 'app-settings') {
		guardLeaveFocusMode(() => navigateTo('settings'));
		return;
	}
	if (id.startsWith('ws:')) {
		const wid = id.slice(3);
		void handleSelectWorkspace(wid);
		return;
	}
	if (id.startsWith('cat:')) {
		const rest = id.slice(4);
		const sep = rest.indexOf(':');
		if (sep !== -1) {
			const wid = rest.slice(0, sep);
			const cid = rest.slice(sep + 1);
			void handleSelectCategory(wid, cid);
		}
	}
}

async function handleSelectWorkspace(wid: string): Promise<void> {
	guardLeaveFocusMode(async () => {
		await selectWorkspace(wid);
		await loadDashboard();
		navigateTo('dashboard');
		if (!sidebar.isPersistentMode.value) {
			sidebar.closeSidebar();
		}
	});
}

async function handleSelectCategory(wid: string, cid: string): Promise<void> {
	guardLeaveFocusMode(async () => {
		if (appState.activeWorkspaceId !== wid) {
			await selectWorkspace(wid);
			await loadDashboard();
		}
		openCategoryOverview(wid, cid);
		if (!sidebar.isPersistentMode.value) {
			sidebar.closeSidebar();
		}
	});
}

async function handleSelectTask(wid: string, cid: string, tid: string): Promise<void> {
	guardLeaveFocusMode(async () => {
		if (appState.activeWorkspaceId !== wid) {
			await selectWorkspace(wid);
			await loadDashboard();
		}
		const stage = sidebar.categoryInstances[categoryKey(wid, cid)]?.find((t) => t.id === tid)?.stage;
		openTaskOverview(wid, cid, tid, stage);
		if (!sidebar.isPersistentMode.value) {
			sidebar.closeSidebar();
		}
	});
}

function handleOpenSettings(): void {
	guardLeaveFocusMode(() => {
		navigateTo('settings');
		if (!sidebar.isPersistentMode.value) {
			sidebar.closeSidebar();
		}
	});
}

let isRestoringHistory = false;

watch(
	() => ({
		initialized: appState.initialized,
		view: activeView.value,
		workspaceId: appState.activeWorkspaceId,
		categoryTarget: activeCategoryTarget.value,
		taskTarget: activeTaskTarget.value,
		settingsWorkspaceId: settingsWorkspaceId.value,
		settingsCategoryTarget: settingsCategoryTarget.value,
		crumbs: breadcrumbs.value,
	}),
	(state) => {
		if (!state.initialized || isRestoringHistory) {
			return;
		}
		const baseSnapshot = {
			view: state.view,
			workspaceId: state.workspaceId,
			categoryTarget: state.categoryTarget,
			taskTarget: state.taskTarget,
			settingsWorkspaceId: state.settingsWorkspaceId,
			settingsCategoryTarget: state.settingsCategoryTarget,
		};
		const key = createNavigationKey(baseSnapshot);
		const description = state.crumbs.map((c) => c.label).join(' › ');
		const icon = state.crumbs[state.crumbs.length - 1]?.icon ?? 'workspace';
		recordLocation({
			description,
			icon,
			snapshot: {
				key,
				...baseSnapshot,
			},
		});
	},
	{ deep: true, immediate: true },
);

async function applyHistoryEntry(entry: NavigationHistoryEntry | null): Promise<void> {
	if (!entry) {
		return;
	}
	isRestoringHistory = true;
	try {
		const { snapshot } = entry;
		if (snapshot.workspaceId && appState.activeWorkspaceId !== snapshot.workspaceId) {
			await selectWorkspace(snapshot.workspaceId);
			if (snapshot.view === 'dashboard') {
				await loadDashboard();
			}
		} else if (snapshot.view === 'dashboard') {
			await loadDashboard();
		}
		restoreNavigationState({
			view: snapshot.view,
			categoryTarget: snapshot.categoryTarget,
			taskTarget: snapshot.taskTarget,
			settingsWorkspaceId: snapshot.settingsWorkspaceId,
			settingsCategoryTarget: snapshot.settingsCategoryTarget,
		});
		if (!sidebar.isPersistentMode.value) {
			sidebar.closeSidebar();
		}
		await nextTick();
	} finally {
		isRestoringHistory = false;
	}
}

function handleNavigateBack(): void {
	guardLeaveFocusMode(() => applyHistoryEntry(popBack()));
}

function handleSelectHistoryEntry(index: number): void {
	guardLeaveFocusMode(() => applyHistoryEntry(jumpToHistoryIndex(index)));
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
	if (isFocusSessionRunning.value) {
		event.preventDefault();
	}
}

watch(
	() => appState.activeWorkspaceId,
	(wid) => {
		if (wid) {
			void sidebar.loadWorkspaceCategories(wid);
		}
	},
	{ immediate: true },
);

onMounted(async () => {
	if (typeof window !== 'undefined') {
		window.addEventListener('beforeunload', handleBeforeUnload);
	}
	if (!appState.initialized) {
		await initializeAppState();
	}
	await initCloudListeners((event) => {
		if (event.workspaceId === appState.activeWorkspaceId && activeView.value === 'dashboard') {
			void loadDashboard();
		}
		if (
			event.workspaceId === appState.activeWorkspaceId ||
			sidebar.expandedWorkspaceIds.value.includes(event.workspaceId)
		) {
			void sidebar.loadWorkspaceCategories(event.workspaceId);
		}
	});
	await initReminderListeners();
});

onBeforeUnmount(() => {
	if (typeof window !== 'undefined') {
		window.removeEventListener('beforeunload', handleBeforeUnload);
	}
});

const webGpuWarningDismissed = ref(false);
const showWebGpuWarning = computed(
	() => !webGpuWarningDismissed.value && !isTauriRuntime() && !hasWebGpuSupport(),
);

watch(
	() => appState.modelLoad.state,
	(next, prev) => {
		if (next === 'loading' && prev !== 'loading') {
			sidebar.openSidebar();
		}
	},
);

watch(
	() => {
		const wid = appState.activeWorkspaceId;
		return [wid, wid ? cloudStates[wid]?.status : undefined] as const;
	},
	([wid, status], [prevWid, prevStatus]) => {
		if (!wid || status !== 'connected') {
			return;
		}
		if (wid === prevWid && prevStatus === 'connected') {
			return;
		}
		if (wid === prevWid || prevWid === null) {
			void syncAllRemindersToBackend();
			void refreshCategories().then(() => {
				if (activeView.value === 'dashboard') {
					return loadDashboard();
				}
			});
		}
	},
);

watch(
	() => sidebar.expandedWorkspaceIds.value.map((wid) => [wid, cloudStates[wid]?.status] as const),
	(entries, prevEntries) => {
		const prevMap = new Map(prevEntries ?? []);
		for (const [wid, status] of entries) {
			if (status === 'connected' && prevMap.get(wid) !== 'connected') {
				const ws = appState.settings?.workspaces?.[wid];
				if (ws && isCloudWorkspace(ws)) {
					void sidebar.loadWorkspaceCategories(wid);
				}
			}
		}
	},
);
</script>

<template>
	<UiAppShell
		:show-banners="
			showWebGpuWarning ||
			notificationState.firedReminders.length > 0 ||
			(activeWorkspaceDisconnected &&
				activeView !== 'settings' &&
				activeView !== 'workspace-settings')
		"
	>
		<template #sidebar>
			<AppSidebar
				:open="sidebar.isOpen.value"
				:persistent="sidebar.isPersistentMode.value"
				:active-view="activeView"
				:workspaces="appState.settings?.workspaces ?? {}"
				:active-workspace-id="appState.activeWorkspaceId"
				:cloud-states="cloudStates"
				:highlighted-workspace-id="highlightedWorkspaceId"
				:highlighted-category-key="highlightedCategoryKey"
				:highlighted-task-key="highlightedTaskKey"
				:expanded-workspace-ids="sidebar.expandedWorkspaceIds.value"
				:expanded-category-keys="sidebar.expandedCategoryKeys.value"
				:workspace-categories="sidebar.workspaceCategories as any"
				:loading-workspaces="sidebar.loadingWorkspaces"
				:category-instances="sidebar.categoryInstances"
				:loading-categories="sidebar.loadingCategories"
				:integrations="appState.integrations"
				:selected-integration-id="appState.selectedIntegrationId"
				:selected-model="appState.selectedModel"
				:available-models="appState.availableModels"
				:models-loading="appState.modelsLoading"
				:models-fallback-reason="appState.modelsFallbackReason"
				:ai-selection-disabled="appState.loading"
				:model-load="appState.modelLoad"
				:focus-active="isFocusSessionActive"
				:focus-status="focusState.status"
				:focus-elapsed-seconds="focusState.elapsedSeconds"
				:focus-context-label="focusContextLabel"
				@close="sidebar.closeSidebar"
				@return-to-focus="handleReturnToFocus"
				@toggle-workspace="sidebar.toggleWorkspaceDropdown"
				@select-workspace="handleSelectWorkspace"
				@reconnect-workspace="reconnectCloudWorkspace"
				@toggle-category="sidebar.toggleCategoryDropdown"
				@select-category="handleSelectCategory"
				@select-task="handleSelectTask"
				@select-integration="selectIntegration"
				@select-model="setIntegrationModel"
				@refresh-models="refreshModels"
				@open-settings="handleOpenSettings"
				@open-sparks="void openSparks(appState.activeWorkspaceId ?? undefined)"
				@open-daily-buckets="guardLeaveFocusMode(() => navigateTo('daily-buckets'))"
				@open-completed-today="guardLeaveFocusMode(() => navigateTo('completed-today'))"
			/>
		</template>

		<template #banners>
			<UiBanner
				v-if="showWebGpuWarning"
				variant="warning"
				icon="plug"
				title="WebGPU unavailable"
				message="Your browser does not support WebGPU, so in-browser AI models cannot run here. Use Chrome or Edge, or configure an HTTP AI integration."
				dismissible
				@dismiss="webGpuWarningDismissed = true"
			/>
			<FiredReminderBanner
				v-for="reminder in notificationState.firedReminders"
				:key="`${reminder.workspaceId}:${reminder.categoryId}:${reminder.id}`"
				:reminder="reminder"
				@snooze="(minutes) => void snoozeFiredReminder(reminder, minutes)"
				@dismiss="void dismissFiredReminder(reminder)"
			/>
			<UiBanner
				v-if="
					activeWorkspaceDisconnected &&
					activeView !== 'settings' &&
					activeView !== 'workspace-settings'
				"
				variant="warning"
				:message="`Cloud workspace &quot;${appState.activeWorkspace?.name ?? appState.activeWorkspaceId}&quot; is currently ${cloudStates[appState.activeWorkspaceId ?? '']?.status ?? 'disconnected'}. Connect to the server to view or edit its data.`"
			>
				<UiButton
					size="xs"
					variant="secondary"
					icon="reset"
					:disabled="cloudStates[appState.activeWorkspaceId ?? '']?.status === 'connecting'"
					@click="appState.activeWorkspaceId && reconnectCloudWorkspace(appState.activeWorkspaceId)"
				>
					Reconnect
				</UiButton>
			</UiBanner>
		</template>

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
		<AiQueueView
			v-else-if="activeView === 'ai-queue'"
			@back="navigateTo('settings')"
		/>
		<FocusModeView
			v-else-if="activeView === 'focus'"
			@exit="navigateTo('dashboard')"
		/>
		<DailyBucketsView
			v-else-if="activeView === 'daily-buckets'"
			:workspace-id="appState.activeWorkspaceId"
			@back="navigateTo('dashboard')"
			@open-wins="navigateTo('completed-today')"
			@open-task="(cid, tid, stage) => appState.activeWorkspaceId && openTaskOverview(appState.activeWorkspaceId, cid, tid, stage)"
		/>
		<CompletedTodayView
			v-else-if="activeView === 'completed-today'"
			:workspace-id="appState.activeWorkspaceId"
			@back="navigateTo('dashboard')"
			@open-buckets="navigateTo('daily-buckets')"
			@open-task="(cid, tid, stage) => appState.activeWorkspaceId && openTaskOverview(appState.activeWorkspaceId, cid, tid, stage)"
		/>
		<VoiceModelTestView v-else-if="activeView === 'voice-test'" />
		<SettingsView
			v-else
			@back="navigateTo('dashboard')"
		/>

		<template #bottom-bar>
			<BottomNavBar
				:show-menu-button="!sidebar.isOpen.value || !sidebar.isPersistentMode.value"
				:pulse-menu-button="appState.modelLoad.state === 'loading'"
				:breadcrumbs="breadcrumbs"
				:history-entries="historyEntries"
				@open-menu="sidebar.openSidebar"
				@select-crumb="handleSelectBreadcrumb"
				@back="handleNavigateBack"
				@select-history="handleSelectHistoryEntry"
			>
				<template #actions>
					<UiButton
						v-if="isFocusSessionActive && activeView !== 'focus'"
						variant="secondary"
						size="sm"
						icon="bullseye"
						class="focus-return-btn"
						aria-label="Return to active Focus Mode"
						tooltip="Return to Focus Mode"
						@click="handleReturnToFocus"
					/>
				</template>
			</BottomNavBar>
		</template>

		<template #overlays>
			<CelebrationOverlay />
			<SparksModal
				:workspace-id="appState.activeWorkspaceId"
				@open-task="(cid, tid, stage) => appState.activeWorkspaceId && openTaskOverview(appState.activeWorkspaceId, cid, tid, stage)"
				@open-wins="navigateTo('completed-today')"
			/>
			<DemoScreenshotButton
				v-if="!isTauriRuntime() && isDemoScreenshotEnabled()"
				:location-name="buildScreenshotLocationName(breadcrumbs, activeView)"
			/>
			<ConfirmDialog
				:open="leaveFocusConfirmOpen"
				title="Leave Focus Mode?"
				message="Focus Mode is currently active. Leaving this screen will keep your session running in the background so you can return anytime from the sidebar or bottom bar."
				confirm-label="Leave & Keep Active"
				cancel-label="Stay in Focus Mode"
				@confirm="handleConfirmLeaveFocus"
				@cancel="handleCancelLeaveFocus"
			/>
		</template>
	</UiAppShell>
</template>

<style scoped>
.focus-return-btn {
	width: 32px;
	height: 32px;
	padding: 0;
	flex-shrink: 0;
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent) 14%, var(--code-bg));
	color: var(--accent);
	user-select: none;
	-webkit-user-select: none;
	touch-action: manipulation;
}

.focus-return-btn:hover {
	border-color: var(--accent);
	background: color-mix(in srgb, var(--accent) 22%, var(--code-bg));
}
</style>
