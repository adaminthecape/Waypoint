<script setup lang="ts">
import { nextTick, ref, watch, type DeepReadonly } from 'vue';
import ChatMessage from '@/components/chat/ChatMessage.vue';
import type { ChatMessageItem } from '@/state/chatState.js';

const props = withDefaults(
	defineProps<{
		messages: readonly DeepReadonly<ChatMessageItem>[];
		loading?: boolean;
		emptyText?: string;
	}>(),
	{
		loading: false,
		emptyText: 'No messages yet. Ask a question or request an update below.',
	},
);

const listRef = ref<HTMLElement | null>(null);

function isNearBottom(el: HTMLElement): boolean {
	return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}

async function scrollToBottom(): Promise<void> {
	await nextTick();
	const el = listRef.value;
	if (!el) {
		return;
	}
	el.scrollTop = el.scrollHeight;
}

watch(
	() => props.messages.length,
	() => {
		void scrollToBottom();
	},
	{ immediate: true },
);

watch(
	() => {
		const last = props.messages[props.messages.length - 1];
		return last ? `${last.id}:${last.text.length}:${last.reasoning?.length ?? 0}` : '';
	},
	() => {
		const el = listRef.value;
		if (el && isNearBottom(el)) {
			void scrollToBottom();
		}
	},
);
</script>

<template>
	<div ref="listRef" class="chat-message-list" role="log" aria-live="polite">
		<p v-if="loading" class="list-status">Loading chat history...</p>
		<p v-else-if="messages.length === 0" class="list-status">{{ emptyText }}</p>
		<template v-else>
			<ChatMessage v-for="msg in messages" :key="msg.id" :message="msg" />
		</template>
	</div>
</template>

<style scoped>
.chat-message-list {
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
	min-height: 180px;
	max-height: 420px;
	overflow-y: auto;
	padding: 0.75rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.list-status {
	margin: auto 0;
	text-align: center;
	font-size: 0.88rem;
	color: var(--text);
	opacity: 0.75;
}
</style>
