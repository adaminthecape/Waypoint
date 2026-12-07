<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';

const emit = defineEmits<{
	open: [];
}>();
</script>

<template>
	<section class="ai-queue-link" aria-labelledby="ai-queue-link-heading">
		<div class="ai-queue-copy">
			<h2 id="ai-queue-link-heading">AI Queue</h2>
			<p>See the stage agent jobs queued or running across all categories, and any that failed.</p>
		</div>
		<button type="button" @click="emit('open')">
			<span>Open AI Queue</span>
			<AppIcon name="chevron-right" />
		</button>
	</section>
</template>

<style scoped>
.ai-queue-link {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem 1rem;
	padding: 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	text-align: left;
}

.ai-queue-copy {
	flex: 1 1 200px;
	min-width: 0;
}

.ai-queue-link h2 {
	margin: 0;
	font-size: 1.1rem;
	color: var(--text-h);
}

.ai-queue-link p {
	margin: 0.25rem 0 0;
	font-size: 0.85rem;
}

.ai-queue-link button {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.ai-queue-link button:hover {
	border-color: var(--accent);
}
</style>
