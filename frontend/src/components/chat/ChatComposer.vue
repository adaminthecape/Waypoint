<script setup lang="ts">
import { computed, ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';

const props = withDefaults(
	defineProps<{
		disabled?: boolean;
		sending?: boolean;
		placeholder?: string;
	}>(),
	{
		disabled: false,
		sending: false,
		placeholder: 'Ask the assistant or request a change...',
	},
);

const emit = defineEmits<{
	send: [message: string];
}>();

const draft = ref('');
const inputRef = ref<HTMLTextAreaElement | null>(null);
const canSend = computed(() => !props.disabled && !props.sending && draft.value.trim().length > 0);

function appendText(text: string): void {
	const trimmed = text.trim();
	if (trimmed) {
		draft.value = draft.value.trim() ? `${draft.value.trimEnd()}\n${trimmed}` : trimmed;
	}
	inputRef.value?.focus();
}

defineExpose({ appendText });

function handleSubmit(): void {
	if (!canSend.value) {
		return;
	}
	const text = draft.value.trim();
	draft.value = '';
	emit('send', text);
}

function handleKeydown(event: KeyboardEvent): void {
	if (event.key === 'Enter' && !event.shiftKey) {
		event.preventDefault();
		handleSubmit();
	}
}
</script>

<template>
	<form class="chat-composer" @submit.prevent="handleSubmit">
		<textarea
			ref="inputRef"
			v-model="draft"
			class="composer-input"
			rows="2"
			:placeholder="placeholder"
			:disabled="disabled || sending"
			aria-label="Chat message"
			@keydown="handleKeydown"
		/>
		<button
			type="submit"
			class="composer-send"
			:disabled="!canSend"
			title="Send message (Enter)"
		>
			<AppIcon name="send" />
			<span>{{ sending ? 'Sending...' : 'Send' }}</span>
		</button>
	</form>
</template>

<style scoped>
.chat-composer {
	display: flex;
	align-items: flex-end;
	gap: 0.5rem;
}

.composer-input {
	flex: 1;
	min-height: 2.6rem;
	max-height: 140px;
	resize: vertical;
	padding: 0.5rem 0.7rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
	line-height: 1.4;
	box-sizing: border-box;
}

.composer-input:focus {
	outline: none;
	border-color: var(--accent-border);
}

.composer-input:disabled {
	opacity: 0.65;
	cursor: not-allowed;
}

.composer-send {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.5rem 0.9rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	font-weight: 500;
	cursor: pointer;
	flex-shrink: 0;
}

.composer-send:hover:not(:disabled) {
	border-color: var(--accent);
}

.composer-send:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
