<script setup lang="ts">
import UiCard from '@/components/ui/UiCard.vue';
import CategoryDataEditor from '@/components/settings/CategoryDataEditor.vue';

defineProps<{
	data: Record<string, unknown>;
	disabled: boolean;
	saving?: boolean;
}>();

const emit = defineEmits<{
	setEntry: [key: string, value: string];
	removeKey: [key: string];
	clear: [];
}>();
</script>

<template>
	<UiCard padding="md" class="settings-card" aria-labelledby="cat-data-heading">
		<h2 id="cat-data-heading">Category Data</h2>
		<CategoryDataEditor
			:data="data"
			:disabled="disabled"
			:saving="saving"
			@set-entry="(k, v) => emit('setEntry', k, v)"
			@remove-key="emit('removeKey', $event)"
			@clear="emit('clear')"
		/>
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
</style>
