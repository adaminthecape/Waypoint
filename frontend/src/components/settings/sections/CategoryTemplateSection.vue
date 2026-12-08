<script setup lang="ts">
import UiCard from '@/components/ui/UiCard.vue';
import CategoryTemplateEditor from '@/components/settings/CategoryTemplateEditor.vue';

defineProps<{
	template: string;
	disabled: boolean;
	saving?: boolean;
	saved?: boolean;
}>();

const emit = defineEmits<{
	save: [template: string];
	clear: [];
}>();
</script>

<template>
	<UiCard padding="md" class="settings-card" aria-labelledby="cat-template-heading">
		<h2 id="cat-template-heading">Template</h2>
		<CategoryTemplateEditor
			:template="template"
			:disabled="disabled"
			:saving="saving"
			:saved="saved"
			@save="emit('save', $event)"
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
