<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';

const emit = defineEmits<{
	open: [];
}>();
</script>

<template>
	<UiButton
		variant="secondary"
		size="sm"
		icon="bars"
		class="sidebar-trigger"
		aria-label="Open sidebar"
		tooltip="Open sidebar"
		tooltip-position="right"
		@click="emit('open')"
	/>
</template>

<style scoped>
.sidebar-trigger {
	position: fixed;
	bottom: 1rem;
	left: 1rem;
	z-index: 40;
	width: 2.5rem;
	height: 2.5rem;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	box-shadow: var(--shadow);
	cursor: pointer;
	transition:
		border-color 0.2s ease,
		background-color 0.2s ease,
		transform 0.15s ease;
}

.sidebar-trigger:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.sidebar-trigger:active {
	transform: scale(0.96);
}

.sidebar-trigger:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}
</style>
