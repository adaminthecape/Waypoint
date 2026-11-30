<script setup lang="ts">
import type { CategoryCardItem } from '@/types/dashboard.js';
import AppIcon from '@/components/common/AppIcon.vue';

defineProps<{
	category: CategoryCardItem;
	expanded: boolean;
}>();

const emit = defineEmits<{
	toggle: [categoryId: string];
	start: [categoryId: string];
	configure: [categoryId: string];
}>();
</script>

<template>
	<article class="category-card" :class="{ 'is-misc': category.isMisc }">
		<div class="card-header" role="button" tabindex="0" @click="emit('toggle', category.id)">
			<div class="card-title-row">
				<h3>{{ category.title }}</h3>
				<span v-if="category.isMisc" class="misc-badge">Catch-all</span>
			</div>
			<p class="card-progress">
				In progress: {{ category.inProgress }} | Done: {{ category.done }}
			</p>
		</div>

		<div class="card-actions">
			<button type="button" class="start-btn" @click="emit('start', category.id)">
				Start here
			</button>
			<button
				type="button"
				class="configure-btn"
				title="Category settings"
				aria-label="Category settings"
				@click="emit('configure', category.id)"
			>
				<AppIcon name="cog" />
			</button>
		</div>

		<div v-if="expanded" class="card-tasks">
			<p v-if="category.tasks.length === 0" class="empty-tasks">No tasks loaded.</p>
			<ul v-else>
				<li v-for="task in category.tasks" :key="task.id">
					{{ task.title }} ({{ task.stage }})
				</li>
			</ul>
		</div>
	</article>
</template>

<style scoped>
.category-card {
	border: 1px solid var(--border);
	border-radius: 8px;
	padding: 0.85rem 1rem;
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
	text-align: left;
}

.category-card.is-misc {
	border-style: dashed;
}

.card-header {
	cursor: pointer;
}

.card-title-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
}

.card-title-row h3 {
	margin: 0;
	font-size: 1rem;
	color: var(--text-h);
}

.misc-badge {
	font-size: 0.75rem;
	padding: 0.1rem 0.45rem;
	border-radius: 999px;
	border: 1px solid var(--border);
}

.card-progress {
	margin: 0.25rem 0 0;
	font-size: 0.85rem;
}

.card-actions {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
}

.start-btn {
	padding: 0.35rem 0.75rem;
	border-radius: 6px;
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	cursor: pointer;
}

.configure-btn {
	padding: 0.35rem 0.55rem;
	border-radius: 6px;
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text);
	cursor: pointer;
}

.configure-btn:hover {
	border-color: var(--accent-border);
	color: var(--text-h);
}

.card-tasks {
	border-top: 1px solid var(--border);
	padding-top: 0.5rem;
	font-size: 0.85rem;
}

.empty-tasks {
	margin: 0;
	opacity: 0.75;
}
</style>
