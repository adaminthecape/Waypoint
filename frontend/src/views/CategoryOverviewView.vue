<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import AddTaskDialog from '@/components/category/AddTaskDialog.vue';
import KanbanBoard from '@/components/category/KanbanBoard.vue';
import TaskActionBar from '@/components/category/TaskActionBar.vue';
import { useCategoryOverviewState } from '@/state/categoryOverviewState.js';
import { useNavigationState } from '@/state/navigationState.js';

const emit = defineEmits<{
	back: [];
}>();

const { activeCategoryTarget, openCategorySettings, openTaskOverview } = useNavigationState();
const {
	metadata,
	instances,
	stages,
	stageColors,
	starterContent,
	focusedTaskId,
	focusedTask,
	focusedAllowedTransitions,
	loading,
	error,
	actionBusy,
	actionError,
	creatingTask,
	createTaskError,
	loadCategoryOverview,
	clearCategoryOverview,
	focusTask,
	updateStageColor,
	transitionFocusedTask,
	createTask,
	clearCreateTaskError,
	deleteFocusedTask,
} = useCategoryOverviewState();

const confirmDeleteOpen = ref(false);
const addTaskOpen = ref(false);

const workspaceId = computed(() => activeCategoryTarget.value?.workspaceId ?? '');
const categoryId = computed(() => activeCategoryTarget.value?.categoryId ?? '');
const displayError = computed(() => error.value ?? actionError.value);

function refreshOverview(): void {
	if (!workspaceId.value || !categoryId.value) {
		clearCategoryOverview();
		return;
	}
	void loadCategoryOverview(workspaceId.value, categoryId.value);
}

function handleKeydown(event: KeyboardEvent): void {
	if (
		event.key === 'Escape' &&
		focusedTaskId.value &&
		!confirmDeleteOpen.value &&
		!addTaskOpen.value
	) {
		focusTask(null);
	}
}

onMounted(() => {
	refreshOverview();
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	window.removeEventListener('keydown', handleKeydown);
});

watch(
	() => [workspaceId.value, categoryId.value] as const,
	() => {
		refreshOverview();
	},
);

function handleOpenSettings(): void {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	openCategorySettings(workspaceId.value, categoryId.value);
}

function handleOpenTask(taskId: string): void {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	openTaskOverview(workspaceId.value, categoryId.value, taskId);
}

function handleFocusTask(taskId: string): void {
	focusTask(taskId);
}

function handleClearFocus(): void {
	focusTask(null);
}

function handleUpdateStageColor(stage: Stage, color: string | null): void {
	void updateStageColor(stage, color);
}

function handleTransitionTask(targetStage: Stage): void {
	void transitionFocusedTask(targetStage);
}

function handleRequestDelete(): void {
	if (!focusedTask.value) {
		return;
	}
	confirmDeleteOpen.value = true;
}

async function handleConfirmDelete(): Promise<void> {
	confirmDeleteOpen.value = false;
	await deleteFocusedTask();
}

function openAddTaskDialog(): void {
	clearCreateTaskError();
	addTaskOpen.value = true;
}

function closeAddTaskDialog(): void {
	clearCreateTaskError();
	addTaskOpen.value = false;
}

async function handleCreateTask(payload: {
	content?: string;
	openAfterCreate: boolean;
}): Promise<void> {
	const created = await createTask(payload.content);
	if (created) {
		addTaskOpen.value = false;
		if (payload.openAfterCreate) {
			handleOpenTask(created.id);
		}
	}
}
</script>

<template>
	<main class="overview-page">
		<header class="overview-header">
			<div class="heading-group">
				<div class="title-row">
					<h1>{{ metadata?.title ?? categoryId }}</h1>
					<code>{{ workspaceId }} / {{ categoryId }}</code>
				</div>
				<p v-if="metadata?.description" class="subtitle">{{ metadata.description }}</p>
			</div>

			<div class="header-actions">
				<button type="button" class="btn-secondary" @click="emit('back')">
					<AppIcon name="arrow-left" />
					<span>Workspace</span>
				</button>
				<button
					type="button"
					class="btn-add-task"
					title="Add task"
					:disabled="loading || !workspaceId || !categoryId"
					@click="openAddTaskDialog"
				>
					<AppIcon name="plus" />
					<span>Add Task</span>
				</button>
				<button
					type="button"
					class="btn-settings"
					title="Category settings"
					@click="handleOpenSettings"
				>
					<AppIcon name="cog" />
					<span>Category Settings</span>
				</button>
			</div>
		</header>

		<ErrorBanner :message="displayError" />

		<p v-if="loading" class="status-note">Loading category overview...</p>

		<template v-else>
			<TaskActionBar
				:task="focusedTask"
				:allowed-transitions="focusedAllowedTransitions"
				:stage-colors="stageColors"
				:busy="actionBusy"
				@open="handleOpenTask"
				@transition="handleTransitionTask"
				@delete="handleRequestDelete"
				@clear-focus="handleClearFocus"
			/>

			<KanbanBoard
				:stages="stages"
				:instances="instances"
				:focused-task-id="focusedTaskId"
				:stage-colors="stageColors"
				:busy="actionBusy"
				@focus-task="handleFocusTask"
				@open-task="handleOpenTask"
				@update-stage-color="handleUpdateStageColor"
				@clear-focus="handleClearFocus"
			/>
		</template>

		<ConfirmDialog
			:open="confirmDeleteOpen"
			title="Delete task"
			:message="`Delete &quot;${focusedTask?.title || focusedTask?.id || ''}&quot;? This cannot be undone.`"
			confirm-label="Delete"
			:destructive="true"
			:loading="actionBusy"
			@confirm="handleConfirmDelete"
			@cancel="confirmDeleteOpen = false"
		/>
		<AddTaskDialog
			:open="addTaskOpen"
			:initial-stage="stages[0]"
			:starter-content="starterContent"
			:loading="creatingTask"
			:error="createTaskError"
			@submit="handleCreateTask"
			@cancel="closeAddTaskDialog"
		/>
	</main>
</template>

<style scoped>
.overview-page {
	max-width: 1280px;
	width: 100%;
	height: calc(100svh - 44px - env(safe-area-inset-bottom, 0px));
	margin: 0 auto;
	padding: 1.25rem;
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	box-sizing: border-box;
	text-align: left;
	overflow: hidden;
}

.overview-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
}

.heading-group {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.overview-header h1 {
	margin: 0;
	font-size: 1.5rem;
	letter-spacing: -0.02em;
}

.subtitle {
	margin: 0;
	font-size: 0.9rem;
}

.header-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

button:hover {
	border-color: var(--accent-border);
}

.btn-add-task {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
	font-weight: 500;
}

.btn-settings {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}
</style>
