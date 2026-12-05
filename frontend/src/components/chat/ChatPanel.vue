<script setup lang="ts">
import { ref, type DeepReadonly } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import ChatComposer from '@/components/chat/ChatComposer.vue';
import ChatMessageList from '@/components/chat/ChatMessageList.vue';
import VoiceDictationBar from '@/components/speech/VoiceDictationBar.vue';
import type { ChatMessageItem } from '@/state/chatState.js';
import type { SttPhase } from '@/state/sttState.js';

withDefaults(
	defineProps<{
		messages: readonly DeepReadonly<ChatMessageItem>[];
		loading?: boolean;
		sending?: boolean;
		clearing?: boolean;
		error?: string | null;
		title?: string;
		showHeader?: boolean;
		placeholder?: string;
		emptyText?: string;
		speechEnabled?: boolean;
		sttPhase?: SttPhase;
		sttTranscript?: string;
		sttError?: string | null;
	}>(),
	{
		loading: false,
		sending: false,
		clearing: false,
		error: null,
		title: 'Chat',
		showHeader: true,
		placeholder: undefined,
		emptyText: undefined,
		speechEnabled: false,
		sttPhase: 'idle',
		sttTranscript: '',
		sttError: null,
	},
);

const emit = defineEmits<{
	send: [message: string];
	clear: [];
	'toggle-record': [];
	'accept-transcript': [];
	'redo-transcript': [];
}>();

const composerRef = ref<InstanceType<typeof ChatComposer> | null>(null);

function handleAcceptTranscript(text: string): void {
	composerRef.value?.appendText(text);
	emit('accept-transcript');
}
</script>

<template>
	<div class="chat-panel">
		<div v-if="showHeader" class="chat-panel-header">
			<span class="chat-panel-title">{{ title }}</span>
			<button
				v-if="messages.length > 0"
				type="button"
				class="btn-clear-chat"
				:disabled="sending || clearing || loading"
				title="Clear chat history"
				@click="emit('clear')"
			>
				<AppIcon name="trash" />
				<span>{{ clearing ? 'Clearing...' : 'Clear' }}</span>
			</button>
		</div>

		<ErrorBanner :message="error" />

		<ChatMessageList :messages="messages" :loading="loading" :empty-text="emptyText" />

		<VoiceDictationBar
			v-if="speechEnabled"
			:phase="sttPhase"
			:transcript="sttTranscript"
			:disabled="loading || sending || clearing"
			:error="sttError"
			placeholder="Dictate a chat message"
			@toggle-record="emit('toggle-record')"
			@accept="handleAcceptTranscript"
			@redo="emit('redo-transcript')"
		/>

		<ChatComposer ref="composerRef" :disabled="loading || clearing" :sending="sending" :placeholder="placeholder" @send="emit('send', $event)" />
	</div>
</template>

<style scoped>
.chat-panel {
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
}

.chat-panel-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
}

.chat-panel-title {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--text-h);
}

.btn-clear-chat {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.25rem 0.55rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text);
	font: inherit;
	font-size: 0.78rem;
	cursor: pointer;
}

.btn-clear-chat:hover:not(:disabled) {
	border-color: #ef4444;
	color: #ef4444;
}

.btn-clear-chat:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
