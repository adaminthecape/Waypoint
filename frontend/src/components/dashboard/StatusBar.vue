<script setup lang="ts">
import type { DashboardCounts } from '@/types/dashboard.js';

defineProps<{
	counts: DashboardCounts;
}>();
</script>

<template>
	<header class="status-bar" aria-label="Task status summary">
		<span>In progress: <strong>{{ counts.inProgress }}</strong></span>
		<span class="sep">|</span>
		<span>Done: <strong>{{ counts.done }}</strong></span>
		<span class="sep">|</span>
		<span class="forgotten">
			Forgotten: <strong class="forgotten-count">{{ counts.forgotten }}</strong>
		</span>
	</header>
</template>

<style scoped>
.status-bar {
	display: flex;
	align-items: center;
	gap: 0.75rem;
	padding: 0.75rem 1rem;
	border: 1px solid var(--border);
	border-radius: 8px;
	font-size: 0.95rem;
}

.sep {
	color: var(--border);
}

.forgotten-count {
	font-size: 1.25rem;
	color: var(--accent);
}
</style>
