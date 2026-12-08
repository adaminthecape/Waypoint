<script setup lang="ts">
withDefaults(
	defineProps<{
		padding?: 'none' | 'sm' | 'md' | 'lg';
		accentColor?: string;
	}>(),
	{
		padding: 'md',
		accentColor: undefined,
	},
);
</script>

<template>
	<div
		class="ui-card"
		:class="[`pad-${padding}`, { 'has-accent': Boolean(accentColor) }]"
		:style="accentColor ? { '--card-accent': accentColor } : undefined"
	>
		<slot />
	</div>
</template>

<style scoped>
.ui-card {
	border: 1px solid color-mix(in srgb, var(--border) 85%, rgba(255, 255, 255, 0.14));
	border-radius: var(--radius-md);
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--code-bg) 78%, transparent),
		color-mix(in srgb, var(--bg) 70%, transparent)
	);
	color: var(--text);
	text-align: left;
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	box-shadow: var(--card-shadow);
	transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.ui-card.has-accent {
	border-top: 3px solid var(--card-accent);
}

.pad-none {
	padding: 0;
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
