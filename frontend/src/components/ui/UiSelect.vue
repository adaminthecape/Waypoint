<script setup lang="ts">
withDefaults(
	defineProps<{
		modelValue: string;
		label?: string;
		disabled?: boolean;
		id?: string;
	}>(),
	{
		label: undefined,
		disabled: false,
		id: undefined,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: string];
}>();

function onChange(event: Event): void {
	const target = event.target as HTMLSelectElement | null;
	emit('update:modelValue', target?.value ?? '');
}
</script>

<template>
	<div class="ui-field">
		<label v-if="label" :for="id" class="ui-label">{{ label }}</label>
		<select
			:id="id"
			:value="modelValue"
			:disabled="disabled"
			class="ui-select"
			@change="onChange"
		>
			<slot />
		</select>
	</div>
</template>

<style scoped>
.ui-field {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	text-align: left;
}

.ui-label {
	font-size: 0.85rem;
	font-weight: 500;
	color: var(--text-h);
}

.ui-select {
	width: 100%;
	box-sizing: border-box;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.9rem;
	cursor: pointer;
	transition: border-color 0.15s ease;
}

.ui-select:focus-visible {
	outline: none;
	border-color: var(--accent);
}

.ui-select:disabled {
	opacity: 0.55;
	cursor: default;
}
</style>
