<script setup lang="ts">
import type { AppIconName } from '@/services/icons.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';

export interface PageHeaderAction {
	id?: string;
	label: string;
	icon?: AppIconName;
	variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
	disabled?: boolean;
	loading?: boolean;
	onClick: () => void;
}

withDefaults(
	defineProps<{
		title: string;
		caption?: string;
		codeBadge?: string;
		badge?: string;
		badgeVariant?: 'default' | 'accent';
		actions?: readonly PageHeaderAction[];
	}>(),
	{
		caption: undefined,
		codeBadge: undefined,
		badge: undefined,
		badgeVariant: 'accent',
		actions: () => [],
	},
);
</script>

<template>
	<header class="ui-page-header">
		<div class="header-main">
			<div class="title-row">
				<h1 class="page-title">{{ title }}</h1>
				<code v-if="codeBadge" class="code-badge">{{ codeBadge }}</code>
				<UiBadge v-if="badge" :variant="badgeVariant">{{ badge }}</UiBadge>
				<slot name="badges" />
			</div>

			<p v-if="caption || $slots.caption" class="page-caption">
				<slot name="caption">{{ caption }}</slot>
			</p>
			<p v-else class="page-caption is-placeholder" aria-hidden="true">&nbsp;</p>
		</div>

		<div v-if="actions.length > 0 || $slots.actions" class="header-actions">
			<slot name="actions">
				<UiButton
					v-for="(action, index) in actions"
					:key="action.id ?? `${action.label}-${index}`"
					:variant="action.variant ?? 'secondary'"
					size="sm"
					:icon="action.icon"
					:label="action.label"
					:disabled="action.disabled"
					:loading="action.loading"
					@click="action.onClick"
				/>
			</slot>
		</div>
	</header>
</template>

<style scoped>
.ui-page-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-lg);
	width: 100%;
	min-height: 4.5rem;
	padding: var(--space-xs) 0 var(--space-md);
	border-bottom: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
	box-sizing: border-box;
	text-align: left;
}

.header-main {
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: var(--space-xs);
	min-width: 0;
	flex: 1 1 auto;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-sm);
	min-height: 2rem;
}

.page-title {
	margin: 0;
	font-family: var(--heading);
	font-size: 1.5rem;
	font-weight: 600;
	line-height: 1.25;
	letter-spacing: -0.02em;
	color: var(--text-h);
}

.code-badge {
	display: inline-flex;
	align-items: center;
	padding: 0.15rem 0.5rem;
	border-radius: var(--radius-sm);
	border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
	background: color-mix(in srgb, var(--code-bg) 80%, transparent);
	font-family: var(--mono);
	font-size: 0.78rem;
	line-height: 1.3;
	color: var(--text);
}

.page-caption {
	margin: 0;
	font-size: 0.88rem;
	line-height: 1.45;
	color: var(--text);
	min-height: 1.3rem;
}

.page-caption.is-placeholder {
	visibility: hidden;
	user-select: none;
}

.header-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: var(--space-sm);
	flex-shrink: 0;
	padding-top: 0.15rem;
}

@media (max-width: 640px) {
	.ui-page-header {
		flex-direction: column;
		align-items: stretch;
		gap: var(--space-sm);
		min-height: 0;
	}

	.page-caption.is-placeholder {
		display: none;
	}

	.header-actions {
		justify-content: flex-start;
		padding-top: 0;
	}
}
</style>
