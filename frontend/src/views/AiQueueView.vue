<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import AiQueueTable, { type AiQueueColumn } from '@/components/ai-queue/AiQueueTable.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import { useAiQueueState } from '@/state/aiQueueState.js';

withDefaults(
	defineProps<{
		title?: string;
		emptyMessage?: string;
		columns?: readonly AiQueueColumn[];
	}>(),
	{
		title: 'AI Queue',
		emptyMessage: 'Nothing is queued. Background AI jobs appear here while queued or running.',
		columns: undefined,
	},
);

const emit = defineEmits<{
	back: [];
}>();

const { entries, loaded, status, refresh, startPolling, stopPolling } = useAiQueueState();

const headerActions = computed<PageHeaderAction[]>(() => [
	{
		id: 'refresh-queue',
		label: 'Refresh',
		icon: 'reset',
		variant: 'secondary',
		disabled: status.loading,
		onClick: refresh,
	},
]);

onMounted(startPolling);
onUnmounted(stopPolling);
</script>

<template>
	<main class="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6 text-left">
		<UiPageHeader
			icon="plug"
			:title="title"
			:actions="headerActions"
		/>

		<ErrorBanner :message="status.error" />

		<section
			v-if="loaded && entries.length === 0"
			class="rounded-lg border border-border bg-surface p-5 text-sm text-text"
		>
			{{ emptyMessage }}
		</section>
		<AiQueueTable v-else-if="entries.length > 0" :entries="entries" :columns="columns" />
	</main>
</template>
