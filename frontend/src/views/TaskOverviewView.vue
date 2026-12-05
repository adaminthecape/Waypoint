<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import SectionCard from '@/components/common/SectionCard.vue';
import StageTransitionBar from '@/components/task/StageTransitionBar.vue';
import TaskChecklist from '@/components/task/TaskChecklist.vue';
import TaskNotes from '@/components/task/TaskNotes.vue';
import { useNavigationState } from '@/state/navigationState.js';
import { useSttState } from '@/state/sttState.js';
import { useTaskChatState } from '@/state/taskChatState.js';
import { useTaskState } from '@/state/taskState.js';

const emit = defineEmits<{
	backToCategory: [workspaceId: string, categoryId: string];
	backToWorkspace: [];
}>();

const { activeTaskTarget } = useNavigationState();
const {
	task,
	loading,
	error,
	actionError,
	transitioning,
	checklistBusy,
	notesBusy,
	loadTask,
	clearTask,
	transitionTask,
	toggleChecklistItem,
	addChecklistItem,
	removeChecklistItem,
	resetChecklist,
	addNote,
	updateNote,
} = useTaskState();
const {
	messages: chatMessages,
	loading: chatLoading,
	sending: chatSending,
	clearing: chatClearing,
	error: chatError,
	loadTaskChat,
	clearLocalTaskChat,
	sendMessage: sendChatMessage,
	clearChatHistory,
} = useTaskChatState();

const {
	state: sttState,
	loadSttSettings,
	startRecording,
	stopAndTranscribe,
	cancelRecording,
} = useSttState();

const confirmClearChatOpen = ref(false);
const pendingTranscript = ref('');

const workspaceId = computed(() => activeTaskTarget.value?.workspaceId ?? '');
const categoryId = computed(() => activeTaskTarget.value?.categoryId ?? '');
const taskId = computed(() => activeTaskTarget.value?.taskId ?? '');
const displayError = computed(() => error.value ?? actionError.value);

async function refreshTask(): Promise<void> {
	cancelRecording();
	pendingTranscript.value = '';
	if (!workspaceId.value || !categoryId.value || !taskId.value) {
		clearTask();
		clearLocalTaskChat();
		return;
	}
	await Promise.all([
		loadTask(workspaceId.value, categoryId.value, taskId.value),
		loadTaskChat(workspaceId.value, categoryId.value, taskId.value),
	]);
}

onMounted(() => {
	void loadSttSettings();
	void refreshTask();
});

onUnmounted(() => {
	cancelRecording();
});

async function handleToggleRecord(): Promise<void> {
	if (sttState.phase === 'recording') {
		const text = await stopAndTranscribe();
		if (text !== null) {
			pendingTranscript.value = text;
		}
	} else if (sttState.phase === 'idle') {
		pendingTranscript.value = '';
		await startRecording();
	}
}

function handleAcceptTranscript(): void {
	pendingTranscript.value = '';
}

async function handleRedoTranscript(): Promise<void> {
	pendingTranscript.value = '';
	await startRecording();
}

watch(
	() => [workspaceId.value, categoryId.value, taskId.value] as const,
	() => {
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

function handleSendChat(message: string): void {
	void sendChatMessage(message);
}

async function handleConfirmClearChat(): Promise<void> {
	confirmClearChatOpen.value = false;
	await clearChatHistory();
}
</script>

<template>
	<main class="task-overview-page">
		<header class="task-header">
			<div class="heading-group">
				<div class="title-row">
					<h1>{{ task?.title || taskId || 'Task' }}</h1>
					<span v-if="task?.stage" class="stage-pill">{{ task.stage }}</span>
				</div>
				<div class="meta-row">
					<code v-if="workspaceId && categoryId">{{ workspaceId }} / {{ categoryId }} / {{ taskId }}</code>
					<span v-if="task?.metadata?.created_at" class="created-at">
						Created {{ task.metadata.created_at }}
					</span>
				</div>
			</div>

			<div class="header-actions">
				<button type="button" class="btn-secondary" @click="handleBack">
					<AppIcon name="arrow-left" />
					<span>Back</span>
				</button>
			</div>
		</header>

		<ErrorBanner :message="displayError" />

		<p v-if="loading" class="status-note">Loading task...</p>

		<template v-else-if="task">
			<SectionCard
				heading-id="task-stage-heading"
				title="Stage"
				subtitle="Move this task to an allowed stage."
				:empty="task.stages.length === 0"
				empty-text="No stages configured for this category."
			>
				<StageTransitionBar
					:stages="task.stages"
					:current-stage="task.stage"
					:allowed-targets="task.allowedTransitions"
					:busy="transitioning"
					@transition="handleTransition"
				/>
			</SectionCard>

			<SectionCard
				heading-id="task-checklist-heading"
				title="Checklist"
				:empty="false"
				empty-text=""
			>
				<TaskChecklist
					:items="task.checklist"
					:busy="checklistBusy"
					@toggle="handleToggleChecklist"
					@add="handleAddChecklist"
					@remove="handleRemoveChecklist"
					@reset="handleResetChecklist"
				/>
			</SectionCard>

			<SectionCard
				heading-id="task-notes-heading"
				title="Notes"
				:empty="false"
				empty-text=""
			>
				<TaskNotes
					class="pt-1"
					:notes="task.notes"
					:busy="notesBusy"
					@add="handleAddNote"
					@update="handleUpdateNote"
				/>
			</SectionCard>

			<SectionCard
				heading-id="task-document-heading"
				title="Document"
				:empty="!task.text.trim()"
				empty-text="This task document is empty."
			>
				<MarkdownViewer :content="task.text" />
			</SectionCard>

			<SectionCard
				heading-id="task-chat-heading"
				title="AI Chat"
				subtitle="Ask questions or ask the assistant to update this task, its checklist, or reminders."
				:empty="false"
				empty-text=""
			>
				<ChatPanel
					:messages="chatMessages"
					:loading="chatLoading"
					:sending="chatSending"
					:clearing="chatClearing"
					:error="chatError"
					:speech-enabled="sttState.speechEnabled"
					:stt-phase="sttState.phase"
					:stt-transcript="pendingTranscript"
					:stt-error="sttState.error"
					title="Conversation"
					placeholder="Message the task assistant..."
					@send="handleSendChat"
					@clear="confirmClearChatOpen = true"
					@toggle-record="handleToggleRecord"
					@accept-transcript="handleAcceptTranscript"
					@redo-transcript="handleRedoTranscript"
				/>
			</SectionCard>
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
	</main>
</template>

<style scoped>
.task-overview-page {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: 1.5rem 1rem 3rem;
	display: flex;
	flex-direction: column;
	gap: 1.25rem;
	box-sizing: border-box;
	text-align: left;
}

.task-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
}

.heading-group {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.6rem;
}

.task-header h1 {
	margin: 0;
	font-size: 1.5rem;
	letter-spacing: -0.02em;
}

.stage-pill {
	display: inline-flex;
	align-items: center;
	padding: 0.2rem 0.6rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font-size: 0.8rem;
	font-weight: 500;
}

.meta-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.75rem;
}

.created-at {
	font-size: 0.85rem;
	opacity: 0.8;
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

.btn-secondary {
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

.btn-secondary:hover {
	border-color: var(--accent-border);
}
</style>
