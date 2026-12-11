<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { ToolEvent } from '@core/llm/runner.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import OnboardingBanner from '@/components/common/OnboardingBanner.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import { formatTimerDisplay, useFocusState } from '@/state/focusState.js';
import { useAppState } from '@/state/appState.js';
import { useDashboardState } from '@/state/dashboardState.js';
import { useNavigationState } from '@/state/navigationState.js';

const emit = defineEmits<{
	exit: [];
}>();

const {
	state,
	setTtsEnabled,
	setChimeEnabled,
	setToolsEnabled,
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

const { state: appState } = useAppState();
const { categories, loadDashboard } = useDashboardState();
const { openTaskOverview } = useNavigationState();

const activeContext = computed(() => {
	if (state.attachedTask) {
		return {
			icon: 'bullseye' as const,
			label: state.attachedTask.title || state.attachedTask.taskId,
			isTask: true,
		};
	}
	const wsName = appState.activeWorkspace?.name ?? appState.activeWorkspaceId;
	return {
		icon: 'workspace' as const,
		label: wsName ? `${wsName} (General)` : 'Global Workspace',
		isTask: false,
	};
});

const typedNote = ref('');
const customTitle = ref('');
const selectedCategory = ref(state.targetCategory || '');
const showLog = ref(true);
const logListRef = ref<HTMLUListElement | null>(null);

const timerText = computed(() => formatTimerDisplay(state.elapsedSeconds));

const categoryOptions = computed(() =>
	categories.value.map((c) => ({
		value: c.id,
		label: c.title || c.id,
	})),
);

const isListeningQuietly = computed(
	() =>
		state.status === 'active' &&
		state.listeningMode === 'vad' &&
		!state.isSpeakingUser &&
		!state.isManualRecording &&
		!state.isTtsSpeaking &&
		!state.isThinking &&
		!state.isTranscribing,
);

const isLiveRecording = computed(
	() => state.isManualRecording || state.isSpeakingUser,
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
	return 'Tap to speak';
});

const statusSubtext = computed(() => {
	if (state.listeningMode === 'vad') {
		return 'Speak freely to log • "Hey Waypoint..." to ask • "Summarize" to end';
	}
	return 'Tap to speak • "Hey Waypoint..." to ask • "Summarize" to end';
});

const pulseScale = computed(() => {
	if (state.isManualRecording) return 1.06;
	if (state.isSpeakingUser) return 1 + Math.min(0.18, state.audioLevel * 0.22);
	if (state.isTtsSpeaking) return 1.04;
	return 1;
});

function formatLogTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const TOOL_LABELS: Record<string, string> = {
	list_categories: 'Checked categories',
	create_task: 'Created task',
	append_notes: 'Added note',
	update_checklist: 'Updated checklist',
	move_task_stage: 'Moved stage',
	add_reminder: 'Added reminder',
};

function formatToolBadge(tool: ToolEvent): string {
	const label = TOOL_LABELS[tool.name] ?? tool.name;
	if (!tool.ok) {
		return `${label} (failed)`;
	}
	try {
		const parsed = JSON.parse(tool.detail) as Record<string, unknown>;
		if (tool.name === 'create_task' && typeof parsed.title === 'string') {
			return `${label}: ${parsed.title}`;
		}
		if (tool.name === 'move_task_stage' && typeof parsed.to === 'string') {
			return `Moved to ${parsed.to}`;
		}
		if (tool.name === 'update_checklist' && typeof parsed.action === 'string') {
			return `Checklist: ${parsed.action} (${parsed.count ?? 1})`;
		}
	} catch {
		// Fall back to clean label when detail is not JSON
	}
	return label;
}

