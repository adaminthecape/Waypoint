<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import OnboardingBanner from '@/components/common/OnboardingBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import AddTaskDialog from '@/components/category/AddTaskDialog.vue';
import AddCategoryDialog from '@/components/dashboard/AddCategoryDialog.vue';
import EmptyWorkspaceWelcome from '@/components/dashboard/EmptyWorkspaceWelcome.vue';
import TaskDetailModal from '@/components/dashboard/TaskDetailModal.vue';
import WorkspaceTaskTable from '@/components/dashboard/WorkspaceTaskTable.vue';
import { downloadJsonFile, pickJsonFile } from '@/services/fileTransfer.js';
import { canOpenLocalFolder, hasWebGpuSupport } from '@/services/platform.js';
import { useDashboardState } from '@/state/dashboardState.js';
import { useAppState } from '@/state/appState.js';
import { useFocusState } from '@/state/focusState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

const emit = defineEmits<{
	openSettings: [];
}>();

const { state: appState } = useAppState();
const {
	loading: workspaceActionLoading,
	error: workspaceActionError,
	createBrowserWorkspace,
	createSampleWorkspace,
	exportWorkspaceJson,
	importWorkspaceFromJson,
} = useWorkspaceState();
const supportsLocalFolder = canOpenLocalFolder();
const webGpuSupported = hasWebGpuSupport();
const {
	openCategoryOverview,
	openTaskOverview,
	openWorkspaceSettings,
	openFocusMode,
} = useNavigationState();
const { startFocusSession } = useFocusState();
const {
	state,
	categories,
	loading,
	error,
	creatingCategory,
	createCategoryError,
	creatingTask,
	createTaskError,
	taskDocumentLoading,
	taskDocumentError,
	loadDashboard,
	createCategory,
	clearCreateCategoryError,
	createTask,
	clearCreateTaskError,
	loadTaskDocument,
	clearTaskDocument,
} = useDashboardState();

const addCategoryOpen = ref(false);
const addTaskOpen = ref(false);
const selectedTask = ref<InstanceSummary | null>(null);

const categoryTitleMap = computed<Record<string, string>>(() => {
	const map: Record<string, string> = {};
	for (const cat of categories.value) {
		map[cat.id] = cat.title;
	}
	return map;
});

const headerActions = computed<PageHeaderAction[]>(() => {
	const wid = appState.activeWorkspaceId;
	if (!wid) {
		return [];
	}
	return [
		{
			id: 'add-task',
			label: 'Add Task',
			icon: 'plus',
			variant: 'primary',
			disabled: categories.value.length === 0,
			onClick: openAddTaskDialog,
		},
		{
			id: 'add-category',
			label: 'Add Category',
			icon: 'plus',
			variant: 'secondary',
			onClick: openAddCategoryDialog,
		},
		{
			id: 'start-focus',
			label: 'Focus',
			icon: 'bullseye',
			variant: 'secondary',
			onClick: () => {
				openFocusMode();
				void startFocusSession({ targetCategory: categories.value[0]?.id });
			},
		},
		...(appState.activeWorkspace?.type !== 'cloud'
			? [
					{
						id: 'export-workspace',
						label: 'Export JSON',
						icon: 'save' as const,
						variant: 'secondary' as const,
						onClick: () => void handleExportWorkspace(),
					},
				]
			: []),
		{
			id: 'workspace-settings',
			label: 'Settings',
			icon: 'cog',
			variant: 'secondary',
			onClick: () => openWorkspaceSettings(wid),
		},
	];
});

function openAddCategoryDialog(): void {
	clearCreateCategoryError();
	addCategoryOpen.value = true;
}

function closeAddCategoryDialog(): void {
	clearCreateCategoryError();
	addCategoryOpen.value = false;
}

async function handleCreateCategory(payload: {
	name: string;
	title: string;
	template?: string;
}): Promise<void> {
	const ok = await createCategory(payload);
	if (ok) {
		addCategoryOpen.value = false;
	}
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
	category?: string;
	content?: string;
	openAfterCreate: boolean;
}): Promise<void> {
	const wid = appState.activeWorkspaceId;
	const category = payload.category ?? '';
	const created = await createTask({
		category,
		...(payload.content !== undefined ? { content: payload.content } : {}),
	});
	if (created) {
		addTaskOpen.value = false;
		if (payload.openAfterCreate && wid) {
			openTaskOverview(wid, created.category, created.id, created.stage);
		}
	}
}

function openTaskModal(task: InstanceSummary): void {
	selectedTask.value = task;
	void loadTaskDocument(task);
}

function closeTaskModal(): void {
	selectedTask.value = null;
	clearTaskDocument();
}

function handleOpenTaskOverview(task: InstanceSummary): void {
	const wid = appState.activeWorkspaceId;
	selectedTask.value = null;
	clearTaskDocument();
	if (wid) {
		openTaskOverview(wid, task.category, task.id, task.stage);
	}
}

async function handleCreateBrowserWorkspace(name: string): Promise<void> {
	const ok = await createBrowserWorkspace(name);
	if (ok && appState.activeWorkspaceId) {
		await loadDashboard();
	}
}

async function handleCreateSampleWorkspace(): Promise<void> {
	const ok = await createSampleWorkspace();
	if (ok && appState.activeWorkspaceId) {
		await loadDashboard({ force: true });
	}
}

async function handleImportWorkspace(): Promise<void> {
	const jsonText = await pickJsonFile();
	if (!jsonText) return;
	const imported = await importWorkspaceFromJson(jsonText);
	if (imported && appState.activeWorkspaceId) {
		await loadDashboard({ force: true });
	}
}

