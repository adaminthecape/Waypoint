<script setup lang="ts">
import SectionCard from '@/components/common/SectionCard.vue';
import type { RecentlyDoneTask } from '@/types/dashboard.js';

defineProps<{
	items: readonly RecentlyDoneTask[];
}>();
</script>

<template>
	<SectionCard
		heading-id="recently-done-heading"
		title="Recently done"
		subtitle="Completed in the last 7 days."
		:empty="items.length === 0"
		empty-text="Completed tasks will appear here."
	>
		<ul class="item-list">
			<li v-for="item in items" :key="item.id" class="item-row">
				<div class="item-title">{{ item.title }}</div>
				<div class="item-encouragement">{{ item.encouragement }}</div>
			</li>
		</ul>
	</SectionCard>
</template>

<style scoped>
.item-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
}

.item-row {
	padding: 0.6rem 0.75rem;
	border: 1px solid var(--border);
	border-radius: 6px;
	text-align: left;
}

.item-title {
	color: var(--text-h);
	font-weight: 500;
}

.item-encouragement {
	margin-top: 0.2rem;
	font-size: 0.85rem;
}
</style>
