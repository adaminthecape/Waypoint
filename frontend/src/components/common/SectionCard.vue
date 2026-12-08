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
	border: 1px solid color-mix(in srgb, var(--border) 85%, rgba(255, 255, 255, 0.14));
	border-radius: var(--radius-md);
	padding: var(--space-md);
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--code-bg) 78%, transparent),
		color-mix(in srgb, var(--bg) 70%, transparent)
	);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	box-shadow: var(--card-shadow);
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