watch(
	() => [state.utterances.length, state.utterances.at(-1)?.reply] as const,
	async () => {
		await nextTick();
		if (logListRef.value) {
			logListRef.value.scrollTop = logListRef.value.scrollHeight;
		}
	},
);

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
			<span class="focus-timer" aria-label="Elapsed session time">
				<AppIcon name="clock" />
				<span>{{ timerText }}</span>
			</span>

			<div class="focus-topbar-actions">
				<UiButton
					:variant="state.toolsEnabled ? 'secondary' : 'ghost'"
					size="xs"
					icon="plug"
					:active="state.toolsEnabled"
					:aria-pressed="state.toolsEnabled"
					tooltip="Allow Focus Mode to create tasks, checklists, and reminders with tools"
					@click="setToolsEnabled(!state.toolsEnabled)"
				>
					{{ state.toolsEnabled ? 'Tools: On' : 'Tools: Off' }}
				</UiButton>
				<UiButton
					variant="ghost"
					size="xs"
					:icon="state.ttsEnabled ? 'volume-high' : 'volume-mute'"
					:aria-label="state.ttsEnabled ? 'Mute spoken replies' : 'Enable spoken replies'"
					@click="setTtsEnabled(!state.ttsEnabled)"
				>
					{{ state.ttsEnabled ? 'Voice On' : 'Muted' }}
				</UiButton>
				<UiButton
					variant="ghost"
					size="xs"
					@click="setChimeEnabled(!state.chimeEnabled)"
				>
					{{ state.chimeEnabled ? 'Chime On' : 'Chime Off' }}
				</UiButton>
				<UiButton variant="ghost" size="xs" icon="close" @click="handleExit">
					Exit
				</UiButton>
			</div>
		</header>

		<ErrorBanner v-if="state.error" :message="state.error" />

		<!-- Active / Summarizing Phase -->
		<div v-if="state.status === 'active' || state.status === 'summarizing'" class="focus-main">
			<OnboardingBanner
				storage-key="focus-mode-voice-ai"
				icon="mic"
				title="Voice & Local AI Focus Mode"
				message="Tap the microphone orb (or speak when listening) to log updates with local Whisper speech-to-text. Say &quot;Hey Waypoint...&quot; or type below to ask the on-device WebGPU assistant, toggle Tools to create tasks or reminders, and click End &amp; Summarize when done."
			/>

			<div class="focus-context-bar" aria-label="Active focus context">
				<AppIcon :name="activeContext.icon" class="focus-context-icon" />
				<span class="focus-context-prefix">Context:</span>
				<span class="focus-context-value">{{ activeContext.label }}</span>
			</div>

			<button
				type="button"
				class="focus-tap-surface"
				:class="{
					'is-recording': isLiveRecording,
					'is-listening-quiet': isListeningQuietly,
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
					class="focus-control-btn"
					:icon="state.listeningMode === 'paused' ? 'play' : 'pause'"
					:disabled="state.status === 'summarizing'"
					@click="toggleListeningPaused"
				>
					{{ state.listeningMode === 'paused' ? 'Resume Mic' : 'Pause Mic' }}
				</UiButton>
				<UiButton
					variant="primary"
					size="md"
					class="focus-control-btn"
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
						placeholder="Type an update or 'Hey Waypoint...'"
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

			<UiCard padding="md" class="focus-log-card">
				<div class="focus-log-header">
					<UiHeading :level="4">Session Log ({{ state.utterances.length }})</UiHeading>
					<UiButton
						v-if="state.utterances.length > 0"
						variant="ghost"
						size="xs"
						@click="showLog = !showLog"
					>
						{{ showLog ? 'Hide' : 'Show' }}
					</UiButton>
				</div>
				<p v-if="state.utterances.length === 0" class="focus-log-empty">
					Your updates, captured side-tasks, and Waypoint replies will appear here.
				</p>
				<ul v-else-if="showLog" ref="logListRef" class="focus-log-list">
					<li v-for="item in state.utterances" :key="item.id" class="focus-log-item">
						<div class="focus-log-utterance">
							<AppIcon name="mic" class="focus-log-user-icon" aria-hidden="true" />
							<span class="focus-log-time">{{ formatLogTime(item.timestamp) }}</span>
							<UiBadge v-if="item.addressed" variant="accent">Asked</UiBadge>
							<span class="focus-log-text">{{ item.text }}</span>
						</div>
						<div v-if="item.toolEvents.length > 0" class="focus-log-tools">
							<UiBadge
								v-for="(tool, idx) in item.toolEvents"
								:key="idx"
								:variant="tool.ok ? 'accent' : 'default'"
							>
								{{ formatToolBadge(tool) }}
							</UiBadge>
						</div>
						<p v-if="item.reply" class="focus-log-reply">
							<AppIcon name="assistant" class="focus-log-ai-icon" aria-hidden="true" />
							<span><strong>Waypoint:</strong> {{ item.reply }}</span>
						</p>
					</li>
				</ul>
			</UiCard>
		</div>

		<!-- Summary Phase -->
		<div v-else-if="state.status === 'summary'" class="focus-summary-wrap">
			<UiCard padding="lg" class="focus-summary-card">
				<div class="focus-summary-header">
					<UiHeading
						:level="2"
						:subtitle="`Elapsed time: ${state.summaryResult?.elapsedFormatted ?? timerText}`"
					>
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
	gap: var(--space-sm);
	height: calc(100vh - 64px);
	max-width: 820px;
	width: 100%;
	box-sizing: border-box;
	margin: 0 auto;
	padding: var(--space-sm) var(--space-md) var(--space-md);
}

