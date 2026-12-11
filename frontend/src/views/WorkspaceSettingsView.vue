<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { WorkspaceConfig } from '@core/config/app-config.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import WorkspaceSettings from '@/components/settings/WorkspaceSettings.vue';
import { downloadJsonFile } from '@/services/fileTransfer.js';
import { useAppState } from '@/state/appState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useSidebarState } from '@/state/sidebarState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

const emit = defineEmits<{
	back: [];
}>();

const { state: appState, initializeAppState, updateWorkspace, selectWorkspace } = useAppState();
const { openWorkspaceFolder, exportWorkspaceJson } = useWorkspaceState();
const { settingsWorkspaceId, openCategorySettings } = useNavigationState();
const sidebar = useSidebarState();

const saving = ref(false);
const saved = ref(false);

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
