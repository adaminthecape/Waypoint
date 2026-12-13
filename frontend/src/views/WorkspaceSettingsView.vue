<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import WorkspaceSettings from '@/components/settings/WorkspaceSettings.vue';
import WorkspaceSyncCard from '@/components/settings/WorkspaceSyncCard.vue';
import { downloadJsonFile } from '@/services/fileTransfer.js';
import { useAppState } from '@/state/appState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useSidebarState } from '@/state/sidebarState.js';
import { useSyncState, type EnableSyncInput } from '@/state/syncState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

const emit = defineEmits<{
	back: [];
}>();

const { state: appState, initializeAppState, updateWorkspace, selectWorkspace } = useAppState();
const { openWorkspaceFolder, exportWorkspaceJson } = useWorkspaceState();
const { settingsWorkspaceId, openCategorySettings } = useNavigationState();
const sidebar = useSidebarState();
const {
	initSyncListeners,
	getWorkspaceSyncState,
	syncWorkspaceNow,
	enableWorkspaceSync,
	disableWorkspaceSync,
} = useSyncState();

const saving = ref(false);
const saved = ref(false);
const syncBusy = ref(false);
const generatedSyncKey = ref<string | null>(null);
const syncError = ref<string | null>(null);

const targetWorkspaceId = computed(
	() => settingsWorkspaceId.value ?? appState.activeWorkspaceId ?? '',
);

const targetWorkspace = computed<WorkspaceConfig | null>(() => {
	const wid = targetWorkspaceId.value;
	if (!wid || !appState.settings) {
		return null;
	}
	return appState.settings.workspaces[wid] ?? null;
});

const categories = computed(() => {
	const wid = targetWorkspaceId.value;
	if (!wid) {
		return [];
	}
	if (wid === appState.activeWorkspaceId && appState.categories.length > 0) {
		return appState.categories;
	}
	return sidebar.workspaceCategories[wid] ?? [];
});

async function ensureLoaded(): Promise<void> {
	if (!appState.initialized) {
		await initializeAppState();
	}
	await initSyncListeners();
	if (targetWorkspaceId.value) {
		await sidebar.loadWorkspaceCategories(targetWorkspaceId.value);
	}
}

onMounted(() => {
	void ensureLoaded();
});

watch(targetWorkspaceId, (wid) => {
	saved.value = false;
	if (wid) {
		void sidebar.loadWorkspaceCategories(wid);
	}
});

async function handleSave(payload: WorkspaceConfig): Promise<void> {
	if (!targetWorkspaceId.value) {
		return;
	}
	saving.value = true;
	saved.value = false;
	try {
		const ok = await updateWorkspace(targetWorkspaceId.value, payload);
		if (ok) {
			saved.value = true;
		}
	} finally {
		saving.value = false;
	}
}

async function handleSelect(): Promise<void> {
	if (!targetWorkspaceId.value) {
		return;
	}
	await selectWorkspace(targetWorkspaceId.value);
}

async function handleOpenFolder(): Promise<void> {
	if (!targetWorkspaceId.value) {
		return;
	}
	await openWorkspaceFolder(targetWorkspaceId.value);
}

async function handleExportWorkspace(): Promise<void> {
	const wid = targetWorkspaceId.value;
	if (!wid) {
		return;
	}
	const json = await exportWorkspaceJson(wid);
	if (json) {
		downloadJsonFile(`${wid}.waypoint.json`, json);
	}
}

function handleConfigureCategory(categoryId: string): void {
	if (!targetWorkspaceId.value) {
		return;
	}
	openCategorySettings(targetWorkspaceId.value, categoryId);
}

const currentSyncState = computed(() => getWorkspaceSyncState(targetWorkspaceId.value));

async function handleEnableSync(payload: EnableSyncInput): Promise<void> {
	if (!targetWorkspaceId.value) return;
	syncBusy.value = true;
	syncError.value = null;
	generatedSyncKey.value = null;
	try {
		const res = await enableWorkspaceSync(targetWorkspaceId.value, payload);
		if (res.generatedKey) {
			generatedSyncKey.value = res.generatedKey;
		}
	} catch (err) {
		syncError.value = err instanceof Error ? err.message : String(err);
	} finally {
		syncBusy.value = false;
	}
}

async function handleDisableSync(): Promise<void> {
	if (!targetWorkspaceId.value) return;
	syncBusy.value = true;
	syncError.value = null;
	try {
		await disableWorkspaceSync(targetWorkspaceId.value);
	} catch (err) {
		syncError.value = err instanceof Error ? err.message : String(err);
	} finally {
		syncBusy.value = false;
	}
}

async function handleSyncNow(): Promise<void> {
	if (!targetWorkspaceId.value) return;
	syncBusy.value = true;
	syncError.value = null;
	try {
		await syncWorkspaceNow(targetWorkspaceId.value);
	} catch (err) {
		syncError.value = err instanceof Error ? err.message : String(err);
	} finally {
		syncBusy.value = false;
	}
}
</script>

<template>
	<main class="settings-view">
		<ErrorBanner :message="appState.error" />

		<WorkspaceSettings
			:workspace-id="targetWorkspaceId"
			:workspace="targetWorkspace"
			:is-active="targetWorkspaceId === appState.activeWorkspaceId"
			:categories="categories"
			:loading="appState.loading"
			:saving="saving"
			:saved="saved"
			@save="handleSave"
			@select="handleSelect"
			@open-folder="handleOpenFolder"
			@export-workspace="handleExportWorkspace"
			@configure-category="handleConfigureCategory"
			@back="emit('back')"
		/>

		<WorkspaceSyncCard
			v-if="targetWorkspace && !isCloudWorkspace(targetWorkspace)"
			:workspace-id="targetWorkspaceId"
			:workspace="targetWorkspace"
			:sync-state="currentSyncState"
			:busy="syncBusy"
			:generated-key="generatedSyncKey"
			:error-message="syncError"
			@enable="handleEnableSync"
			@disable="handleDisableSync"
			@sync-now="handleSyncNow"
		/>
	</main>
</template>

<style scoped>
.settings-view {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-md) var(--space-md) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
}

@media (max-width: 600px) {
	.settings-view {
		padding: 0.5rem 0.75rem var(--space-xl);
	}
}

@media (max-height: 680px) {
	.settings-view {
		padding-top: var(--space-sm);
		gap: var(--space-sm);
	}
}
</style>
