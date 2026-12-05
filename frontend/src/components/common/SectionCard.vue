<script setup lang="ts">
defineProps<{
	headingId: string;
	title: string;
	subtitle?: string;
	empty: boolean;
	emptyText: string;
}>();
</script>

<template>
	<section class="section-card" :aria-labelledby="headingId">
		<div class="section-header">
			<h2 :id="headingId">{{ title }}</h2>
			<p v-if="subtitle" class="section-subtitle">{{ subtitle }}</p>
		</div>

		<p v-if="empty" class="empty-state">
			{{ emptyText }}
		</p>

		<slot v-else />
	</section>
</template>

<style scoped>
.section-card {
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	padding: var(--space-md);
}

.section-header h2 {
	margin: 0;
	font-size: 1.1rem;
	color: var(--text-h);
}

.section-subtitle {
	margin: 0.25rem 0 0.75rem;
	font-size: 0.85rem;
}

.empty-state {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}
</style>
