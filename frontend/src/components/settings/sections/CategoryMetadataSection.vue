<script setup lang="ts">
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';

defineProps<{
	categoryId: string;
	title: string;
	frequency: string;
	description: string;
	starterContent: string;
	titleError: string | null;
	disabled: boolean;
}>();

const emit = defineEmits<{
	'update:title': [value: string];
	'update:frequency': [value: string];
	'update:description': [value: string];
	'update:starterContent': [value: string];
}>();
</script>

<template>
	<UiCard
		padding="md"
		accent-color="var(--accent)"
		class="settings-card"
		aria-labelledby="cat-meta-heading"
	>
		<h2 id="cat-meta-heading">Metadata</h2>

		<div class="form-grid">
			<UiInput :model-value="categoryId" label="Category ID" disabled />

			<UiInput
				:model-value="title"
				label="Title"
				placeholder="Category title"
				required
				:disabled="disabled"
				:error="titleError"
				@update:model-value="emit('update:title', $event)"
			/>

			<UiInput
				:model-value="frequency"
				label="Frequency (optional)"
				placeholder="e.g. daily, weekly, on-demand"
				:disabled="disabled"
				@update:model-value="emit('update:frequency', $event)"
			/>

			<UiTextarea
				:model-value="description"
				class="full-width"
				label="Description (optional)"
				:rows="2"
				placeholder="Describe what tasks in this category represent"
				:disabled="disabled"
				@update:model-value="emit('update:description', $event)"
			/>

			<div class="field full-width">
				<UiTextarea
					:model-value="starterContent"
					label="Starter Content (optional)"
					:rows="4"
					:placeholder="'- **Summary:** \n- **Context:** \n- **Notes:** '"
					:disabled="disabled"
					@update:model-value="emit('update:starterContent', $event)"
				/>
				<small class="field-hint">
					Pre-fills the Content box when clicking Add Task in this category.
				</small>
			</div>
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

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: var(--space-sm);
}

.field {
	display: flex;
	flex-direction: column;
	gap: 0.3rem;
}

.field-hint {
	font-size: 0.8rem;
	opacity: 0.8;
}

.full-width {
	grid-column: 1 / -1;
}
</style>
