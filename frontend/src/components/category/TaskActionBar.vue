<script setup lang="ts">
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import type { Stage } from '@core/pipeline/utils.js';
import TaskContentLabel from '@/components/common/TaskContentLabel.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		task: InstanceSummary | null;
		allowedTransitions: readonly Stage[];
		stageColors?: Readonly<Record<string, string>>;
		busy?: boolean;
	}>(),
	{
		stageColors: () => ({}),
		busy: false,
	},
);

const emit = defineEmits<{
	open: [taskId: string];
	transition: [targetStage: Stage];
}>();

function getStageDotStyle(stage: Stage): Record<string, string> | undefined {
	const color = props.stageColors?.[stage];
	return color ? { backgroundColor: color } : undefined;
}
</script>

<template>
	<div
		class="task-action-bar"
		:class="{ placeholder: !task }"
		role="toolbar"
		aria-label="Focused task actions"
		@click.stop
	>
		<template v-if="task">
			<div class="focused-info">
				<span
					class="focused-stage"
					:style="stageColors?.[task.stage] ? { borderColor: stageColors[task.stage] } : undefined"
				>
					<span
						v-if="stageColors?.[task.stage]"
						class="stage-dot"
						:style="getStageDotStyle(task.stage)"
					/>
					{{ task.stage }}
				</span>
				<TaskContentLabel
					class="focused-title"
					:content="task.content"
					:fallback="task.id"
					show-tooltip
				/>
				<UiButton
					variant="primary"
					size="xs"
					icon="external-link"
					tooltip="Open task"
					aria-label="Open task"
					:disabled="busy"
					class="open-task-btn"
					@click="emit('open', task.id)"
				/>
			</div>

			<div
				v-if="allowedTransitions.length > 0"
				class="transition-group"
				role="group"
				aria-label="Move to stage"
			>
				<span class="group-label">Move to</span>
				<UiButton
					v-for="target in allowedTransitions"
					:key="target"
					variant="secondary"
					size="sm"
					:disabled="busy"
					:tooltip="`Move to ${target}`"
					class="bar-btn-stage"
					@click="emit('transition', target)"
				>
					<span v-if="stageColors?.[target]" class="stage-dot" :style="getStageDotStyle(target)" />
					<span>{{ target }}</span>
				</UiButton>
			</div>
		</template>

		<div v-else class="placeholder-content">
			<span class="placeholder-text">Click a task to focus it and see available actions. Double-click to open.</span>
		</div>
	</div>
</template>

<style scoped>
.task-action-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
	flex-wrap: wrap;
	min-height: 2.5rem;
	box-sizing: border-box;
	padding: 0.4rem 0.75rem;
	border: 1px solid var(--accent-border);
	border-radius: var(--radius-md);
	background: var(--accent-bg);
}

.task-action-bar.placeholder {
	border-color: color-mix(in srgb, var(--border) 80%, transparent);
	background: color-mix(in srgb, var(--code-bg) 55%, transparent);
	backdrop-filter: blur(8px);
	-webkit-backdrop-filter: blur(8px);
}

.placeholder-content {
	display: flex;
	align-items: center;
	min-height: 1.6rem;
}

.placeholder-text {
	font-size: 0.8rem;
	color: var(--text);
	opacity: 0.75;
}

.focused-info {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	min-width: 0;
	flex: 1 1 220px;
}

.focused-title {
	flex: 1;
	min-width: 0;
	font-size: 0.88rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.open-task-btn {
	flex-shrink: 0;
}

.focused-stage {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	font-size: 0.75rem;
	padding: 0.1rem 0.45rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	flex-shrink: 0;
}

.stage-dot {
	width: 0.5rem;
	height: 0.5rem;
	border-radius: var(--radius-pill);
	flex-shrink: 0;
}

.transition-group {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	flex-wrap: wrap;
}

.group-label {
	font-size: 0.75rem;
	color: var(--text);
	margin-right: 0.1rem;
}
</style>
