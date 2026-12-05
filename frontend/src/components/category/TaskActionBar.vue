<script setup lang="ts">
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import type { Stage } from '@core/pipeline/utils.js';
import AppIcon from '@/components/common/AppIcon.vue';
import TaskContentLabel from '@/components/common/TaskContentLabel.vue';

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
	delete: [taskId: string];
	clearFocus: [];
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
	>
		<template v-if="task">
			<div class="focused-info">
				<span class="focused-label">Focused</span>
				<TaskContentLabel
					class="focused-title"
					:content="task.content"
					:fallback="task.id"
					show-tooltip
				/>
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
			</div>

			<div class="action-groups">
				<button
					type="button"
					class="bar-btn bar-btn-primary"
					:disabled="busy"
					title="Open task"
					@click="emit('open', task.id)"
				>
					<AppIcon name="external-link" />
					<span>Open</span>
				</button>

				<div
					v-if="allowedTransitions.length > 0"
					class="transition-group"
					role="group"
					aria-label="Move to stage"
				>
					<span class="group-label">Move to</span>
					<button
						v-for="target in allowedTransitions"
						:key="target"
						type="button"
						class="bar-btn bar-btn-stage"
						:disabled="busy"
						:title="`Move to ${target}`"
						@click="emit('transition', target)"
					>
						<span v-if="stageColors?.[target]" class="stage-dot" :style="getStageDotStyle(target)" />
						<span>{{ target }}</span>
					</button>
				</div>

				<button
					type="button"
					class="bar-btn bar-btn-danger"
					:disabled="busy"
					title="Delete task"
					@click="emit('delete', task.id)"
				>
					<AppIcon name="trash" />
					<span>Delete</span>
				</button>

				<button
					type="button"
					class="bar-btn bar-btn-icon"
					:disabled="busy"
					title="Clear focus (Esc)"
					aria-label="Clear focus"
					@click="emit('clearFocus')"
				>
					<AppIcon name="close" />
				</button>
			</div>
		</template>

		<div v-else class="placeholder-content">
			<span class="placeholder-text" style="padding-top: 3px; padding-bottom: 2px;">Click a task to focus it and see available actions. Double-click to open.</span>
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
	border-color: var(--border);
	border-style: dashed;
	background: transparent;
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
	flex: 1 1 200px;
}

.focused-label {
	font-size: 0.72rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--accent);
	flex-shrink: 0;
}

.focused-title {
	font-size: 0.88rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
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

.action-groups {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	flex-wrap: wrap;
}

.transition-group {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	flex-wrap: wrap;
	padding: 0 0.35rem;
	border-left: 1px solid var(--border);
	border-right: 1px solid var(--border);
}

.group-label {
	font-size: 0.75rem;
	color: var(--text);
	margin-right: 0.1rem;
}

.bar-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.25rem 0.55rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.8rem;
	line-height: 1.25;
	cursor: pointer;
}

.bar-btn:hover:not(:disabled) {
	border-color: var(--accent-border);
}

.bar-btn:disabled {
	opacity: 0.55;
	cursor: not-allowed;
}

.bar-btn-primary {
	border-color: var(--accent-border);
	font-weight: 500;
}

.bar-btn-danger:hover:not(:disabled) {
	border-color: #ef4444;
	color: #ef4444;
}

.bar-btn-icon {
	padding: 0.25rem 0.4rem;
}
</style>