.focus-topbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid var(--border);
	flex-shrink: 0;
}

.focus-topbar-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.focus-timer {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	font-family: var(--mono);
	font-variant-numeric: tabular-nums;
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--text);
	padding: 0.2rem var(--space-sm);
	background: var(--code-bg);
	border: 1px solid var(--border);
	border-radius: var(--radius-pill);
}

.focus-main {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	flex: 1;
	min-height: 0;
}

.focus-context-bar {
	display: inline-flex;
	align-items: center;
	align-self: center;
	gap: var(--space-xs);
	max-width: 100%;
	padding: 0.25rem var(--space-sm);
	border-radius: var(--radius-pill);
	background: color-mix(in srgb, var(--code-bg) 90%, transparent);
	border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
	font-size: 0.8rem;
	line-height: 1.3;
	color: var(--text);
	flex-shrink: 0;
}

.focus-context-icon {
	color: var(--accent);
	flex-shrink: 0;
}

.focus-context-prefix {
	opacity: 0.8;
	flex-shrink: 0;
}

.focus-context-value {
	color: var(--text-h);
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.focus-tap-surface {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: var(--space-sm);
	min-height: 176px;
	width: 60%;
	min-width: 320px;
	padding: var(--space-xl) var(--space-lg);
	margin: 0 auto;
	margin-bottom: var(--space-xs);
	background:
		radial-gradient(
			circle at 50% 38%,
			color-mix(in srgb, var(--accent) 10%, transparent),
			transparent 70%
		),
		color-mix(in srgb, var(--code-bg) 94%, transparent);
	border: none;
	border-radius: var(--radius-lg);
	box-shadow: var(--card-shadow);
	color: var(--text-h);
	cursor: pointer;
	flex-shrink: 0;
	transition: background-color 0.25s ease, box-shadow 0.25s ease, transform 0.2s ease;
}

.focus-tap-surface:hover:not(:disabled) {
	background:
		radial-gradient(
			circle at 50% 38%,
			color-mix(in srgb, var(--accent) 16%, transparent),
			transparent 70%
		),
		color-mix(in srgb, var(--accent-bg) 55%, var(--code-bg));
}

.focus-tap-surface.is-listening-quiet {
	animation: surface-breathe 3.2s ease-in-out infinite;
}

.focus-tap-surface.is-recording {
	background:
		radial-gradient(
			circle at 50% 38%,
			color-mix(in srgb, var(--accent) 22%, transparent),
			transparent 72%
		),
		color-mix(in srgb, var(--accent-bg) 70%, var(--code-bg));
	animation: surface-pulse 1.6s ease-out infinite;
}

.focus-tap-surface.is-speaking-tts {
	box-shadow:
		var(--card-shadow),
		0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent);
}

