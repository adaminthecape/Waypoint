<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ThemeColorKey } from '@core/config/theme.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCategorizedNav from '@/components/ui/UiCategorizedNav.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import {
	APP_SETTINGS_CATEGORIES,
	APP_SETTINGS_SEARCH_ITEMS,
	type AppSettingsCategoryId,
} from '@/components/settings/appSettingsRegistry.js';
import type { CloudTestStatus } from '@/components/settings/AddWorkspaceForm.vue';
import WorkspacesSettingsSection from '@/components/settings/sections/WorkspacesSettingsSection.vue';
import AiIntegrationsSettingsSection from '@/components/settings/sections/AiIntegrationsSettingsSection.vue';
import SpeechSettingsSection from '@/components/settings/sections/SpeechSettingsSection.vue';
import LanTransferSettingsSection from '@/components/settings/sections/LanTransferSettingsSection.vue';
import ThemeSettingsSection from '@/components/settings/sections/ThemeSettingsSection.vue';
import SettingsFileSection from '@/components/settings/sections/SettingsFileSection.vue';
import {
	useAppState,
	type IntegrationPayload,
	type NewIntegrationInput,
	type NewWorkspaceInput,
} from '@/state/appState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useSttState } from '@/state/sttState.js';
import { useLanTransferState } from '@/state/lanTransferState.js';
import { useThemeState } from '@/state/themeState.js';
import { useCloudState } from '@/state/cloudState.js';

const emit = defineEmits<{
	back: [];
}>();

const activeCategory = ref<AppSettingsCategoryId>('workspaces');

const {
	state,
	initializeAppState,
	loadAppSettings,
	addWorkspace,
	removeWorkspace,
	selectWorkspace,
	selectIntegration,
	addIntegration,
	updateIntegration,
	removeIntegration,
	refreshIntegrationSecrets,
} = useAppState();

const { openWorkspaceSettings, navigateTo } = useNavigationState();
const {
	enabled: lanTransferEnabled,
	error: lanTransferError,
	toggleEnabled: toggleLanTransfer,
} = useLanTransferState();
const { cloudStates, reconnectCloudWorkspace, testCloudConnection } = useCloudState();
const testingCloud = ref(false);
const cloudTestResult = ref<CloudTestStatus | null>(null);
const addResetCount = ref(0);

const {
	state: sttState,
	loadSttSettings,
	setSpeechEnabled,
	selectSttModel,
	startRecording,
	stopAndTranscribe,
	openModelsFolder,
} = useSttState();

const {
	presets,
	resolvedTheme,
	activePresetName,
	colorOverrides,
	savedThemes,
	saving: themeSaving,
	selectPreset,
	setColorOverride,
	clearColorOverride,
	setRadius,
	setFontFamily,
	setFontSize,
	setPadding,
	resetTheme,
	saveCustomTheme,
	applySavedTheme,
	deleteSavedTheme,
} = useThemeState();

const hasThemeOverrides = computed(() => Object.keys(colorOverrides.value).length > 0);

onMounted(() => {
	const load = !state.initialized ? initializeAppState() : loadAppSettings();
	void load.then(() => refreshIntegrationSecrets());
	void loadSttSettings();
});

function handleSelectCategory(categoryId: string): void {
	activeCategory.value = categoryId as AppSettingsCategoryId;
}

async function handleAddWorkspace(payload: NewWorkspaceInput): Promise<void> {
	cloudTestResult.value = null;
	const ok = await addWorkspace(payload);
	if (ok) {
		addResetCount.value += 1;
	}
}

async function handleTestCloud(payload: { cloudUrl: string; serverKey: string }): Promise<void> {
	testingCloud.value = true;
	cloudTestResult.value = null;
	try {
		const res = await testCloudConnection(payload.cloudUrl, payload.serverKey);
		cloudTestResult.value = res.ok
			? { ok: true, message: 'Connected and authenticated with cloud server.' }
			: { ok: false, message: res.error };
	} finally {
		testingCloud.value = false;
	}
}

async function handleSelectWorkspace(id: string): Promise<void> {
	await selectWorkspace(id);
}

async function handleRemoveWorkspace(id: string): Promise<void> {
	await removeWorkspace(id);
}

async function handleReconnectWorkspace(id: string): Promise<void> {
	await reconnectCloudWorkspace(id);
}

async function handleSelectIntegration(id: string): Promise<void> {
	await selectIntegration(id);
}

async function handleAddIntegration(payload: NewIntegrationInput): Promise<void> {
	await addIntegration(payload);
}

async function handleUpdateIntegration(id: string, payload: IntegrationPayload): Promise<void> {
	await updateIntegration(id, payload);
}

async function handleRemoveIntegration(id: string): Promise<void> {
	await removeIntegration(id);
}

function handleSelectPreset(name: string): void {
	void selectPreset(name);
}

function handleChangeColor(key: ThemeColorKey, value: string): void {
	void setColorOverride(key, value);
}

