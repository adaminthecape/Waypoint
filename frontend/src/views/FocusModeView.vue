<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import { formatTimerDisplay, useFocusState } from '@/state/focusState.js';
import { useDashboardState } from '@/state/dashboardState.js';
import { useNavigationState } from '@/state/navigationState.js';

const emit = defineEmits<{
	exit: [];
}>();

const {
	state,
	setTtsEnabled,
	setChimeEnabled,
	setTargetCategory,
	handleSpokenText,
	startManualRecording,
	stopManualRecording,
	toggleListeningPaused,
	requestSummarize,
	saveSummary,
	speakSummaryAgain,
	exitFocusSession,
} = useFocusState();

const { categories, loadDashboard } = useDashboardState();
const { openTaskOverview } = useNavigationState();

const typedNote = ref('');
const customTitle = ref('');
const selectedCategory = ref(state.targetCategory || '');
const showLog = ref(true);

const timerText = computed(() => formatTimerDisplay(state.elapsedSeconds));

const categoryOptions = computed(() =>
	categories.value.map((c) => ({
		value: c.id,
		label: c.title || c.id,
	})),
);

const statusHeadline = computed(() => {
	if (state.status === 'summarizing') return 'Wrapping up your session...';
	if (state.isTtsSpeaking) return 'Speaking...';
	if (state.isManualRecording) return 'Listening (tap to finish)...';
	if (state.isTranscribing) return 'Transcribing...';
	if (state.isThinking) return 'Thinking...';
	if (state.isSpeakingUser) return 'Hearing you...';
	if (state.listeningMode === 'paused') return 'Mic paused';
	if (state.listeningMode === 'vad') return 'Listening quietly';
	return 'Tap the surface to speak';
});

const statusSubtext = computed(() => {
	if (state.listeningMode === 'vad') {
		return 'Speak freely to log progress • Say "Hey Waypoint..." for a reply • Say "Summarize" to finish';
	}
	return 'Tap to start/stop voice check-in • Say "Hey Waypoint..." for a reply • Say "Summarize" to finish';
});

const pulseScale = computed(() => {
	if (state.isManualRecording) return 1.08;
	if (state.isSpeakingUser) return 1 + Math.min(0.16, state.audioLevel * 0.2);
	if (state.isTtsSpeaking) return 1.05;
	return 1;
});

onMounted(() => {
	if (categories.value.length === 0) {
		void loadDashboard();
	}
	if (!selectedCategory.value && categories.value.length > 0) {
		selectedCategory.value = categories.value[0].id;
	}
});

onUnmounted(() => {
	void exitFocusSession();
});

async function handleTapSurface(): Promise<void> {
	if (state.status !== 'active' || state.isTranscribing || state.isTtsSpeaking) {
		return;
	}
	if (state.isManualRecording) {
		await stopManualRecording(false);
	} else {
		await startManualRecording();
	}
}

async function handleSubmitTyped(): Promise<void> {
	const text = typedNote.value.trim();
	if (!text || state.status !== 'active' || state.isThinking) return;
	typedNote.value = '';
	await handleSpokenText(text, false);
}

async function handleSaveSummary(): Promise<void> {
	const cat = selectedCategory.value || categories.value[0]?.id;
	if (cat) {
		setTargetCategory(cat);
	}
	const saved = await saveSummary(cat, customTitle.value.trim() || undefined);
	if (saved) {
		await loadDashboard();
	}
}

async function handleExit(): Promise<void> {
	await exitFocusSession();
	emit('exit');
}

async function handleOpenSavedTask(): Promise<void> {
	const target = state.savedTarget;
	if (!target) return;
	const wid = state.attachedTask?.workspaceId;
	await exitFocusSession();
	if (wid) {
		openTaskOverview(wid, target.category, target.id, target.stage);
	} else {
		emit('exit');
	}
}
</script>