.focus-orb {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 56px;
	height: 56px;
	border-radius: var(--radius-pill);
	background: var(--accent);
	color: var(--bg);
	font-size: 1.25rem;
	transition: transform 0.12s ease, background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

/* Soft ambient breathing ring when listening quietly */
.focus-tap-surface.is-listening-quiet .focus-orb {
	animation: orb-breathe 3.2s ease-in-out infinite;
}

/* Live ripple ring when hearing user or recording */
.focus-tap-surface.is-recording .focus-orb {
	animation: orb-ripple 1.4s ease-out infinite;
}

/* Subtle glow when TTS is speaking */
.focus-tap-surface.is-speaking-tts .focus-orb {
	box-shadow: 0 0 0 6px var(--accent-bg);
}

/* Dimmed / hollow state when mic is paused */
.focus-tap-surface.is-paused .focus-orb {
	background: transparent;
	border: 2px dashed var(--border);
	color: var(--text);
	opacity: 0.72;
	box-shadow: none;
	animation: none;
}

@keyframes surface-breathe {
	0%,
	100% {
		box-shadow:
			var(--card-shadow),
			0 0 0 0 color-mix(in srgb, var(--accent) 0%, transparent);
	}
	50% {
		box-shadow:
			var(--card-shadow),
			0 0 28px 2px color-mix(in srgb, var(--accent) 22%, transparent);
	}
}

@keyframes surface-pulse {
	0% {
		box-shadow:
			var(--card-shadow),
			0 0 0 0 color-mix(in srgb, var(--accent) 34%, transparent);
	}
	70% {
		box-shadow:
			var(--card-shadow),
			0 0 28px 14px transparent;
	}
	100% {
		box-shadow:
			var(--card-shadow),
			0 0 0 0 transparent;
	}
}

@media (prefers-reduced-motion: reduce) {
	.focus-tap-surface.is-listening-quiet,
	.focus-tap-surface.is-recording,
	.focus-tap-surface.is-listening-quiet .focus-orb,
	.focus-tap-surface.is-recording .focus-orb {
		animation: none;
	}
}

@keyframes orb-breathe {
	0%,
	100% {
		box-shadow: 0 0 0 0 var(--accent-bg);
	}
	50% {
		box-shadow: 0 0 0 10px var(--accent-bg);
	}
}

@keyframes orb-ripple {
	0% {
		box-shadow: 0 0 0 0 var(--accent-border);
	}
	70% {
		box-shadow: 0 0 0 16px transparent;
	}
	100% {
		box-shadow: 0 0 0 0 transparent;
	}
}

.focus-status-headline {
	font-size: 1rem;
	font-weight: 600;
	color: var(--text-h);
	text-align: center;
}

.focus-status-subtext {
	font-size: 0.78rem;
	color: var(--text);
	text-align: center;
	max-width: 480px;
}

.focus-controls {
	display: flex;
	gap: var(--space-sm);
	flex-shrink: 0;
}

.focus-control-btn {
	flex: 1;
	justify-content: center;
}

.focus-quick-input {
	display: flex;
	align-items: flex-end;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.focus-quick-input-field {
	flex: 1;
	min-width: 0;
}

.focus-log-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	flex: 1;
	min-height: 180px;
	overflow: hidden;
}

.focus-log-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-shrink: 0;
}

.focus-log-empty {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
	opacity: 0.8;
}

.focus-log-list {
	list-style: none;
	margin: 0;
	padding: 0 var(--space-xs) 0 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	flex: 1;
	min-height: 0;
	overflow-y: auto;
}

.focus-log-item {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid var(--border);
}

.focus-log-item:last-child {
	border-bottom: none;
}

.focus-log-utterance {
	display: flex;
	align-items: baseline;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.focus-log-user-icon {
	font-size: 0.78rem;
	color: var(--text);
	opacity: 0.65;
	flex-shrink: 0;
}

.focus-log-time {
	font-family: var(--mono);
	font-variant-numeric: tabular-nums;
	font-size: 0.75rem;
	color: var(--text);
	opacity: 0.75;
	flex-shrink: 0;
}

.focus-log-text {
	color: var(--text);
	font-size: 0.9rem;
	line-height: 1.4;
}

.focus-log-tools {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
	margin-left: var(--space-md);
}

.focus-log-reply {
	display: flex;
	align-items: flex-start;
	gap: var(--space-xs);
	margin: 0 0 0 var(--space-md);
	padding: var(--space-xs) var(--space-sm);
	border-left: 2px solid var(--accent);
	border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
	background: color-mix(in srgb, var(--accent) 7%, transparent);
	font-size: 0.88rem;
	line-height: 1.45;
	color: var(--text-h);
}

.focus-log-ai-icon {
	color: var(--accent);
	margin-top: 0.2rem;
	flex-shrink: 0;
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
