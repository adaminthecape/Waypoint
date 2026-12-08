<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';

defineProps<{
	reminderCount: number;
	disabled: boolean;
	clearingReminders?: boolean;
	removing?: boolean;
}>();

const emit = defineEmits<{
	clearReminders: [];
	remove: [];
}>();
</script>

<template>
	<UiCard
		padding="md"
		accent-color="#ef4444"
		class="settings-card danger-zone"
		aria-labelledby="cat-danger-heading"
	>
		<h2 id="cat-danger-heading">Danger Zone</h2>

		<div class="danger-row">
			<div>
				<h3 class="danger-subtitle">Clear All Reminders</h3>
				<p class="danger-desc">
					Remove all {{ reminderCount }}
					{{ reminderCount === 1 ? 'reminder' : 'reminders' }} stored in
					<code>reminders.json</code> for this category.
				</p>
			</div>
			<UiButton
				variant="danger"
				size="sm"
				icon="trash"
				:label="clearingReminders ? 'Clearing...' : 'Clear All Reminders'"
				:disabled="disabled || clearingReminders || reminderCount === 0"
				@click="emit('clearReminders')"
			/>
		</div>

		<div class="danger-divider" />

		<div class="danger-row">
			<div>
				<h3 class="danger-subtitle">Remove Category</h3>
				<p class="danger-desc">
					Removing this category permanently deletes its metadata, tasks, agents, and chat
					history from the workspace folder.
				</p>
			</div>
			<UiButton
				variant="danger"
				size="sm"
				icon="trash"
				:label="removing ? 'Removing...' : 'Remove Category'"
				:disabled="disabled"
				@click="emit('remove')"
			/>
		</div>
	</UiCard>
</template>

<style scoped>
.settings-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.settings-card h2 {
	margin: 0;
	font-size: 1.1rem;
	padding-bottom: var(--space-xs);
	border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}

.danger-zone {
	border-color: rgba(239, 68, 68, 0.45);
}

.danger-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: var(--space-md);
	flex-wrap: wrap;
}

.danger-subtitle {
	margin: 0;
	font-size: 0.95rem;
	color: var(--text-h);
}

.danger-desc {
	margin: 0.25rem 0 0;
	font-size: 0.86rem;
}

.danger-divider {
	height: 1px;
	background: var(--border);
}
</style>
