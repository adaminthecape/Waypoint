<script setup lang="ts">
import type { AppIconName } from '@/services/icons.js';
import AppIcon from '@/components/common/AppIcon.vue';

withDefaults(
	defineProps<{
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
		size?: 'sm' | 'md';
		icon?: AppIconName;
		loading?: boolean;
		disabled?: boolean;
		type?: 'button' | 'submit' | 'reset';
	}>(),
	{
		variant: 'secondary',
		size: 'md',
		icon: undefined,
		loading: false,
		disabled: false,
		type: 'button',
	},
);
</script>

<template>
	<button
		:type="type"
		class="ui-btn"
		:class="[`variant-${variant}`, `size-${size}`]"
		:disabled="disabled || loading"
	>
		<AppIcon v-if="icon" :name="icon" />
		<slot />
	</button>
</template>

<style scoped>
.ui-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--space-xs);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	font-family: var(--sans);
	font-weight: 500;
	line-height: 1.25;
	cursor: pointer;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease,
		color 0.15s ease,
		opacity 0.15s ease;
}

.ui-btn:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.ui-btn:disabled {
	opacity: 0.55;
	cursor: default;
}

.size-sm {
	padding: var(--space-xs) var(--space-sm);
	font-size: 0.8rem;
}

.size-md {
	padding: var(--space-sm) var(--space-md);
	font-size: 0.875rem;
}

.variant-secondary {
	background: var(--bg);
	color: var(--text-h);
}

.variant-secondary:hover:not(:disabled) {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.variant-primary {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.variant-primary:hover:not(:disabled) {
	border-color: var(--accent);
}

.variant-ghost {
	background: transparent;
	border-color: transparent;
	color: var(--text);
}

.variant-ghost:hover:not(:disabled) {
	background: var(--accent-bg);
	color: var(--text-h);
}

.variant-danger {
	background: var(--bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.variant-danger:hover:not(:disabled) {
	background: var(--accent-bg);
	border-color: var(--accent);
}
</style>
