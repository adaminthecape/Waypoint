<script setup lang="ts">
import SectionCard from '@/components/common/SectionCard.vue';
import type { ForgottenTask } from '@/types/dashboard.js';

defineProps<{
	items: readonly ForgottenTask[];
}>();

const emit = defineEmits<{
	snooze: [taskId: string];
}>();
</script>

<template>
	<SectionCard
		heading-id="forgotten-heading"
		title="Needs attention"
		subtitle="Deal with it now, or snooze for 3 days."
		:empty="items.length === 0"
		empty-text="Nothing forgotten right now."
	>
		<ul class="item-list">
			<li v-for="item in items" :key="item.id" class="item-row">
				<div class="item-main">
					<span class="item-title">{{ item.title }}</span>
					<span class="item-meta">{{ item.categoryTitle }} · {{ item.detail }}</span>
				</div>
				<button type="button" class="snooze-btn" @click="emit('snooze', item.id)">
					Snooze 3d
				</button>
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
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
	padding: 0.5rem 0.75rem;
	border: 1px solid var(--border);
	border-radius: 6px;
}

.item-main {
	display: flex;
	flex-direction: column;
	text-align: left;
}

.item-title {
	color: var(--text-h);
	font-weight: 500;
}

.item-meta {
	font-size: 0.8rem;
}

.snooze-btn {
	padding: 0.35rem 0.65rem;
	border-radius: 6px;
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text-h);
	cursor: pointer;
}
</style>
