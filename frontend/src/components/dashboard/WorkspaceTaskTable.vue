<script setup lang="ts">
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		tasks: readonly InstanceSummary[];
		categoryTitles?: Record<string, string>;
	}>(),
	{
		categoryTitles: () => ({}),
	},
);

const emit = defineEmits<{
	select: [task: InstanceSummary];
}>();

function resolveCategoryLabel(categoryId: string): string {
	return props.categoryTitles[categoryId] ?? categoryId;
}

function resolveTaskTitle(task: InstanceSummary): string {
	return task.title.trim() || task.id;
}

const STAGE_DOT_COLORS: Record<string, string> = {
	pending: '#64748b',
	active: '#06b6d4',
	paused: '#f59e0b',
	completed: '#10b981',
	archived: '#8b5cf6',
};

function stageDotColor(stage: string): string {
	return STAGE_DOT_COLORS[stage.toLowerCase()] ?? 'var(--text)';
}
</script>

<template>
	<div class="table-wrap">
		<table class="tasks-table">
			<thead>
				<tr>
					<th scope="col">Task</th>
					<th scope="col" class="col-category">Category</th>
					<th scope="col" class="col-stage">Stage</th>
					<th scope="col" class="col-actions">
						<span class="sr-only">Preview</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr
					v-for="task in tasks"
					:key="`${task.category}:${task.stage}:${task.id}`"
					class="task-row"
					tabindex="0"
					@click="emit('select', task)"
					@keydown.enter.prevent="emit('select', task)"
					@keydown.space.prevent="emit('select', task)"
				>
					<td class="cell-title">
						<span class="task-title">{{ resolveTaskTitle(task) }}</span>
						<span class="mobile-meta">
							<span>{{ resolveCategoryLabel(task.category) }}</span>
							<span aria-hidden="true">·</span>
							<span class="stage-badge">
								<span class="stage-dot" :style="{ backgroundColor: stageDotColor(task.stage) }" aria-hidden="true" />
								<span>{{ task.stage }}</span>
							</span>
						</span>
					</td>
					<td class="col-category">{{ resolveCategoryLabel(task.category) }}</td>
					<td class="col-stage">
						<span class="stage-badge">
							<span class="stage-dot" :style="{ backgroundColor: stageDotColor(task.stage) }" aria-hidden="true" />
							<span>{{ task.stage }}</span>
						</span>
					</td>
					<td class="col-actions">
						<UiButton
							variant="ghost"
							size="xs"
							icon="task"
							tooltip="View markdown document"
							aria-label="View markdown document"
							class="btn-preview"
							@click.stop="emit('select', task)"
						/>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<style scoped>
.table-wrap {
	width: 100%;
	border: 1px solid color-mix(in srgb, var(--border) 85%, rgba(255, 255, 255, 0.14));
	border-radius: var(--radius-md);
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--code-bg) 78%, transparent),
		color-mix(in srgb, var(--bg) 70%, transparent)
	);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	box-shadow: var(--card-shadow);
	overflow: hidden;
}

.tasks-table {
	width: 100%;
	border-collapse: collapse;
	font-size: 0.9rem;
	text-align: left;
}

.tasks-table thead {
	background: var(--code-bg);
	border-bottom: 1px solid var(--border);
}

.tasks-table th {
	padding: 0.55rem 0.75rem;
	font-size: 0.78rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.03em;
	color: var(--text);
}

.task-row {
	border-bottom: 1px solid var(--border);
	cursor: pointer;
	transition: background-color 0.12s ease;
}

.task-row:last-child {
	border-bottom: none;
}

.task-row:hover,
.task-row:focus-visible {
	background: var(--accent-bg);
	outline: none;
}

.tasks-table td {
	padding: 0.6rem 0.75rem;
	vertical-align: middle;
	color: var(--text-h);
}

.cell-title {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	min-width: 0;
}

.task-title {
	font-weight: 500;
	word-break: break-word;
}

.mobile-meta {
	display: none;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.78rem;
	color: var(--text);
}

.col-category {
	color: var(--text);
	white-space: nowrap;
}

.col-stage {
	white-space: nowrap;
}

.stage-badge {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.15rem 0.55rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: color-mix(in srgb, var(--code-bg) 80%, transparent);
	color: var(--text-h);
	font-size: 0.78rem;
	font-weight: 500;
}

.stage-dot {
	width: 0.48rem;
	height: 0.48rem;
	border-radius: var(--radius-pill);
	flex-shrink: 0;
}

.col-actions {
	width: 1%;
	white-space: nowrap;
	text-align: right;
}

.btn-preview {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0.35rem 0.5rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	cursor: pointer;
	font-size: 0.85rem;
}

.btn-preview:hover {
	border-color: var(--accent);
	color: var(--accent);
}

.sr-only {
	position: absolute;
	width: 1px;
	height: 1px;
	padding: 0;
	margin: -1px;
	overflow: hidden;
	clip: rect(0, 0, 0, 0);
	white-space: nowrap;
	border: 0;
}

@media (max-width: 600px) {
	.col-category,
	.col-stage {
		display: none;
	}

	.mobile-meta {
		display: flex;
		flex-wrap: wrap;
	}
}
</style>
