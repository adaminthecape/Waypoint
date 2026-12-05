<script setup lang="ts">
import type { InstanceListing } from '@core/pipeline/instances/types.js';
import TaskContentLabel from '@/components/common/TaskContentLabel.vue';

defineProps<{
	instance: InstanceListing;
	focused: boolean;
	accentColor?: string;
}>();

const emit = defineEmits<{
	focus: [taskId: string];
	open: [taskId: string];
}>();
</script>

<template>
	<div
		class="kanban-card"
		:class="{ focused }"
		:style="focused && accentColor ? { '--card-focus-color': accentColor } : undefined"
		role="button"
		tabindex="0"
		:aria-pressed="focused"
		@click.stop="emit('focus', instance.id)"
		@dblclick.stop="emit('open', instance.id)"
		@keydown.enter.prevent="emit('open', instance.id)"
		@keydown.space.prevent="emit('focus', instance.id)"
	>
		<TaskContentLabel class="card-title" :content="instance.content" :max-lines="3" />
		<p v-if="instance.intent" class="card-intent">{{ instance.intent }}</p>
		<div class="card-meta">
			<code class="card-id">{{ instance.id }}</code>
			<span v-if="instance.running" class="card-running" role="status">
				<span class="card-running-dot" aria-hidden="true"></span>
				Running
			</span>
		</div>
	</div>
</template>

<style scoped>
.kanban-card {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	padding: 0.65rem 0.75rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
	text-align: left;
	cursor: pointer;
	user-select: none;
	transition:
		border-color 0.12s ease,
		box-shadow 0.12s ease,
		background-color 0.12s ease;
}

.kanban-card:hover {
	border-color: var(--accent-border);
}

.kanban-card.focused {
	border-color: var(--card-focus-color, var(--accent));
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--card-focus-color, var(--accent)) 22%, transparent);
	background: color-mix(in srgb, var(--card-focus-color, var(--accent)) 6%, var(--bg));
}

.card-title {
	font-size: 0.9rem;
	font-weight: 500;
	color: var(--text-h);
	line-height: 1.3;
}

.card-intent {
	margin: 0;
	font-size: 0.78rem;
	line-height: 1.35;
	color: var(--text);
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}

.card-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.4rem;
}

.card-id {
	font-size: 0.7rem;
	padding: 0.1rem 0.35rem;
	opacity: 0.8;
}

.card-running {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	font-size: 0.7rem;
	padding: 0.1rem 0.4rem;
	border-radius: var(--radius-pill);
	color: var(--accent);
	background: color-mix(in srgb, var(--accent) 12%, transparent);
}

.card-running-dot {
	width: 0.4rem;
	height: 0.4rem;
	border-radius: 50%;
	background: currentColor;
	animation: card-running-pulse 1.2s ease-in-out infinite;
}

@keyframes card-running-pulse {
	50% {
		opacity: 0.25;
	}
}
</style>
