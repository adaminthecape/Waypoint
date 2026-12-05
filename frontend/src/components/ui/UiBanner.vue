<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';

withDefaults(
	defineProps<{
		message: string | null;
		variant?: 'info' | 'success' | 'warning' | 'error';
		dismissible?: boolean;
	}>(),
	{
		variant: 'info',
		dismissible: false,
	},
);

const emit = defineEmits<{
	dismiss: [];
}>();
</script>

<template>
	<div
		v-if="message"
		class="ui-banner"
		:class="`variant-${variant}`"
		:role="variant === 'error' || variant === 'warning' ? 'alert' : 'status'"
	>
		<span class="ui-banner-text">{{ message }}</span>
		<button
			v-if="dismissible"
			type="button"
			class="ui-banner-dismiss"
			aria-label="Dismiss notification"
			@click="emit('dismiss')"
		>
			<AppIcon name="close" />
		</button>
	</div>
</template>

<style scoped>
.ui-banner {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	color: var(--text-h);
	font-size: 0.875rem;
	text-align: left;
}

.variant-error,
.variant-warning {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.variant-success {
	border-color: var(--accent-border);
}

.ui-banner-text {
	flex: 1;
	min-width: 0;
}

.ui-banner-dismiss {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.5rem;
	height: 1.5rem;
	padding: 0;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
}

.ui-banner-dismiss:hover {
	color: var(--text-h);
	background: var(--bg);
}
</style>
