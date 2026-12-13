<script setup lang="ts">
import { computed } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = defineProps<{
	workspaceId: string;
	category: CategoryMetadata;
	expanded: boolean;
	highlighted: boolean;
	highlightedTaskId: string | null;
	loading: boolean;
	instances: readonly InstanceSummary[];
}>();

const emit = defineEmits<{
	toggle: [workspaceId: string, categoryId: string];
	select: [workspaceId: string, categoryId: string];
	selectTask: [workspaceId: string, categoryId: string, taskId: string];
}>();

const categoryId = computed(() => props.category.name ?? props.category.title);

const visibleInstances = computed(() => {
	const allowed = props.category.sidebarStages;
	if (!allowed) {
		return props.instances;
	}
	const allowedSet = new Set(allowed);
	return props.instances.filter((instance) => allowedSet.has(instance.stage));
});
</script>

<template>
	<div class="sidebar-category">
		<div class="category-row" :class="{ highlighted }">
			<UiButton
				variant="ghost"
				size="xs"
				:icon="expanded ? 'chevron-down' : 'chevron-right'"
				class="chevron-btn"
				:aria-expanded="expanded"
				:aria-label="expanded ? 'Collapse category' : 'Expand category'"
				@click="emit('toggle', workspaceId, categoryId)"
			/>
			<UiButton
				variant="ghost"
				size="xs"
				align="start"
				icon="category"
				:label="category.title"
				class="category-select"
				@click="emit('select', workspaceId, categoryId)"
			/>
		</div>

		<div v-if="expanded" class="category-children">
			<p v-if="loading" class="sidebar-note">Loading tasks...</p>
			<p v-else-if="visibleInstances.length === 0" class="sidebar-note">No tasks</p>
			<ul v-else class="instance-list">
				<li v-for="instance in visibleInstances" :key="instance.id" class="instance-item">
					<UiButton
						variant="ghost"
						size="xs"
						align="start"
						block
						class="instance-btn"
						:class="{ highlighted: highlightedTaskId === instance.id }"
						@click="emit('selectTask', workspaceId, categoryId, instance.id)"
					>
						<AppIcon name="task" class="instance-icon" />
						<span class="instance-title">{{ instance.title || instance.id }}</span>
						<span class="instance-stage">{{ instance.stage }}</span>
					</UiButton>
				</li>
			</ul>
		</div>
	</div>
</template>

<style scoped>
.sidebar-category {
	display: flex;
	flex-direction: column;
}

.category-row {
	display: flex;
	align-items: center;
	gap: 0;
	border-radius: var(--radius-md);
}

.category-row:hover,
.category-row.highlighted {
	background: var(--accent-bg);
}

.chevron-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.1rem;
	height: 1.65rem;
	padding: 0;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text-h);
	font-size: 0.7rem;
	cursor: pointer;
	flex-shrink: 0;
}

.chevron-btn:hover {
	color: var(--accent);
}

.category-select {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	padding: 0.28rem 0.35rem 0.28rem 0.05rem;
	border: none;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	text-align: left;
	cursor: pointer;
}

.category-select :deep(.ui-btn-label) {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.category-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chevron {
	font-size: 0.7rem;
	opacity: 0.75;
}

.item-icon {
	font-size: 0.8rem;
	color: var(--accent);
	flex-shrink: 0;
}

.category-children {
	margin-left: 0.55rem;
	padding-left: 0.4rem;
	border-left: 1px solid var(--border);
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
	margin-top: 0.1rem;
	margin-bottom: 0.2rem;
}

.sidebar-note {
	margin: 0.15rem 0;
	padding: 0.2rem 0.4rem;
	font-size: 0.78rem;
	opacity: 0.75;
	text-align: left;
}

.instance-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
}

.instance-btn {
	width: 100%;
	display: flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.25rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	font: inherit;
	font-size: 0.8rem;
	text-align: left;
	cursor: pointer;
}

.instance-btn:hover,
.instance-btn.highlighted {
	background: var(--accent-bg);
	color: var(--text-h);
}

.instance-icon {
	font-size: 0.72rem;
	opacity: 0.75;
	flex-shrink: 0;
}

.instance-title {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.instance-stage {
	font-size: 0.68rem;
	padding: 0.05rem 0.35rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	flex-shrink: 0;
}
</style>
