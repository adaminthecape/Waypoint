<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import AiQueueTable from '@/components/ai-queue/AiQueueTable.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import { useAiQueueState } from '@/state/aiQueueState.js';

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
			title="AI Queue"
			caption="Stage agent jobs queued or running across all categories, oldest first. Jobs run one at a time."
			:actions="headerActions"
		/>

		<ErrorBanner :message="status.error" />

		<section
			v-if="loaded && entries.length === 0"
			class="rounded-lg border border-border bg-surface p-5 text-sm text-text"
		>
			Nothing is queued. Stage agents appear here when an instance is created or moved to a stage with an agent.
		</section>
		<AiQueueTable v-else-if="entries.length > 0" :entries="entries" />
	</main>
</template>