<template>
	<section class="focus-view" aria-label="Focus Mode">
		<header class="focus-topbar">
			<div class="focus-topbar-left">
				<UiBadge variant="accent">
					<AppIcon name="bullseye" />
					<span>Focus Mode</span>
				</UiBadge>
				<span v-if="state.attachedTask" class="focus-task-label">
					{{ state.attachedTask.title || state.attachedTask.taskId }}
				</span>
				<span v-else class="focus-task-label">Standalone Session</span>
			</div>

			<div class="focus-topbar-center">
				<span class="focus-timer" aria-label="Elapsed session time">
					<AppIcon name="clock" />
					<span>{{ timerText }}</span>
				</span>
			</div>

			<div class="focus-topbar-right">
				<UiButton
					variant="ghost"
					size="sm"
					:icon="state.ttsEnabled ? 'volume-high' : 'volume-mute'"
					:aria-label="state.ttsEnabled ? 'Mute spoken replies' : 'Enable spoken replies'"
					@click="setTtsEnabled(!state.ttsEnabled)"
				>
					{{ state.ttsEnabled ? 'TTS On' : 'TTS Off' }}
				</UiButton>
				<UiButton
					variant="ghost"
					size="sm"
					@click="setChimeEnabled(!state.chimeEnabled)"
				>
					{{ state.chimeEnabled ? 'Chime On' : 'Chime Off' }}
				</UiButton>
				<UiButton variant="ghost" size="sm" icon="close" @click="handleExit">
					Exit
				</UiButton>
			</div>
		</header>

		<ErrorBanner v-if="state.error" :message="state.error" />

		<!-- Active / Summarizing Phase -->
		<div v-if="state.status === 'active' || state.status === 'summarizing'" class="focus-main">
			<button
				type="button"
				class="focus-tap-surface"
				:class="{
					'is-recording': state.isManualRecording || state.isSpeakingUser,
					'is-speaking-tts': state.isTtsSpeaking,
					'is-thinking': state.isThinking || state.isTranscribing || state.status === 'summarizing',
					'is-paused': state.listeningMode === 'paused',
				}"
				:disabled="state.status === 'summarizing'"
				@click="handleTapSurface"
			>
				<span
					class="focus-orb"
					:style="{ transform: `scale(${pulseScale})` }"
					aria-hidden="true"
				>
					<AppIcon
						:name="
							state.isTtsSpeaking
								? 'volume-high'
								: state.listeningMode === 'paused'
									? 'pause'
									: 'mic'
						"
					/>
				</span>
				<span class="focus-status-headline">{{ statusHeadline }}</span>
				<span class="focus-status-subtext">{{ statusSubtext }}</span>
			</button>

			<div class="focus-controls">
				<UiButton
					variant="secondary"
					size="md"
					:icon="state.listeningMode === 'paused' ? 'play' : 'pause'"
					:disabled="state.status === 'summarizing'"
					@click="toggleListeningPaused"
				>
					{{ state.listeningMode === 'paused' ? 'Resume Mic' : 'Pause Mic' }}
				</UiButton>
				<UiButton
					variant="primary"
					size="md"
					icon="check"
					:loading="state.status === 'summarizing'"
					@click="requestSummarize"
				>
					End &amp; Summarize
				</UiButton>
			</div>

			<form class="focus-quick-input" @submit.prevent="handleSubmitTyped">
				<div class="focus-quick-input-field">
					<UiInput
						v-model="typedNote"
						placeholder="Type a quick update, side-task, or 'Hey Waypoint...' question"
						aria-label="Quick focus update"
						:disabled="state.status === 'summarizing'"
					/>
				</div>
				<UiButton
					type="submit"
					variant="secondary"
					size="md"
					icon="send"
					:disabled="!typedNote.trim() || state.isThinking || state.status === 'summarizing'"
				>
					Send
				</UiButton>
			</form>

			<UiCard v-if="state.utterances.length > 0" padding="md" class="focus-log-card">
				<div class="focus-log-header">
					<UiHeading :level="4">Session Log ({{ state.utterances.length }})</UiHeading>
					<UiButton variant="ghost" size="sm" @click="showLog = !showLog">
						{{ showLog ? 'Hide' : 'Show' }}
					</UiButton>
				</div>
				<ul v-if="showLog" class="focus-log-list">
					<li v-for="item in state.utterances" :key="item.id" class="focus-log-item">
						<div class="focus-log-utterance">
							<UiBadge v-if="item.addressed" variant="accent">Asked</UiBadge>
							<UiBadge v-else>Logged</UiBadge>
							<span class="focus-log-text">{{ item.text }}</span>
						</div>
						<div v-if="item.toolEvents.length > 0" class="focus-log-tools">
							<UiBadge
								v-for="(tool, idx) in item.toolEvents"
								:key="idx"
								:variant="tool.ok ? 'accent' : 'default'"
							>
								{{ tool.name }}: {{ tool.detail }}
							</UiBadge>
						</div>
						<p v-if="item.reply" class="focus-log-reply">
							<strong>Waypoint:</strong> {{ item.reply }}
						</p>
					</li>
				</ul>
			</UiCard>
		</div>

		<!-- Summary Phase -->
		<div v-else-if="state.status === 'summary'" class="focus-summary-wrap">
			<UiCard padding="lg" class="focus-summary-card">
				<div class="focus-summary-header">
					<UiHeading :level="2" :subtitle="`Elapsed time: ${state.summaryResult?.elapsedFormatted ?? timerText}`">
						Session Complete
					</UiHeading>
					<UiButton
						variant="secondary"
						size="sm"
						icon="volume-high"
						:disabled="!state.summaryResult?.summary"
						@click="speakSummaryAgain"
					>
						Read Aloud
					</UiButton>
				</div>

				<p class="focus-summary-body">
					{{ state.summaryResult?.summary || 'Session ended.' }}
				</p>

				<div v-if="state.utterances.length > 0" class="focus-summary-highlights">
					<UiHeading :level="4">Logged Updates ({{ state.utterances.length }})</UiHeading>
					<ul class="focus-summary-list">
						<li v-for="item in state.utterances" :key="item.id">{{ item.text }}</li>
					</ul>
				</div>

				<UiBanner
					v-if="state.savedTarget"
					variant="success"
					:message="`Saved to ${state.savedTarget.category} / ${state.savedTarget.id} (${state.savedTarget.stage}).`"
				/>

				<div v-else-if="!state.attachedTask" class="focus-save-options">
					<UiSelect
						v-model="selectedCategory"
						label="Save completed item to category"
						:options="categoryOptions"
					/>
					<UiInput
						v-model="customTitle"
						label="Optional title"
						:placeholder="`Focus Session (${state.summaryResult?.elapsedFormatted ?? timerText})`"
					/>
				</div>

				<div class="focus-summary-actions">
					<UiButton
						v-if="!state.savedTarget"
						variant="primary"
						size="md"
						icon="save"
						:loading="state.saving"
						:disabled="!state.attachedTask && categoryOptions.length === 0"
						@click="handleSaveSummary"
					>
						{{ state.attachedTask ? 'Append to Task' : 'Save as Completed Task' }}
					</UiButton>
					<UiButton
						v-if="state.savedTarget"
						variant="primary"
						size="md"
						icon="external-link"
						@click="handleOpenSavedTask"
					>
						Open Task
					</UiButton>
					<UiButton variant="secondary" size="md" @click="handleExit">
						Done
					</UiButton>
				</div>
			</UiCard>
		</div>
	</section>
