<script setup lang="ts">
import { computed, onMounted } from 'vue';
import type { ThemeColorKey } from '@core/config/theme.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import WorkspaceList from '@/components/settings/WorkspaceList.vue';
import AddWorkspaceForm from '@/components/settings/AddWorkspaceForm.vue';
import IntegrationList from '@/components/settings/IntegrationList.vue';
import IntegrationForm from '@/components/settings/IntegrationForm.vue';
import AppSettingsSummary from '@/components/settings/AppSettingsSummary.vue';
import ThemePresetPicker from '@/components/theme/ThemePresetPicker.vue';
import ThemeColorEditor from '@/components/theme/ThemeColorEditor.vue';
import ThemeStyleEditor from '@/components/theme/ThemeStyleEditor.vue';
import LanTransferSettings from '@/components/lan-transfer/LanTransferSettings.vue';
import AiQueueSettingsLink from '@/components/settings/AiQueueSettingsLink.vue';
import SttSettings from '@/components/settings/SttSettings.vue';
import {
	useAppState,
	type IntegrationPayload,
	type NewIntegrationInput,
	type NewWorkspaceInput,
} from '@/state/appState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useSttState } from '@/state/sttState.js';
import { useThemeState } from '@/state/themeState.js';

const emit = defineEmits<{
	back: [];
}>();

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
	saving: themeSaving,
	selectPreset,
	setColorOverride,
	clearColorOverride,
	setRadius,
	setFontFamily,
	setFontSize,
	setPadding,
	resetTheme,
} = useThemeState();

const hasThemeOverrides = computed(() => Object.keys(colorOverrides.value).length > 0);

onMounted(() => {
	const load = !state.initialized ? initializeAppState() : loadAppSettings();
	void load.then(() => refreshIntegrationSecrets());
	void loadSttSettings();
});

async function handleAddWorkspace(payload: NewWorkspaceInput): Promise<void> {
	await addWorkspace(payload);
}

async function handleSelectWorkspace(id: string): Promise<void> {
	await selectWorkspace(id);
}

async function handleRemoveWorkspace(id: string): Promise<void> {
	await removeWorkspace(id);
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
			<div>
				<h1>App Settings</h1>
				<p class="subtitle">Manage workspaces, theme, and app configuration.</p>
			</div>
			<div class="header-actions">
				<button type="button" class="btn-secondary" :disabled="state.loading" @click="loadAppSettings">
					Reload
				</button>
				<button type="button" class="btn-primary" @click="emit('back')">
					Back to Dashboard
				</button>
			</div>
		</header>

		<ErrorBanner :message="state.error" />

		<WorkspaceList
			:workspaces="state.settings?.workspaces ?? {}"
			:active-workspace-id="state.activeWorkspaceId"
			:loading="state.loading"
			@select="handleSelectWorkspace"
			@configure="openWorkspaceSettings"
			@remove="handleRemoveWorkspace"
		/>

		<AddWorkspaceForm :loading="state.loading" @submit="handleAddWorkspace" />

		<IntegrationList
			:integrations="state.integrations"
			:selected-integration-id="state.selectedIntegrationId"
			:configured-secrets="state.configuredSecrets"
			:loading="state.loading"
			@select="handleSelectIntegration"
			@update="handleUpdateIntegration"
			@remove="handleRemoveIntegration"
		/>

		<section class="add-integration-card" aria-labelledby="add-integration-heading">
			<h2 id="add-integration-heading">Add AI Integration</h2>
			<IntegrationForm
				mode="add"
				:loading="state.loading"
				@add="handleAddIntegration"
			/>
		</section>

		<LanTransferSettings />

		<SttSettings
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

		<AiQueueSettingsLink @open="navigateTo('ai-queue')" />

		<section class="flex flex-col gap-5 rounded-lg border border-border p-4 text-left" aria-labelledby="theme-section-heading">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 id="theme-section-heading" class="m-0 text-lg font-semibold text-heading">
						Theme
					</h2>
					<p class="mt-0.5 text-sm text-text">
						Choose a preset or customize individual colours. Changes save automatically.
					</p>
				</div>
				<button
					type="button"
					:disabled="themeSaving"
					class="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-heading hover:border-accent-border cursor-pointer disabled:cursor-default disabled:opacity-55"
					@click="handleResetTheme"
				>
					<AppIcon name="reset" />
					<span>Reset to Default</span>
				</button>
			</div>

			<ThemePresetPicker
				:presets="presets"
				:active-preset-name="activePresetName"
				:has-overrides="hasThemeOverrides"
				:disabled="themeSaving"
				@select="handleSelectPreset"
			/>

			<ThemeColorEditor
				:colors="resolvedTheme.colors"
				:overrides="colorOverrides"
				:disabled="themeSaving"
				@change="handleChangeColor"
				@clear="handleClearColor"
			/>

			<ThemeStyleEditor
				:radius="resolvedTheme.radiusPreset"
				:font-family="resolvedTheme.fontFamilyKey"
				:font-size="resolvedTheme.fontSizeKey"
				:padding="resolvedTheme.paddingKey"
				:disabled="themeSaving"
				@change-radius="(v) => void setRadius(v)"
				@change-font-family="(v) => void setFontFamily(v)"
				@change-font-size="(v) => void setFontSize(v)"
				@change-padding="(v) => void setPadding(v)"
			/>
		</section>

		<AppSettingsSummary :settings="state.settings" />
	</main>
</template>

<style scoped>
.settings-view {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: 1.5rem 1rem 3rem;
	display: flex;
	flex-direction: column;
	gap: 1.25rem;
	box-sizing: border-box;
}

.settings-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
	text-align: left;
}

.settings-header h1 {
	margin: 0;
	font-size: 1.5rem;
	letter-spacing: -0.02em;
}

.subtitle {
	margin: 0.25rem 0 0;
	font-size: 0.9rem;
}

.header-actions {
	display: flex;
	gap: 0.5rem;
}

button {
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.add-integration-card {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	padding: 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	text-align: left;
}

.add-integration-card h2 {
	margin: 0;
	font-size: 1.1rem;
}

button:hover:not(:disabled) {
	border-color: var(--accent);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}
</style>