async function handleExportWorkspace(): Promise<void> {
	const wid = appState.activeWorkspaceId;
	if (!wid) return;
	const json = await exportWorkspaceJson(wid);
	if (json) {
		downloadJsonFile(`${wid}.waypoint.json`, json);
	}
}

onMounted(() => {
	void loadDashboard();
});

watch(
	() => appState.activeWorkspaceId,
	(wid) => {
		selectedTask.value = null;
		clearTaskDocument();
		if (wid !== state.loadedWorkspaceId) {
			void loadDashboard();
		}
	},
);
</script>

<template>
	<main class="dashboard">
		<UiPageHeader
			v-if="appState.activeWorkspaceId"
			:icon="appState.activeWorkspace?.type === 'cloud' ? 'cloud' : 'workspace'"
			:title="appState.activeWorkspace?.name ?? appState.activeWorkspaceId"
			:actions="headerActions"
		/>

		<ErrorBanner :message="error || workspaceActionError" />

		<EmptyWorkspaceWelcome
			v-if="!appState.activeWorkspaceId && !loading"
			:loading="workspaceActionLoading"
			:error="workspaceActionError"
			:supports-local-folder="supportsLocalFolder"
			:web-gpu-supported="webGpuSupported"
			@create-workspace="handleCreateBrowserWorkspace"
			@create-sample-workspace="handleCreateSampleWorkspace"
			@import-workspace="handleImportWorkspace"
			@open-settings="emit('openSettings')"
		/>

		<p v-else-if="!appState.activeWorkspaceId && loading" class="status-note">
			Loading workspace...
		</p>

		<template v-else>
			<OnboardingBanner
				storage-key="dashboard-sandbox-overview"
				icon="assistant"
				title="Welcome to Waypoint"
				message="Open any category to customize its stages and AI helpers, click a task to inspect its checklist and AI chat history, or export your workspace from Workspace Settings to continue on Desktop."
			/>

			<section class="dashboard-section" aria-labelledby="categories-heading">
				<!-- <h2 id="categories-heading" class="section-heading">Categories</h2> -->
				<p v-if="categories.length === 0" class="status-note">
					No categories yet. Add a category to start organizing tasks.
				</p>
				<ul v-else class="categories-list">
					<li v-for="category in categories" :key="category.id">
						<UiButton
							variant="secondary"
							size="sm"
							icon="folder"
							:label="category.title"
							:badge="category.taskCount"
							class="category-chip"
							@click="openCategoryOverview(appState.activeWorkspaceId!, category.id)"
						/>
					</li>
				</ul>
			</section>

			<section class="dashboard-section" aria-labelledby="tasks-heading">
				<!-- <h2 id="tasks-heading" class="section-heading">Tasks</h2> -->
				<p v-if="loading && state.tasks.length === 0" class="status-note">Loading tasks...</p>
				<p v-else-if="state.tasks.length === 0" class="status-note">
					No tasks yet. Click "Add Task" to create one.
				</p>
				<WorkspaceTaskTable
					v-else
					:tasks="state.tasks"
					:category-titles="categoryTitleMap"
					@select="openTaskModal"
				/>
			</section>
		</template>

		<TaskDetailModal
			:open="selectedTask !== null"
			:task="selectedTask"
			:document-text="state.selectedTaskDocumentText"
			:loading="taskDocumentLoading"
			:error="taskDocumentError"
			:category-title="selectedTask ? categoryTitleMap[selectedTask.category] : undefined"
			@close="closeTaskModal"
			@open-overview="handleOpenTaskOverview"
		/>

		<AddCategoryDialog
			:open="addCategoryOpen"
			:loading="creatingCategory"
			:error="createCategoryError"
			@submit="handleCreateCategory"
			@cancel="closeAddCategoryDialog"
		/>

		<AddTaskDialog
			:open="addTaskOpen"
			:categories="categories"
			:loading="creatingTask"
			:error="createTaskError"
			@submit="handleCreateTask"
			@cancel="closeAddTaskDialog"
		/>
	</main>
</template>

<style scoped>
.dashboard {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-md) var(--space-md) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
}

@media (max-height: 680px) {
	.dashboard {
		padding-top: var(--space-sm);
		gap: var(--space-sm);
	}
}

.workspace-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.workspace-heading {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	min-width: 0;
}

.workspace-heading h1 {
	margin: 0;
	font-size: 1.35rem;
	font-weight: 600;
	color: var(--text-h);
}

.workspace-desc {
	margin: 0;
	font-size: 0.88rem;
	color: var(--text);
}

.workspace-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
}

.btn-action {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.42rem 0.75rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.85rem;
	font-weight: 500;
	cursor: pointer;
}

.btn-action:hover:not(:disabled) {
	border-color: var(--accent);
}

.btn-action:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
}

.dashboard-section {
	display: flex;
	flex-direction: column;
	gap: 0.55rem;
}

.section-heading {
	margin: 0;
	font-size: 0.82rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--text);
}

.categories-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-wrap: wrap;
	gap: 0.45rem;
}

.category-chip {
	display: inline-flex;
	align-items: center;
	gap: 0.45rem;
	padding: 0.4rem 0.7rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.category-chip:hover {
	border-color: var(--accent);
	background: var(--accent-bg);
}

.category-name {
	font-weight: 500;
}

.category-count {
	padding: 0.05rem 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--code-bg);
	color: var(--text);
	font-size: 0.76rem;
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	color: var(--text);
}

.empty-workspace {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 0.75rem;
}

@media (max-width: 600px) {
	.dashboard {
		padding: 0.5rem 0.75rem 2rem;
	}

	.workspace-actions {
		width: 100%;
	}

	.btn-action {
		flex: 1 1 auto;
		justify-content: center;
	}
}
</style>
