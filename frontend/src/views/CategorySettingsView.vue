<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { StageAgent } from '@core/llm/types.js';
import { TOOL_REGISTRY } from '@core/llm/tools/index.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import CategorySettings from '@/components/settings/CategorySettings.vue';
import { useCategorySettingsState } from '@/state/categorySettingsState.js';
import { useNavigationState } from '@/state/navigationState.js';

const emit = defineEmits<{
	back: [];
}>();

const { settingsCategoryTarget } = useNavigationState();
const {
	metadata,
	template,
	agents,
	data,
	reminderCount,
	loading,
	saving,
	savingTemplate,
	savedTemplate,
	savingAgent,
	savingData,
	clearingReminders,
	removing,
	saved,
	error,
	loadCategorySettings,
	saveCategorySettings,
	saveCategoryTemplate,
	clearCategoryTemplate,
	saveCategoryAgent,
	removeCategoryAgent,
	setCategoryDataEntry,
	removeCategoryDataKey,
	clearCategoryData,
	clearCategoryReminders,
	deleteCategory,
	openCategoryFolder,
	clearCategoryError,
} = useCategorySettingsState();

const availableTools = computed(() =>
	Object.values(TOOL_REGISTRY).map((tool) => ({
		name: tool.name,
		description: tool.definition.description,
	})),
);

const workspaceId = computed(() => settingsCategoryTarget.value?.workspaceId ?? '');
const categoryId = computed(() => settingsCategoryTarget.value?.categoryId ?? '');

async function loadTarget(): Promise<void> {
	clearCategoryError();
	if (workspaceId.value && categoryId.value) {
		await loadCategorySettings(workspaceId.value, categoryId.value);
	}
}

onMounted(() => {
	void loadTarget();
});

watch(
	() => [workspaceId.value, categoryId.value] as const,
	() => {
		void loadTarget();
	},
);

async function handleSave(nextMetadata: CategoryMetadata): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await saveCategorySettings(workspaceId.value, categoryId.value, nextMetadata);
}

async function handleSaveTemplate(nextTemplate: string): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await saveCategoryTemplate(workspaceId.value, categoryId.value, nextTemplate);
}

async function handleClearTemplate(): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await clearCategoryTemplate(workspaceId.value, categoryId.value);
}

async function handleSaveAgent(target: string, agent: StageAgent): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await saveCategoryAgent(workspaceId.value, categoryId.value, target, agent);
}

async function handleRemoveAgent(agentName: string): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await removeCategoryAgent(workspaceId.value, categoryId.value, agentName);
}

async function handleSetDataEntry(key: string, value: string): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await setCategoryDataEntry(workspaceId.value, categoryId.value, key, value);
}

async function handleRemoveDataKey(key: string): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await removeCategoryDataKey(workspaceId.value, categoryId.value, key);
}

async function handleClearData(): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await clearCategoryData(workspaceId.value, categoryId.value);
}

async function handleClearReminders(): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await clearCategoryReminders(workspaceId.value, categoryId.value);
}

async function handleRemove(): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	const ok = await deleteCategory(workspaceId.value, categoryId.value);
	if (ok) {
		emit('back');
	}
}

async function handleOpenFolder(): Promise<void> {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	await openCategoryFolder(workspaceId.value, categoryId.value);
}
</script>

<template>
	<main class="settings-view">
		<ErrorBanner :message="error" />

		<CategorySettings
			:workspace-id="workspaceId"
			:category-id="categoryId"
			:metadata="metadata"
			:template="template"
			:agents="agents"
			:available-tools="availableTools"
			:data="data"
			:reminder-count="reminderCount"
			:loading="loading"
			:saving="saving"
			:saving-template="savingTemplate"
			:saved-template="savedTemplate"
			:saving-agent="savingAgent"
			:saving-data="savingData"
			:clearing-reminders="clearingReminders"
			:saved="saved"
			:removing="removing"
			@save="handleSave"
			@save-template="handleSaveTemplate"
			@clear-template="handleClearTemplate"
			@save-agent="handleSaveAgent"
			@remove-agent="handleRemoveAgent"
			@set-data-entry="handleSetDataEntry"
			@remove-data-key="handleRemoveDataKey"
			@clear-data="handleClearData"
			@clear-reminders="handleClearReminders"
			@remove="handleRemove"
			@open-folder="handleOpenFolder"
			@back="emit('back')"
		/>
	</main>
</template>

<style scoped>
.settings-view {
	max-width: 1120px;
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