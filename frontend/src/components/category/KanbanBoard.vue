<script setup lang="ts">
import { computed } from 'vue';
import type { InstanceListing } from '@core/pipeline/instances/types.js';
import type { Stage } from '@core/pipeline/utils.js';
import KanbanColumn from '@/components/category/KanbanColumn.vue';

const props = withDefaults(
	defineProps<{
		stages: readonly Stage[];
		instances: readonly InstanceListing[];
		focusedTaskId: string | null;
		stageColors?: Readonly<Record<string, string>>;
		busy?: boolean;
	}>(),
	{
		stageColors: () => ({}),
		busy: false,
	},
);

const emit = defineEmits<{
	focusTask: [taskId: string];
	openTask: [taskId: string];
	updateStageColor: [stage: Stage, color: string | null];
	clearFocus: [];
}>();

const instancesByStage = computed(() => {
	const grouped: Record<string, InstanceListing[]> = {};
	for (const stage of props.stages) {
		grouped[stage] = [];
	}
	for (const item of props.instances) {
		if (!grouped[item.stage]) {
			grouped[item.stage] = [];
		}
		grouped[item.stage].push(item);
	}
	return grouped;
});
</script>

<template>
	<div class="kanban-board" @click="emit('clearFocus')">
		<KanbanColumn
			v-for="stage in stages"
			:key="stage"
			:stage="stage"
			:instances="instancesByStage[stage] ?? []"
			:focused-task-id="focusedTaskId"
			:color="stageColors?.[stage]"
			:busy="busy"
			@focus-task="emit('focusTask', $event)"
			@open-task="emit('openTask', $event)"
			@update-color="(s, c) => emit('updateStageColor', s, c)"
		/>
	</div>
</template>

<style scoped>
.kanban-board {
	flex: 1;
	min-height: 0;
	display: flex;
	align-items: stretch;
	gap: 0.85rem;
	overflow-x: auto;
	padding-bottom: 0.5rem;
	scrollbar-width: thin;
	scrollbar-color: var(--border) transparent;
}

.kanban-board::-webkit-scrollbar {
	height: 6px;
}

.kanban-board::-webkit-scrollbar-track {
	background: transparent;
}

.kanban-board::-webkit-scrollbar-thumb {
	background: var(--border);
	border-radius: var(--radius-pill);
}

.kanban-board::-webkit-scrollbar-thumb:hover {
	background: var(--accent-border);
}
</style>
