<script setup lang="ts">
withDefaults(
	defineProps<{
		padding?: 'sm' | 'md' | 'lg';
	}>(),
	{
		padding: 'md',
	},
);
</script>

<template>
	<div class="ui-card" :class="`pad-${padding}`">
		<slot />
	</div>
</template>

<style scoped>
.ui-card {
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	color: var(--text);
	text-align: left;
	/* Add a glass effect */
	backdrop-filter: blur(10px);
	background: rgba(255, 255, 255, 0.05);
	box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1);
}

.pad-sm {
	padding: var(--space-sm);
}

.pad-md {
	padding: var(--space-md);
}

.pad-lg {
	padding: var(--space-lg);
}
</style>
