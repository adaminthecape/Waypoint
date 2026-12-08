import { readonly, ref } from 'vue';
import type { AiQueueEntry } from '@core/llm/ai-queue-schema.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { createAsyncRunner } from '@/state/asyncState.js';

/** How often the AI Queue page reloads while it is open. */
const AI_QUEUE_POLL_INTERVAL_MS = 2000;

const entries = ref<AiQueueEntry[]>([]);
const loaded = ref(false);
const runner = createAsyncRunner();
let pollTimer: ReturnType<typeof setInterval> | null = null;

/** Loads the queued and running stage agent jobs of every category. */
async function refreshAiQueue(): Promise<void> {
	if (runner.status.loading) {
		return;
	}
	const queued = await runner.run(async () => {
		const service = await getPipelineService();
		return service.listAllAiQueues();
	});
	if (queued) {
		entries.value = queued;
		loaded.value = true;
	}
}

/** Loads the queue now and keeps reloading it until {@link stopAiQueuePolling} is called. */
function startAiQueuePolling(): void {
	stopAiQueuePolling();
	void refreshAiQueue();
	pollTimer = setInterval(() => void refreshAiQueue(), AI_QUEUE_POLL_INTERVAL_MS);
}

function stopAiQueuePolling(): void {
	if (pollTimer) {
		clearInterval(pollTimer);
		pollTimer = null;
	}
}

export function useAiQueueState() {
	return {
		entries: readonly(entries),
		loaded: readonly(loaded),
		status: runner.status,
		refresh: refreshAiQueue,
		startPolling: startAiQueuePolling,
		stopPolling: stopAiQueuePolling,
	};
}
