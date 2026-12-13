<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import { REPEATABLE_STAGE } from '@core/pipeline/utils.js';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import OnboardingBanner from '@/components/common/OnboardingBanner.vue';
import DeleteTaskDialog from '@/components/task/DeleteTaskDialog.vue';
import StageTransitionBar from '@/components/task/StageTransitionBar.vue';
import TaskChecklist from '@/components/task/TaskChecklist.vue';
import TaskNotes from '@/components/task/TaskNotes.vue';
import TaskReminders from '@/components/task/TaskReminders.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTabs, { type UiTabItem } from '@/components/ui/UiTabs.vue';
import type { PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import { isTauriRuntime } from '@/services/platform.js';
import { splitTaskDocument } from '@/utils/taskDocument.js';
import { useFocusState } from '@/state/focusState.js';
import { useCadenceState } from '@/state/cadenceState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useTaskChatState } from '@/state/taskChatState.js';
import { useTaskState } from '@/state/taskState.js';

type TaskSectionTab = 'document' | 'manage' | 'chat';

const emit = defineEmits<{
	backToCategory: [workspaceId: string, categoryId: string];
	backToWorkspace: [];
}>();

const { activeTaskTarget, openFocusMode } = useNavigationState();
const { startFocusSession } = useFocusState();
const { isSpark, toggleSparkItem, logTaskRepeat } = useCadenceState();
const onSparks = ref(false);
const sparkBusy = ref(false);
const repeatBusy = ref(false);
const {
	task,
	loading,
	error,
	actionError,
	transitioning,
	checklistBusy,
	notesBusy,
	remindersBusy,
	deleting,
	loadTask,
	clearTask,
	transitionTask,
	toggleChecklistItem,
	addChecklistItem,
	removeChecklistItem,
	resetChecklist,
	addNote,
	updateNote,
	addTaskReminder,
	snoozeTaskReminder,
	dismissTaskReminder,
	removeTaskReminder,
	deleteTask,
} = useTaskState();
const {
	messages: chatMessages,
	loading: chatLoading,
	sending: chatSending,
	clearing: chatClearing,
	error: chatError,
	toolsEnabled: chatToolsEnabled,
	setToolsEnabled: setChatToolsEnabled,
	loadTaskChat,
	clearLocalTaskChat,
	sendMessage: sendChatMessage,
	clearChatHistory,
} = useTaskChatState();

const isTauri = isTauriRuntime();
const activeTab = ref<TaskSectionTab>('document');
const confirmClearChatOpen = ref(false);
const confirmDeleteOpen = ref(false);
const showRawMetadata = ref(false);

const parsedDocument = computed(() => splitTaskDocument(task.value?.text ?? ''));

const workspaceId = computed(() => activeTaskTarget.value?.workspaceId ?? '');
const categoryId = computed(() => activeTaskTarget.value?.categoryId ?? '');
const taskId = computed(() => activeTaskTarget.value?.taskId ?? '');
const taskStage = computed(() => activeTaskTarget.value?.stage);
const displayError = computed(() => error.value ?? actionError.value);

const checklistBadge = computed(() => {
	const items = task.value?.checklist ?? [];
	if (items.length === 0) {
		return null;
	}
	const done = items.filter((item) => item.done).length;
	return `${done}/${items.length}`;
});

const chatBadge = computed(() => (chatMessages.value.length > 0 ? String(chatMessages.value.length) : null));

async function refreshTask(): Promise<void> {
	if (!workspaceId.value || !categoryId.value || !taskId.value) {
		clearTask();
		clearLocalTaskChat();
		return;
	}
	await Promise.all([
		loadTask(workspaceId.value, categoryId.value, taskId.value, taskStage.value),
		loadTaskChat(workspaceId.value, categoryId.value, taskId.value),
	]);
}

onMounted(() => {
	void refreshTask();
});

watch(
	() => [workspaceId.value, categoryId.value, taskId.value] as const,
	() => {
		activeTab.value = 'document';
		void refreshTask();
	},
);

function handleBack(): void {
	if (workspaceId.value && categoryId.value) {
		emit('backToCategory', workspaceId.value, categoryId.value);
	} else {
		emit('backToWorkspace');
	}
}

function handleTransition(targetStage: Stage): void {
	void transitionTask(targetStage);
}

function handleToggleChecklist(item: string, done: boolean): void {
	void toggleChecklistItem(item, done);
}

function handleAddChecklist(item: string): void {
	void addChecklistItem(item);
}

function handleRemoveChecklist(item: string): void {
	void removeChecklistItem(item);
}

function handleResetChecklist(): void {
	void resetChecklist();
}

function handleAddNote(text: string): void {
	void addNote(text);
}

function handleUpdateNote(id: number, text: string): void {
	void updateNote(id, text);
}

function handleAddReminder(text: string, dueAt: string): void {
	void addTaskReminder(text, dueAt);
}

function handleSnoozeReminder(reminderId: string, minutes: number): void {
	void snoozeTaskReminder(reminderId, minutes);
}

function handleDismissReminder(reminderId: string): void {
	void dismissTaskReminder(reminderId);
}

function handleRemoveReminder(reminderId: string): void {
	void removeTaskReminder(reminderId);
}

function handleSendChat(message: string): void {
	void sendChatMessage(message);
}

async function handleConfirmClearChat(): Promise<void> {
	confirmClearChatOpen.value = false;
	await clearChatHistory();
}

async function handleConfirmDelete(): Promise<void> {
	const deleted = await deleteTask();
	if (deleted) {
		confirmDeleteOpen.value = false;
		handleBack();
	}
}

watch(
	() => [workspaceId.value, categoryId.value, taskId.value] as const,
	async ([wid, cid, tid]) => {
		if (!wid || !cid || !tid) {
			onSparks.value = false;
			return;
		}
		try {
			onSparks.value = await isSpark(wid, cid, tid);
		} catch {
			onSparks.value = false;
		}
	},
	{ immediate: true },
);

async function handleToggleSpark(): Promise<void> {
	if (!workspaceId.value || !categoryId.value || !taskId.value) return;
	sparkBusy.value = true;
	try {
		onSparks.value = await toggleSparkItem(
			workspaceId.value,
			categoryId.value,
			taskId.value,
			onSparks.value,
		);
	} finally {
		sparkBusy.value = false;
	}
}

async function handleLogRepeat(): Promise<void> {
	if (!workspaceId.value || !categoryId.value || !taskId.value || !task.value) return;
	repeatBusy.value = true;
	try {
		await logTaskRepeat(
			workspaceId.value,
			categoryId.value,
			task.value.stage,
			taskId.value,
			task.value.title || taskId.value,
		);
		await loadTask(workspaceId.value, categoryId.value, taskId.value, task.value.stage);
	} finally {
		repeatBusy.value = false;
	}
}

const headerActions = computed<PageHeaderAction[]>(() => {
	if (!task.value || !workspaceId.value || !categoryId.value || !taskId.value) {
		return [];
	}
	return [
		{
			id: 'start-focus-task',
			label: 'Focus',
			icon: 'bullseye',
			variant: 'secondary',
			onClick: () => {
				openFocusMode();
				void startFocusSession({
					task: {
						workspaceId: workspaceId.value,
						categoryId: categoryId.value,
						taskId: taskId.value,
						stage: task.value!.stage,
						title: task.value!.title || taskId.value,
					},
				});
			},
		},
	];
});
</script>

<template>
	<main class="task-overview-page" :class="{ 'fill-viewport': activeTab === 'chat' && !loading && !!task }">
		<UiPageHeader
			icon="task"
			:title="task?.title || taskId || 'Task'"
			:badge="task?.stage"
			:actions="headerActions"
		/>

		<ErrorBanner :message="displayError" />

		<OnboardingBanner
			storage-key="task-overview-ai-voice"
			icon="assistant"
			title="In-Browser AI Assistant & Voice"
			message="Open the Assistant tab to chat with the local AI model right in your browser (the first response may take a moment to download and load the model). Use the microphone button in the composer to dictate messages with local Whisper."
		/>

		<p v-if="loading" class="status-note">Loading task...</p>

		<template v-else-if="task">
			<UiTabs
				:model-value="activeTab"
				:items="[
					{ id: 'document', icon: 'file', label: 'Document' },
					{ id: 'manage', icon: 'cog', label: 'Manage', badge: checklistBadge || undefined },
					{ id: 'chat', icon: 'assistant', label: 'Assistant', badge: chatBadge || undefined },
				] satisfies UiTabItem[]"
				aria-label="Task sections"
				@update:model-value="(id) => (activeTab = id as TaskSectionTab)"
			/>

			<section v-if="activeTab === 'document'" class="task-section-panel" aria-label="Task document">
				<UiCard padding="md">
					<div v-if="isTauri && parsedDocument.metadataJson" class="doc-meta-toggle-row">
						<UiButton
							variant="ghost"
							size="xs"
							:icon="showRawMetadata ? 'chevron-down' : 'chevron-right'"
							:label="showRawMetadata ? 'Hide raw metadata' : 'Show raw metadata'"
							@click="showRawMetadata = !showRawMetadata"
						/>
					</div>
					<pre v-if="isTauri && showRawMetadata && parsedDocument.metadataJson" class="raw-metadata-block"><code>{{ parsedDocument.metadataJson }}</code></pre>
					<p v-if="!parsedDocument.body.trim()" class="empty-note">This task document is empty.</p>
					<MarkdownViewer v-else :content="parsedDocument.body" />
				</UiCard>
			</section>

			<section v-else-if="activeTab === 'manage'" class="task-section-panel manage-panel" aria-label="Manage task">
				<UiCard padding="sm" class="stage-bar-card">
					<div class="stage-bar-row">
						<span class="section-label">Stage</span>
						<p v-if="task.stages.length === 0" class="empty-note">
							No stages configured for this category.
						</p>
						<StageTransitionBar
							v-else
							:stages="task.stages"
							:current-stage="task.stage"
							:allowed-targets="task.allowedTransitions"
							:stage-colors="task.stageColors"
							:busy="transitioning"
							@transition="handleTransition"
						/>
					</div>
				</UiCard>

				<UiCard padding="sm" class="stage-bar-card">
					<div class="stage-bar-row">
						<span class="section-label">Sparks &amp; Repeats</span>
						<div class="cadence-manage-actions">
							<UiButton
								:variant="onSparks ? 'primary' : 'secondary'"
								size="sm"
								icon="assistant"
								:loading="sparkBusy"
								@click="handleToggleSpark"
							>
								{{ onSparks ? 'In Sparks' : 'Add to Sparks' }}
							</UiButton>
							<UiButton
								v-if="task.stage === REPEATABLE_STAGE"
								variant="primary"
								size="sm"
								icon="reset"
								:loading="repeatBusy"
								@click="handleLogRepeat"
							>
								Log Repeat
							</UiButton>
						</div>
					</div>
				</UiCard>

				<UiCard padding="md">
					<TaskChecklist
						:items="task.checklist"
						:busy="checklistBusy"
						@toggle="handleToggleChecklist"
						@add="handleAddChecklist"
						@remove="handleRemoveChecklist"
						@reset="handleResetChecklist"
					/>
				</UiCard>

				<UiCard padding="md">
					<TaskNotes
						:notes="task.notes"
						:busy="notesBusy"
						@add="handleAddNote"
						@update="handleUpdateNote"
					/>
				</UiCard>

				<UiCard padding="md">
					<TaskReminders
						:reminders="task.reminders"
						:busy="remindersBusy"
						@add="handleAddReminder"
						@snooze="handleSnoozeReminder"
						@dismiss="handleDismissReminder"
						@remove="handleRemoveReminder"
					/>
				</UiCard>

				<UiCard padding="sm" class="danger-zone-card">
					<div class="danger-zone-row">
						<div class="danger-zone-copy">
							<span class="section-label">Delete task</span>
							<span class="danger-zone-hint">Permanently remove this task and its history.</span>
						</div>
						<UiButton
							variant="danger"
							size="sm"
							icon="trash"
							label="Delete"
							:disabled="deleting"
							@click="confirmDeleteOpen = true"
						/>
					</div>
				</UiCard>
			</section>

			<section v-else-if="activeTab === 'chat'" class="task-section-panel chat-section-panel" aria-label="Task AI chat">
				<UiCard padding="sm" class="chat-card">
					<ChatPanel
						:messages="chatMessages"
						:loading="chatLoading"
						:sending="chatSending"
						:clearing="chatClearing"
						:error="chatError"
						voice
						fill-height
						show-tools-toggle
						:tools-enabled="chatToolsEnabled"
						title="Task Assistant"
						placeholder="Message the task assistant..."
						@update:tools-enabled="setChatToolsEnabled"
						@send="handleSendChat"
						@clear="confirmClearChatOpen = true"
					/>
				</UiCard>
			</section>
		</template>

		<ConfirmDialog
			:open="confirmClearChatOpen"
			title="Clear chat history"
			message="Delete all saved messages for this task? This cannot be undone."
			confirm-label="Clear"
			:destructive="true"
			:loading="chatClearing"
			@confirm="handleConfirmClearChat"
			@cancel="confirmClearChatOpen = false"
		/>

		<DeleteTaskDialog
			:open="confirmDeleteOpen"
			:task-title="task?.title || task?.id || taskId"
			:loading="deleting"
			@confirm="handleConfirmDelete"
			@cancel="confirmDeleteOpen = false"
		/>
	</main>
