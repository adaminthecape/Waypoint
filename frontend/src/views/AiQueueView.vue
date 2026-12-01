<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import AiQueueTable from '@/components/ai-queue/AiQueueTable.vue';
import { useAiQueueState } from '@/state/aiQueueState.js';

const emit = defineEmits<{
	back: [];
}>();

const { entries, loaded, status, refresh, startPolling, stopPolling } = useAiQueueState();

onMounted(startPolling);
onUnmounted(stopPolling);
</script>

<template>
	<main class="mx-auto flex w-full max-w-5xl flex-col gap-5 p-6 text-left">
		<header class="flex flex-wrap items-center justify-between gap-3">
			<div>
				<h1 class="m-0 text-2xl font-bold text-heading">AI Queue</h1>
				<p class="mt-1 text-sm text-text">
					Stage agent jobs queued or running across all categories, oldest first. Jobs run one at a time.
				</p>
			</div>
			<div class="flex gap-2">
				<button
					type="button"
					:disabled="status.loading"
					class="rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-heading hover:border-accent-border cursor-pointer disabled:cursor-default disabled:opacity-55"
					@click="refresh"
				>
					Refresh
				</button>
				<button
					type="button"
					class="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-heading hover:border-accent-border cursor-pointer"
					@click="emit('back')"
				>
					<AppIcon name="arrow-left" />
					<span>Back to Settings</span>
				</button>
			</div>
		</header>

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
