<script setup lang="ts">
import { computed } from 'vue';
import type { SttPhase } from '@/state/sttState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';

const props = withDefaults(
	defineProps<{
		phase: SttPhase;
		transcript: string;
		disabled?: boolean;
		error?: string | null;
		placeholder?: string;
	}>(),
	{
		disabled: false,
		error: null,
		placeholder: 'Dictate into task content',
	},
);

const emit = defineEmits<{
	'toggle-record': [];
	accept: [text: string];
	redo: [];
}>();

const isRecording = computed(() => props.phase === 'recording');
const isTranscribing = computed(() => props.phase === 'transcribing');
const hasTranscript = computed(
	() => props.phase === 'idle' && props.transcript.trim().length > 0,
);

const recordButtonLabel = computed(() => {
	if (isRecording.value) return 'Stop recording';
	if (isTranscribing.value) return 'Transcribing';
	return 'Start recording';
});
</script>

<template>
	<div class="dictation-wrapper">
		<ErrorBanner :message="props.error ?? null" />

		<div class="dictation-bar">
			<button
				type="button"
				class="record-btn"
				:class="{ recording: isRecording, transcribing: isTranscribing }"
				:disabled="props.disabled || isTranscribing"
				:aria-label="recordButtonLabel"
				:aria-pressed="isRecording"
				:title="recordButtonLabel"
				@click="emit('toggle-record')"
			>
				<AppIcon :name="isRecording ? 'stop' : 'play'" />
			</button>

			<div class="transcript-box">
				<span v-if="isRecording" class="status-text">Recording…</span>
				<span v-else-if="isTranscribing" class="status-text">Transcribing…</span>
				<span v-else-if="hasTranscript" class="transcript-text">{{ props.transcript }}</span>
				<span v-else class="placeholder-text">{{ props.placeholder }}</span>
			</div>

			<div v-if="hasTranscript" class="transcript-actions">
				<button
					type="button"
					class="action-btn accept-btn"
					:disabled="props.disabled"
					title="Accept transcription"
					aria-label="Accept transcription"
					@click="emit('accept', props.transcript)"
				>
					<AppIcon name="check" />
					<span>Accept</span>
				</button>
				<button
					type="button"
					class="action-btn redo-btn"
					:disabled="props.disabled"
					title="Redo transcription"
					aria-label="Redo transcription"
					@click="emit('redo')"
				>
					<AppIcon name="reset" />
					<span>Redo</span>
				</button>
			</div>
		</div>
	</div>
</template>

<style scoped>
.dictation-wrapper {
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
}

.dictation-bar {
	display: flex;
	align-items: center;
	gap: 0.6rem;
	padding: 0.45rem 0.55rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--surface, var(--bg));
}

.record-btn {
	flex-shrink: 0;
	width: 2rem;
	height: 2rem;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	cursor: pointer;
}

.record-btn.recording {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
}

.record-btn:disabled {
	opacity: 0.55;
	cursor: not-allowed;
}

.transcript-box {
	flex: 1;
	min-width: 0;
	font-size: 0.85rem;
	line-height: 1.35;
}

.transcript-text {
	color: var(--text-h);
	word-break: break-word;
}

.status-text,
.placeholder-text {
	color: var(--text);
	opacity: 0.75;
}

.transcript-actions {
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
}

.action-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.3rem 0.55rem;
	border-radius: var(--radius-sm);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.8rem;
	cursor: pointer;
}

.accept-btn {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
}

.action-btn:disabled {
	opacity: 0.55;
	cursor: not-allowed;
}
</style>