</template>

<style scoped>
.focus-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	min-height: calc(100vh - 110px);
	max-width: 820px;
	margin: 0 auto;
	padding: var(--space-sm) 0;
}

.focus-topbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	padding-bottom: var(--space-sm);
	border-bottom: 1px solid var(--border);
}

.focus-topbar-left,
.focus-topbar-right {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.focus-task-label {
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--text-h);
}

.focus-timer {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	font-family: var(--mono);
	font-size: 1.35rem;
	font-weight: 700;
	color: var(--text-h);
	padding: var(--space-xs) var(--space-sm);
	background: var(--code-bg);
	border: 1px solid var(--border);
	border-radius: var(--radius-pill);
}

.focus-main {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	flex: 1;
}

.focus-tap-surface {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: var(--space-md);
	min-height: 280px;
	width: 100%;
	padding: var(--space-xl);
	background: var(--code-bg);
	border: 2px solid var(--border);
	border-radius: var(--radius-lg);
	color: var(--text-h);
	cursor: pointer;
	transition: border-color 0.2s ease, background-color 0.2s ease;
}

.focus-tap-surface:hover:not(:disabled) {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.focus-tap-surface.is-recording {
	border-color: var(--accent);
	background: var(--accent-bg);
}

.focus-tap-surface.is-speaking-tts {
	border-color: var(--accent-border);
}

.focus-tap-surface.is-paused {
	opacity: 0.72;
}

.focus-orb {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 84px;
	height: 84px;
	border-radius: var(--radius-pill);
	background: var(--accent);
	color: var(--bg);
	font-size: 1.75rem;
	transition: transform 0.12s ease;
}

.focus-status-headline {
	font-size: 1.2rem;
	font-weight: 600;
	color: var(--text-h);
	text-align: center;
}

.focus-status-subtext {
	font-size: 0.85rem;
	color: var(--text);
	text-align: center;
	max-width: 520px;
}

.focus-controls {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: var(--space-sm);
}

.focus-quick-input {
	display: flex;
	align-items: flex-end;
	gap: var(--space-sm);
}

.focus-quick-input-field {
	flex: 1;
}

.focus-log-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.focus-log-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.focus-log-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	max-height: 240px;
	overflow-y: auto;
}

.focus-log-item {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid var(--border);
}

.focus-log-utterance {
	display: flex;
	align-items: flex-start;
	gap: var(--space-xs);
}

.focus-log-text {
	color: var(--text-h);
	font-size: 0.92rem;
}

.focus-log-tools {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.focus-log-reply {
	margin: 0;
	font-size: 0.9rem;
	color: var(--text);
}

.focus-summary-wrap {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.focus-summary-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.focus-summary-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-sm);
}

.focus-summary-body {
	margin: 0;
	font-size: 1.05rem;
	line-height: 1.6;
	color: var(--text-h);
}

.focus-summary-highlights {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.focus-summary-list {
	margin: 0;
	padding-left: var(--space-lg);
	color: var(--text);
}

.focus-save-options {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: var(--space-sm);
}

.focus-summary-actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-sm);
}
</style>
