<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import StageTransitionBar from '@/components/task/StageTransitionBar.vue';
import TaskChecklist from '@/components/task/TaskChecklist.vue';
import TaskNotes from '@/components/task/TaskNotes.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import { useNavigationState } from '@/state/navigationState.js';
import { useTaskChatState } from '@/state/taskChatState.js';
import { useTaskState } from '@/state/taskState.js';

type TaskSectionTab = 'document' | 'manage' | 'chat';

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

const activeTab = ref<TaskSectionTab>('document');
const confirmClearChatOpen = ref(false);

const workspaceId = computed(() => activeTaskTarget.value?.workspaceId ?? '');
const categoryId = computed(() => activeTaskTarget.value?.categoryId ?? '');
const taskId = computed(() => activeTaskTarget.value?.taskId ?? '');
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
		loadTask(workspaceId.value, categoryId.value, taskId.value),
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

function handleSendChat(message: string): void {
	void sendChatMessage(message);
}

async function handleConfirmClearChat(): Promise<void> {
	confirmClearChatOpen.value = false;
	await clearChatHistory();
}

function formatDate(dateString: string): string {
	const date = new Date(dateString);
	return date.toLocaleString();
}
</script>

<template>
	<main class="task-overview-page" :class="{ 'fill-viewport': activeTab === 'chat' && !loading && !!task }">
		<header class="task-header">
			<div class="heading-group">
				<div class="title-row">
					<h1>{{ task?.title || taskId || 'Task' }}</h1>
					<UiBadge v-if="task?.stage" variant="accent">{{ task.stage }}</UiBadge>
				</div>
				<div class="meta-row">
					<code v-if="workspaceId && categoryId">{{ workspaceId }} / {{ categoryId }} / {{ taskId }}</code>
					<span v-if="task?.metadata?.created_at" class="created-at">
						| Created {{ formatDate(task.metadata.created_at) }}
					</span>
				</div>
			</div>

			<div class="header-actions">
				<UiButton variant="secondary" size="sm" icon="arrow-left" @click="handleBack">
					Back
				</UiButton>
			</div>
		</header>

		<ErrorBanner :message="displayError" />

		<p v-if="loading" class="status-note">Loading task...</p>

		<template v-else-if="task">
			<nav class="task-tabs" role="tablist" aria-label="Task sections">
				<button
					type="button"
					role="tab"
					class="task-tab"
					:class="{ active: activeTab === 'document' }"
					:aria-selected="activeTab === 'document'"
					@click="activeTab = 'document'"
				>
					<span>Document</span>
				</button>

				<button
					type="button"
					role="tab"
					class="task-tab"
					:class="{ active: activeTab === 'manage' }"
					:aria-selected="activeTab === 'manage'"
					@click="activeTab = 'manage'"
				>
					<span>Manage</span>
					<UiBadge v-if="checklistBadge" variant="default">{{ checklistBadge }}</UiBadge>
				</button>

				<button
					type="button"
					role="tab"
					class="task-tab"
					:class="{ active: activeTab === 'chat' }"
					:aria-selected="activeTab === 'chat'"
					@click="activeTab = 'chat'"
				>
					<span>AI Chat</span>
					<UiBadge v-if="chatBadge" variant="default">{{ chatBadge }}</UiBadge>
				</button>
			</nav>

			<section v-if="activeTab === 'document'" class="task-section-panel" aria-label="Task document">
				<UiCard padding="md">
					<p v-if="!task.text.trim()" class="empty-note">This task document is empty.</p>
					<MarkdownViewer v-else :content="task.text" />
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
						title="Task Assistant"
						placeholder="Message the task assistant..."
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
	</main>
</template>

<style scoped>
.task-overview-page {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-lg) var(--space-md) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
	text-align: left;
}

.task-overview-page.fill-viewport {
	height: calc(100svh - 44px - env(safe-area-inset-bottom, 0px));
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

.task-tabs {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	border-bottom: 1px solid var(--border);
	overflow-x: auto;
	scrollbar-width: none;
}

.task-tabs::-webkit-scrollbar {
	display: none;
}

.task-tab {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	padding: var(--space-sm) var(--space-sm);
	border: none;
	border-bottom: 2px solid transparent;
	margin-bottom: -1px;
	background: transparent;
	color: var(--text);
	font: inherit;
	font-size: 0.9rem;
	font-weight: 500;
	white-space: nowrap;
	cursor: pointer;
	transition: color 0.15s ease, border-color 0.15s ease;
}

.task-tab:hover {
	color: var(--text-h);
}

.task-tab.active {
	color: var(--text-h);
	border-bottom-color: var(--accent);
}

.task-tab:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: -2px;
	border-radius: var(--radius-sm);
}

.task-section-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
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
</style>
