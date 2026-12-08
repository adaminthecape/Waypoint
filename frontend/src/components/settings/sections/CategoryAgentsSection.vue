<script setup lang="ts">
import type { DeepReadonly } from 'vue';
import type { StageAgent } from '@core/llm/types.js';
import type { CategoryAgentEntry } from '@/state/categorySettingsState.js';
import UiCard from '@/components/ui/UiCard.vue';
import CategoryAgentsEditor, {
	type AvailableToolInfo,
} from '@/components/settings/CategoryAgentsEditor.vue';

defineProps<{
	stages: string[];
	agents: readonly DeepReadonly<CategoryAgentEntry>[];
	availableTools: readonly AvailableToolInfo[];
	disabled: boolean;
	saving?: boolean;
}>();

const emit = defineEmits<{
	save: [target: string, agent: StageAgent];
	remove: [target: string];
}>();
</script>

<template>
	<UiCard padding="md" class="settings-card" aria-labelledby="cat-agents-heading">
		<h2 id="cat-agents-heading">Agents</h2>
		<CategoryAgentsEditor
			:stages="stages"
			:agents="agents"
			:available-tools="availableTools"
			:disabled="disabled"
			:saving="saving"
			@save="(target, agent) => emit('save', target, agent)"
			@remove="emit('remove', $event)"
		/>
	</UiCard>
</template>

<style scoped>
.settings-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.settings-card h2 {
	margin: 0;
	font-size: 1.1rem;
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}
</style>
