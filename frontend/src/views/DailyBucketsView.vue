<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { DailyBucketTask } from '@core/domain/CadenceService.js';
import type { EnergyBucket } from '@core/file-api/WorkspaceFileApi.js';
import type { PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import BucketTaskPickerModal from '@/components/cadence/BucketTaskPickerModal.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import { useCadenceState } from '@/state/cadenceState.js';

const props = defineProps<{
	workspaceId: string | null;
}>();

const emit = defineEmits<{
	back: [];
	openTask: [category: string, taskId: string, stage: string];
	openWins: [];
}>();

const {
	dailyBuckets,
	dailyBucketsLoading,
	dailyBucketsError,
	refreshDailyBuckets,
	addToBucket,
	removeFromBucket,
	carryOverYesterday,
} = useCadenceState();

const pickerBucket = ref<EnergyBucket | null>(null);
const draggingTask = ref<{ category: string; id: string } | null>(null);
const dragOverBucket = ref<EnergyBucket | null>(null);
const carryingOver = ref(false);

const COLUMNS: Array<{ id: EnergyBucket; label: string; hint: string }> = [
	{ id: 'high', label: 'High Energy', hint: 'Needs deep focus & full attention' },
	{ id: 'medium', label: 'Medium Energy', hint: 'Steady attention, routine progress' },
	{ id: 'low', label: 'Low Energy', hint: 'Little effort or motivation needed' },
];

const totalTodayCount = computed(() => {
	const state = dailyBuckets.value;
	if (!state) return 0;
	return state.high.length + state.medium.length + state.low.length;
});

const existingKeys = computed(() => {
	const set = new Set<string>();
	const state = dailyBuckets.value;
	if (!state) return set;
	for (const t of [...state.high, ...state.medium, ...state.low]) {
		set.add(`${t.category}:${t.id}`);
	}
	return set;
});

const headerActions = computed<PageHeaderAction[]>(() => {
	const actions: PageHeaderAction[] = [
		{
			label: "Today's Wins",
			icon: 'check',
			variant: 'secondary',
			onClick: () => emit('openWins'),
		},
	];
	if (dailyBuckets.value?.hasPreviousDay && totalTodayCount.value === 0) {
		actions.unshift({
			label: 'Continue from Yesterday',
			icon: 'reset',
			variant: 'primary',
			loading: carryingOver.value,
			onClick: handleCarryOver,
		});
	}
	return actions;
});

function tasksForBucket(bucket: EnergyBucket): readonly DailyBucketTask[] {
	return dailyBuckets.value?.[bucket] ?? [];
}

async function handleCarryOver(): Promise<void> {
	if (!props.workspaceId) return;
	carryingOver.value = true;
	try {
		await carryOverYesterday(props.workspaceId);
	} finally {
		carryingOver.value = false;
	}
}

async function handlePickerSelect(category: string, id: string): Promise<void> {
	if (!props.workspaceId || !pickerBucket.value) return;
	const target = pickerBucket.value;
	pickerBucket.value = null;
	await addToBucket(props.workspaceId, target, category, id);
}

async function handleRemove(task: DailyBucketTask): Promise<void> {
	if (!props.workspaceId) return;
	await removeFromBucket(props.workspaceId, task.category, task.id);
}

function onDragStart(task: DailyBucketTask): void {
	draggingTask.value = { category: task.category, id: task.id };
}

function onDragEnd(): void {
	draggingTask.value = null;
	dragOverBucket.value = null;
}

async function onDrop(bucket: EnergyBucket): Promise<void> {
	const dragged = draggingTask.value;
	draggingTask.value = null;
	dragOverBucket.value = null;
	if (!dragged || !props.workspaceId) return;
	await addToBucket(props.workspaceId, bucket, dragged.category, dragged.id);
}

onMounted(() => {
	if (props.workspaceId) {
		void refreshDailyBuckets(props.workspaceId);
	}
});

watch(
	() => props.workspaceId,
	(wid) => {
		if (wid) {
			void refreshDailyBuckets(wid);
		}
	},
);
</script>

<template>
	<div class="daily-buckets-view">
		<UiPageHeader
			title="Daily Buckets"
			:subtitle="dailyBuckets ? `Energy-sorted plan for ${dailyBuckets.date}` : 'Energy-sorted plan for today'"
			back-label="Back to Dashboard"
			:actions="headerActions"
			@back="emit('back')"
		/>

		<ErrorBanner :message="dailyBucketsError" />

		<p v-if="!workspaceId" class="empty-note">Select a workspace to use Daily Buckets.</p>

		<div v-else class="buckets-board" :aria-busy="dailyBucketsLoading">
			<section
				v-for="col in COLUMNS"
				:key="col.id"
				class="bucket-column"
				:class="{ 'drag-over': dragOverBucket === col.id }"
				@dragover.prevent="dragOverBucket = col.id"
				@dragleave="dragOverBucket = null"
				@drop.prevent="onDrop(col.id)"
			>
				<header class="bucket-header">
					<div class="bucket-title-row">
						<h2 class="bucket-title">{{ col.label }}</h2>
						<UiBadge>{{ tasksForBucket(col.id).length }}</UiBadge>
					</div>
					<p class="bucket-hint">{{ col.hint }}</p>
				</header>

				<div class="bucket-cards">
					<p v-if="tasksForBucket(col.id).length === 0" class="bucket-empty">
						No tasks in this bucket yet.
					</p>

					<article
						v-for="task in tasksForBucket(col.id)"
						:key="`${task.category}:${task.id}`"
						class="bucket-card"
						draggable="true"
						title="Double-click to open task"
						@dragstart="onDragStart(task)"
						@dragend="onDragEnd"
						@dblclick="emit('openTask', task.category, task.id, task.instance.stage)"
					>
						<div class="card-top">
							<span class="card-title">{{ task.instance.title || task.id }}</span>
							<UiButton
								variant="ghost"
								size="sm"
								icon="close"
								aria-label="Remove from bucket"
								@click.stop="handleRemove(task)"
							/>
						</div>
						<div class="card-meta">
							<span>{{ task.category }}</span>
							<UiBadge
								:variant="task.instance.stage === 'completed' ? 'accent' : 'default'"
							>
								{{ task.instance.stage }}
							</UiBadge>
						</div>
					</article>
				</div>

				<footer class="bucket-footer">
					<UiButton
						variant="secondary"
						size="sm"
						icon="plus"
						class="add-task-btn"
						@click="pickerBucket = col.id"
					>
						Add Task
					</UiButton>
				</footer>
			</section>
		</div>

		<BucketTaskPickerModal
			:open="pickerBucket !== null"
			:workspace-id="workspaceId"
			:target-bucket="pickerBucket"
			:existing-keys="existingKeys"
			@close="pickerBucket = null"
			@select="handlePickerSelect"
		/>
	</div>
</template>

<style scoped>
.daily-buckets-view {
	max-width: 1280px;
	width: 100%;
	min-width: 0;
	margin: 0 auto;
	padding: var(--space-sm) var(--space-md) var(--space-xl);
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.empty-note {
	color: var(--text);
}

.buckets-board {
	display: grid;
	grid-template-columns: repeat(3, minmax(210px, 1fr));
	gap: var(--space-md);
	align-items: start;
	width: 100%;
	min-width: 0;
	overflow-x: auto;
	padding-bottom: var(--space-xs);
}

@media (max-width: 760px) {
	.daily-buckets-view {
		padding: var(--space-sm) var(--space-md);
	}

	.buckets-board {
		grid-template-columns: 1fr;
		overflow-x: visible;
	}
}

.bucket-column {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding: var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-lg);
	background: var(--code-bg);
	min-height: 280px;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.bucket-column.drag-over {
	border-color: var(--accent);
	background: var(--accent-bg);
}

.bucket-header {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid var(--border);
}

.bucket-title-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.bucket-title {
	margin: 0;
	font-size: 1rem;
	color: var(--text-h);
}

.bucket-hint {
	margin: 0;
	font-size: 0.8rem;
	color: var(--text);
}

.bucket-cards {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	flex: 1;
}

.bucket-empty {
	margin: var(--space-md) 0;
	font-size: 0.85rem;
	color: var(--text);
	text-align: center;
}

.bucket-card {
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	cursor: grab;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	transition: border-color 0.15s ease;
}

.bucket-card:hover {
	border-color: var(--accent-border);
}

.card-top {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-xs);
}

.card-title {
	font-weight: 600;
	color: var(--text-h);
	word-break: break-word;
}

.card-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	font-size: 0.8rem;
	color: var(--text);
}

.bucket-footer {
	padding-top: var(--space-xs);
}

.add-task-btn {
	width: 100%;
	justify-content: center;
}
</style>
