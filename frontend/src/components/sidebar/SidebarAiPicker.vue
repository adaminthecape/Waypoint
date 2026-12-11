<script setup lang="ts">
import { computed } from 'vue';
import type { Integration } from '@core/config/app-config.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		integrations: Record<string, Integration>;
		selectedIntegrationId: string | null;
		selectedModel: string;
		models: readonly string[];
		modelsLoading?: boolean;
		modelsFallbackReason?: string | null;
		disabled?: boolean;
	}>(),
	{
		modelsLoading: false,
		modelsFallbackReason: null,
		disabled: false,
	},
);

const emit = defineEmits<{
	selectIntegration: [id: string];
	selectModel: [model: string];
	refreshModels: [];
}>();

const integrationIds = computed(() => Object.keys(props.integrations));

const modelOptions = computed(() => {
	const list = [...props.models];
	if (props.selectedModel && !list.includes(props.selectedModel)) {
		list.unshift(props.selectedModel);
	}
	return [...new Set(list)];
});

function handleIntegrationChange(event: Event): void {
	const value = (event.target as HTMLSelectElement).value;
	if (value && value !== props.selectedIntegrationId) {
		emit('selectIntegration', value);
	}
}

function handleModelChange(event: Event): void {
	const value = (event.target as HTMLSelectElement).value;
	if (value && value !== props.selectedModel) {
		emit('selectModel', value);
	}
}
</script>

<template>
	<div class="ai-picker" aria-label="Global AI selection">
		<div class="ai-picker-header">
			<span class="ai-picker-label">AI Model</span>
			<UiButton
				variant="ghost"
				size="xs"
				class="refresh-btn"
				:disabled="disabled || modelsLoading || !selectedIntegrationId"
				:tooltip="
					modelsFallbackReason
						? `Using fallback models (${modelsFallbackReason}). Click to retry.`
						: 'Refresh available models'
				"
				aria-label="Refresh available models"
				@click="emit('refreshModels')"
			>
				<AppIcon name="reset" :class="{ spinning: modelsLoading }" />
			</UiButton>
		</div>

		<p v-if="integrationIds.length === 0" class="ai-picker-empty">
			No integrations configured
		</p>

		<div v-else class="ai-picker-controls">
			<select
				class="ai-select"
				aria-label="Global AI integration"
				:value="selectedIntegrationId ?? ''"
				:disabled="disabled"
				@change="handleIntegrationChange"
			>
				<option v-if="!selectedIntegrationId" value="" disabled>
					Select integration...
				</option>
				<option v-for="id in integrationIds" :key="id" :value="id">
					{{ id }}
				</option>
			</select>

			<select
				class="ai-select"
				aria-label="Global AI model"
				:value="selectedModel"
				:disabled="disabled || !selectedIntegrationId || (modelsLoading && modelOptions.length === 0)"
				@change="handleModelChange"
			>
				<option v-if="modelsLoading && modelOptions.length === 0" value="" disabled>
					Loading models...
				</option>
				<option v-else-if="modelOptions.length === 0" value="" disabled>
					No models
				</option>
				<option v-for="model in modelOptions" :key="model" :value="model">
					{{ model }}
				</option>
			</select>
		</div>
	</div>
</template>

<style scoped>
.ai-picker {
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
	padding-bottom: 0.6rem;
	margin-bottom: 0.4rem;
	border-bottom: 1px solid var(--border);
}

.ai-picker-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 0.15rem;
}

.ai-picker-label {
	font-size: 0.7rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.06em;
	color: var(--text);
}

.refresh-btn {
	width: 1.4rem;
	height: 1.4rem;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-sm);
	border: 1px solid transparent;
	background: transparent;
	color: var(--text);
	font-size: 0.7rem;
	cursor: pointer;
}

.refresh-btn:hover:not(:disabled) {
	color: var(--text-h);
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.refresh-btn:disabled {
	opacity: 0.45;
	cursor: default;
}

.spinning {
	animation: ai-picker-spin 0.9s linear infinite;
}

@keyframes ai-picker-spin {
	from {
		transform: rotate(0deg);
	}
	to {
		transform: rotate(360deg);
	}
}

.ai-picker-empty {
	margin: 0;
	padding: 0.2rem 0.15rem;
	font-size: 0.8rem;
	opacity: 0.75;
}

.ai-picker-controls {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
}

.ai-select {
	width: 100%;
	min-width: 0;
	padding: 0.35rem 0.5rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--input-border);
	background: var(--input-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.8rem;
	line-height: 1.3;
	text-overflow: ellipsis;
	cursor: pointer;
}

.ai-select:hover:not(:disabled) {
	border-color: var(--accent-border);
}

.ai-select:focus {
	outline: none;
	border-color: var(--accent);
}

.ai-select:disabled {
	opacity: 0.6;
	cursor: default;
}
</style>
