<script setup lang="ts">
import UiCard from '@/components/ui/UiCard.vue';
import StageListEditor from '@/components/settings/StageListEditor.vue';
import StageTransitionsEditor from '@/components/settings/StageTransitionsEditor.vue';
import SidebarStagesEditor from '@/components/settings/SidebarStagesEditor.vue';

defineProps<{
	stages: string[];
	transitions?: Record<string, string[]>;
	sidebarStages?: string[];
	disabled: boolean;
}>();

const emit = defineEmits<{
	'update:stages': [stages: string[]];
	'update:transitions': [transitions: Record<string, string[]> | undefined];
	'update:sidebarStages': [sidebarStages: string[] | undefined];
}>();
</script>

<template>
	<div class="settings-section-stack">
		<UiCard padding="md" class="settings-card" aria-labelledby="cat-stages-heading">
			<h2 id="cat-stages-heading">Stages</h2>
			<StageListEditor
				:stages="stages"
				:disabled="disabled"
				@update:stages="emit('update:stages', $event)"
			/>
		</UiCard>

		<UiCard padding="md" class="settings-card" aria-labelledby="cat-transitions-heading">
			<h2 id="cat-transitions-heading">Stage Transitions</h2>
			<StageTransitionsEditor
				:stages="stages"
				:transitions="transitions"
				:disabled="disabled"
				@update:transitions="emit('update:transitions', $event)"
			/>
		</UiCard>

		<UiCard padding="md" class="settings-card" aria-labelledby="cat-sidebar-stages-heading">
			<h2 id="cat-sidebar-stages-heading">Sidebar Stages</h2>
			<SidebarStagesEditor
				:stages="stages"
				:sidebar-stages="sidebarStages"
				:disabled="disabled"
				@update:sidebar-stages="emit('update:sidebarStages', $event)"
			/>
		</UiCard>
	</div>
</template>

<style scoped>
.settings-section-stack {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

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