</template>

<style scoped>
.task-overview-page {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-md) var(--space-md) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
	text-align: left;
}

@media (max-width: 600px) {
	.task-overview-page {
		padding: 0.5rem 0.75rem var(--space-xl);
	}
}

@media (max-height: 680px) {
	.task-overview-page {
		padding-top: var(--space-sm);
		gap: var(--space-sm);
	}
}

.task-overview-page.fill-viewport {
	height: calc(100svh - 44px);
	padding-bottom: var(--space-md);
	overflow: hidden;
}

.task-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: var(--space-md);
	flex-wrap: wrap;
}

.heading-group {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	min-width: 0;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-sm);
}

.task-header h1 {
	margin: 0;
	font-size: 1.4rem;
	letter-spacing: -0.02em;
	color: var(--text-h);
}

.meta-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-sm);
	font-size: 0.82rem;
}

.meta-row code {
	background: transparent;
	padding: 0;
	font-size: 0.8rem;
	color: var(--text);
	opacity: 0.85;
}

.created-at {
	opacity: 0.78;
}

.status-note,
.empty-note {
	margin: 0;
	font-size: 0.88rem;
	opacity: 0.8;
}

.task-section-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.doc-meta-toggle-row {
	display: flex;
	justify-content: flex-end;
	margin-bottom: var(--space-xs);
}

.raw-metadata-block {
	margin: 0 0 var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: color-mix(in srgb, var(--bg) 75%, transparent);
	font-family: var(--mono);
	font-size: 0.8rem;
	line-height: 1.45;
	overflow-x: auto;
	color: var(--text-h);
}

.chat-section-panel,
.chat-card {
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.stage-bar-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: var(--space-sm);
	padding: 0 var(--space-xs);
	min-height: 2rem;
}

.section-label {
	margin: 0;
	font-size: 0.75rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	color: var(--text);
	opacity: 0.78;
}

.danger-zone-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: var(--space-sm);
	padding: 0 var(--space-xs);
}

.danger-zone-copy {
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
}

.danger-zone-hint {
	font-size: 0.82rem;
	color: var(--text);
	opacity: 0.78;
}

.cadence-manage-actions {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	flex-wrap: wrap;
}
</style>