function handleClearColor(key: ThemeColorKey): void {
	void clearColorOverride(key);
}

function handleResetTheme(): void {
	void resetTheme();
}

function handleToggleSttRecord(): void {
	if (sttState.phase === 'recording') {
		void stopAndTranscribe();
	} else if (sttState.phase === 'idle') {
		void startRecording();
	}
}
</script>

<template>
	<main class="settings-view">
		<header class="settings-header">
			<UiHeading
				:level="1"
				subtitle="Manage workspaces, AI integrations, speech, theme, and app configuration."
			>
				App Settings
			</UiHeading>
			<div class="header-actions">
				<UiButton
					variant="secondary"
					icon="reset"
					:disabled="state.loading"
					@click="loadAppSettings"
				>
					Reload
				</UiButton>
				<UiButton
					variant="primary"
					icon="arrow-left"
					@click="emit('back')"
				>
					Back to Dashboard
				</UiButton>
			</div>
		</header>

		<ErrorBanner :message="state.error" />

		<UiCategorizedNav
			:model-value="activeCategory"
			:categories="APP_SETTINGS_CATEGORIES"
			:search-items="APP_SETTINGS_SEARCH_ITEMS"
			search-placeholder="Search settings..."
			empty-search-text="No matching settings options found."
			nav-label="App settings categories"
			@update:model-value="handleSelectCategory"
		>
			<WorkspacesSettingsSection
				v-if="activeCategory === 'workspaces'"
				:workspaces="state.settings?.workspaces ?? {}"
				:active-workspace-id="state.activeWorkspaceId"
				:cloud-states="cloudStates"
				:loading="state.loading"
				:testing-cloud="testingCloud"
				:cloud-test-result="cloudTestResult"
				:add-reset-count="addResetCount"
				@select="handleSelectWorkspace"
				@configure="openWorkspaceSettings"
				@remove="handleRemoveWorkspace"
				@reconnect="handleReconnectWorkspace"
				@test-cloud="handleTestCloud"
				@add="handleAddWorkspace"
			/>

			<AiIntegrationsSettingsSection
				v-else-if="activeCategory === 'ai'"
				:integrations="state.integrations"
				:selected-integration-id="state.selectedIntegrationId"
				:configured-secrets="state.configuredSecrets"
				:loading="state.loading"
				@select="handleSelectIntegration"
				@update="handleUpdateIntegration"
				@remove="handleRemoveIntegration"
				@add="handleAddIntegration"
				@open-queue="navigateTo('ai-queue')"
			/>

			<SpeechSettingsSection
				v-else-if="activeCategory === 'speech'"
				:speech-enabled="sttState.speechEnabled"
				:selected-model="sttState.selectedModel"
				:models="sttState.models"
				:phase="sttState.phase"
				:loading="sttState.loading"
				:error="sttState.error"
				:last-transcript="sttState.lastTranscript"
				@toggle-speech="setSpeechEnabled"
				@select-model="selectSttModel"
				@reload="loadSttSettings"
				@open-folder="openModelsFolder"
				@toggle-test-record="handleToggleSttRecord"
			/>

			<LanTransferSettingsSection
				v-else-if="activeCategory === 'lan-transfer'"
				:enabled="lanTransferEnabled"
				:error="lanTransferError"
				@toggle="toggleLanTransfer"
			/>

			<ThemeSettingsSection
				v-else-if="activeCategory === 'theme'"
				:presets="presets"
				:active-preset-name="activePresetName"
				:colors="resolvedTheme.colors"
				:color-overrides="colorOverrides"
				:has-overrides="hasThemeOverrides"
				:radius="resolvedTheme.radiusPreset"
				:font-family="resolvedTheme.fontFamilyKey"
				:font-size="resolvedTheme.fontSizeKey"
				:padding="resolvedTheme.paddingKey"
				:saved-themes="savedThemes"
				:disabled="themeSaving"
				@select-preset="handleSelectPreset"
				@change-color="handleChangeColor"
				@clear-color="handleClearColor"
				@change-radius="(v) => void setRadius(v)"
				@change-font-family="(v) => void setFontFamily(v)"
				@change-font-size="(v) => void setFontSize(v)"
				@change-padding="(v) => void setPadding(v)"
				@save-theme="(label) => void saveCustomTheme(label)"
				@apply-saved-theme="(id) => void applySavedTheme(id)"
				@delete-saved-theme="(id) => void deleteSavedTheme(id)"
				@reset="handleResetTheme"
			/>

			<SettingsFileSection
				v-else-if="activeCategory === 'config'"
				:settings="state.settings"
			/>
		</UiCategorizedNav>
	</main>
</template>

<style scoped>
.settings-view {
	max-width: 1120px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-lg) var(--space-md) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-lg);
	box-sizing: border-box;
}

.settings-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: var(--space-md);
	flex-wrap: wrap;
	text-align: left;
}

.header-actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-sm);
}
</style>
