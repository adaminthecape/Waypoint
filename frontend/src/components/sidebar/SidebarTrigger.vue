<script setup lang="ts">
import UiTooltip from '@/components/ui/UiTooltip.vue';

const emit = defineEmits<{
	open: [];
}>();
</script>

<template>
	<UiTooltip text="Open sidebar" position="right">
		<button
			type="button"
			class="sidebar-trigger"
			aria-label="Open sidebar"
			@click="emit('open')"
		>
			<img src="/favicon.svg" alt="" class="sidebar-trigger-logo" />
		</button>
	</UiTooltip>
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
	border-radius: 10px;
	border: none;
	background: transparent;
	box-shadow: var(--shadow);
	cursor: pointer;
	transition:
		box-shadow 0.2s ease,
		transform 0.15s ease;
}

.sidebar-trigger:hover {
	box-shadow: 0 0 0 3px var(--accent-bg);
}

.sidebar-trigger:active {
	transform: scale(0.96);
}

.sidebar-trigger:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.sidebar-trigger-logo {
	width: 100%;
	height: 100%;
	display: block;
}
</style>
