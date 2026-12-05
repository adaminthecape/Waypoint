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
