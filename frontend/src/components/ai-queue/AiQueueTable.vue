<script setup lang="ts">
import type { AiQueueEntry } from '@core/llm/ai-queue-schema.js';

defineProps<{
	entries: readonly AiQueueEntry[];
}>();

const STATUS_LABELS: Record<AiQueueEntry['status'], string> = {
	queued: 'Queued',
	running: 'Running',
	failed: 'Failed',
};

function formatTime(value: string | undefined): string {
	if (!value) {
		return '—';
	}
	const time = new Date(value);
	return Number.isNaN(time.getTime()) ? value : time.toLocaleString();
}
</script>

<template>
	<div class="ai-queue-table-wrapper">
		<table class="ai-queue-table">
			<thead>
				<tr>
					<th scope="col">Category</th>
					<th scope="col">Instance</th>
					<th scope="col">Stage</th>
					<th scope="col">Status</th>
					<th scope="col">Queued</th>
					<th scope="col">Started</th>
					<th scope="col">Detail</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="entry in entries" :key="`${entry.category}:${entry.id}`">
					<td>{{ entry.category }}</td>
					<td><code>{{ entry.instanceId }}</code></td>
					<td>{{ entry.stage }}</td>
					<td>
						<span class="status" :class="`status-${entry.status}`">
							<span v-if="entry.status === 'running'" class="status-dot" aria-hidden="true"></span>
							{{ STATUS_LABELS[entry.status] }}
						</span>
					</td>
					<td class="time">{{ formatTime(entry.enqueuedAt) }}</td>
					<td class="time">{{ formatTime(entry.startedAt) }}</td>
					<td class="detail">
						<span>{{ entry.label }}</span>
						<span v-if="entry.error" class="error-text">{{ entry.error }}</span>
					</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>

<style scoped>
.ai-queue-table-wrapper {
	overflow-x: auto;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.ai-queue-table {
	width: 100%;
	border-collapse: collapse;
	font-size: 0.88rem;
	text-align: left;
}

.ai-queue-table th,
.ai-queue-table td {
	padding: 0.55rem 0.75rem;
	border-bottom: 1px solid var(--border);
	vertical-align: top;
}

.ai-queue-table th {
	font-size: 0.75rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--text-h);
	background: var(--bg);
}

.ai-queue-table tbody tr:last-child td {
	border-bottom: none;
}

.ai-queue-table code {
	font-size: 0.78rem;
}

.time {
	white-space: nowrap;
}

.detail {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
}

.error-text {
	color: var(--accent);
	font-size: 0.8rem;
	overflow-wrap: anywhere;
}

.status {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.1rem 0.5rem;
	border-radius: var(--radius-pill);
	font-size: 0.75rem;
	font-weight: 500;
	white-space: nowrap;
	border: 1px solid var(--border);
	color: var(--text);
}

.status-running {
	color: var(--accent);
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.status-failed {
	color: var(--text-h);
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent) 6%, transparent);
	font-weight: 600;
}

.status-dot {
	width: 0.4rem;
	height: 0.4rem;
	border-radius: 50%;
	background: currentColor;
	animation: status-pulse 1.2s ease-in-out infinite;
}

@keyframes status-pulse {
	50% {
		opacity: 0.25;
	}
}
</style>
