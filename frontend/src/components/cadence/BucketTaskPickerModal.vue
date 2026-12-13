<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { EnergyBucket } from '@core/file-api/WorkspaceFileApi.js';
import type { InstanceListing } from '@core/pipeline/instances/types.js';
import { getPipelineService } from '@/services/tauriApp.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiModal from '@/components/ui/UiModal.vue';

const props = defineProps<{
	open: boolean;
	workspaceId: string | null;
	targetBucket: EnergyBucket | null;
	existingKeys: ReadonlySet<string>;
}>();

const emit = defineEmits<{
	close: [];
	select: [category: string, id: string];
}>();

const query = ref('');
const loading = ref(false);
const error = ref<string | null>(null);
const tasks = ref<InstanceListing[]>([]);

const bucketLabel = computed(() => {
	switch (props.targetBucket) {
		case 'high':
			return 'High Energy';
		case 'medium':
			return 'Medium Energy';
		case 'low':
			return 'Low Energy';
		default:
			return 'Bucket';
	}
});

watch(
	() => props.open,
	async (isOpen) => {
		if (!isOpen || !props.workspaceId) return;
		query.value = '';
		loading.value = true;
		error.value = null;
		try {
			const service = await getPipelineService();
			const dashboard = await service.getWorkspaceDashboard(props.workspaceId);
			tasks.value = dashboard.instances.filter(
				(inst) => inst.stage !== 'completed' && inst.stage !== 'archived',
			);
		} catch (err) {
			error.value = err instanceof Error ? err.message : String(err);
		} finally {
			loading.value = false;
		}
	},
);

const filteredTasks = computed(() => {
	const needle = query.value.trim().toLowerCase();
	return tasks.value.filter((task) => {
		if (!needle) return true;
		return (
			task.title.toLowerCase().includes(needle) ||
			task.category.toLowerCase().includes(needle) ||
			task.id.toLowerCase().includes(needle) ||
			task.stage.toLowerCase().includes(needle)
		);
	});
});
</script>

<template>
	<UiModal
		:open="open"
		:title="`Add Task to ${bucketLabel}`"
		max-width="580px"
		@close="emit('close')"
	>
		<p class="picker-hint">
			Choose an existing task from your workspace to add to today's <strong>{{ bucketLabel }}</strong> bucket.
		</p>

		<UiInput
			v-model="query"
			placeholder="Search tasks by title, category, or stage…"
			aria-label="Search tasks"
		/>

		<ErrorBanner :message="error" />

		<p v-if="loading" class="picker-empty">Loading workspace tasks…</p>
		<p v-else-if="filteredTasks.length === 0" class="picker-empty">
			No matching active tasks found.
		</p>

		<ul v-else class="picker-list">
			<li v-for="task in filteredTasks" :key="`${task.category}:${task.id}`" class="picker-row">
				<div class="picker-info">
					<span class="picker-title">{{ task.title || task.id }}</span>
					<div class="picker-meta">
						<span>{{ task.category }}</span>
						<UiBadge>{{ task.stage }}</UiBadge>
						<UiBadge v-if="existingKeys.has(`${task.category}:${task.id}`)" variant="accent">
							In bucket today
						</UiBadge>
					</div>
				</div>
				<UiButton
					variant="primary"
					size="sm"
					icon="plus"
					@click="emit('select', task.category, task.id)"
				>
					{{ existingKeys.has(`${task.category}:${task.id}`) ? 'Move Here' : 'Add' }}
				</UiButton>
			</li>
		</ul>

		<template #footer>
			<UiButton variant="secondary" size="sm" @click="emit('close')">Cancel</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.picker-hint {
	margin: 0 0 var(--space-sm);
	font-size: 0.9rem;
	color: var(--text);
}

.picker-empty {
	margin: var(--space-lg) 0;
	text-align: center;
	color: var(--text);
}

.picker-list {
	list-style: none;
	padding: 0;
	margin: var(--space-md) 0 0;
	max-height: 360px;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.picker-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.picker-info {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	min-width: 0;
}

.picker-title {
	font-weight: 600;
	color: var(--text-h);
}

.picker-meta {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	font-size: 0.8rem;
	color: var(--text);
	flex-wrap: wrap;
}
</style>
