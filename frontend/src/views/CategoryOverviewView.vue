<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import OnboardingBanner from '@/components/common/OnboardingBanner.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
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
} = useCategoryOverviewState();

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

const headerActions = computed<PageHeaderAction[]>(() => [
	{
		id: 'add-task',
		label: 'Add Task',
		icon: 'plus',
		variant: 'primary',
		disabled: loading.value || !workspaceId.value || !categoryId.value,
		onClick: openAddTaskDialog,
	},
	{
		id: 'category-settings',
		label: 'Settings',
		icon: 'cog',
		variant: 'secondary',
		onClick: handleOpenSettings,
	},
]);

function handleOpenTask(taskId: string, stage?: Stage): void {
	if (!workspaceId.value || !categoryId.value) {
		return;
	}
	const resolvedStage = stage ?? instances.value.find((item) => item.id === taskId)?.stage;
	openTaskOverview(workspaceId.value, categoryId.value, taskId, resolvedStage);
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
			handleOpenTask(created.id, created.stage);
		}
	}
}
</script>

<template>
	<main class="overview-page" @click="handleClearFocus">
		<UiPageHeader
			icon="category"
			:title="metadata?.title ?? categoryId"
			:actions="headerActions"
		/>

		<ErrorBanner :message="displayError" />

		<OnboardingBanner
			storage-key="category-overview-sandbox"
			icon="category"
			title="Organize & Test Local AI"
			message="Click Add Task to capture a task by typing or using the microphone button (local Whisper STT). Open any task and switch to its Assistant tab to chat with the in-browser AI model, or move cards across stages."
		/>

		<p v-if="loading" class="status-note">Loading category overview...</p>

		<template v-else>
			<TaskActionBar
				:task="focusedTask"
				:allowed-transitions="focusedAllowedTransitions"
				:stage-colors="stageColors"
				:busy="actionBusy"
				@open="handleOpenTask"
				@transition="handleTransitionTask"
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
	height: calc(100svh - 44px);
	margin: 0 auto;
	padding: var(--space-md);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
	text-align: left;
	overflow: hidden;
}

@media (max-width: 600px) {
	.overview-page {
		padding: 0.5rem 0.75rem var(--space-md);
	}
}

@media (max-height: 680px) {
	.overview-page {
		padding-top: var(--space-sm);
		gap: var(--space-sm);
	}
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
