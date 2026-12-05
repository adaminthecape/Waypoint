<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ChecklistEntry } from '@core/pipeline/instances/document-helpers.js';
import AppIcon from '@/components/common/AppIcon.vue';

const props = withDefaults(
	defineProps<{
		items: readonly ChecklistEntry[];
		busy?: boolean;
		readonly?: boolean;
	}>(),
	{
		busy: false,
		readonly: false,
	},
);

const emit = defineEmits<{
	toggle: [item: string, done: boolean];
	add: [item: string];
	remove: [item: string];
	reset: [];
}>();

const newItemText = ref('');

const doneCount = computed(() => props.items.filter((item) => item.done).length);
const hasDoneItems = computed(() => doneCount.value > 0);
const canSubmitNew = computed(() => newItemText.value.trim().length > 0 && !props.busy && !props.readonly);

function handleToggle(item: ChecklistEntry, event: Event): void {
	if (props.busy || props.readonly) {
		return;
	}
	const target = event.target as HTMLInputElement;
	emit('toggle', item.text, target.checked);
}

function handleAdd(): void {
	const trimmed = newItemText.value.trim();
	if (!trimmed || props.busy || props.readonly) {
		return;
	}
	emit('add', trimmed);
	newItemText.value = '';
}

function handleRemove(itemText: string): void {
	if (props.busy || props.readonly) {
		return;
	}
	emit('remove', itemText);
}

function handleReset(): void {
	if (props.busy || props.readonly || !hasDoneItems.value) {
		return;
	}
	emit('reset');
}
</script>

<template>
	<div class="task-checklist">
		<div v-if="items.length > 0" class="checklist-toolbar">
			<span class="progress-text">{{ doneCount }} / {{ items.length }} done</span>
			<button
				v-if="!readonly && hasDoneItems"
				type="button"
				class="btn-text"
				:disabled="busy"
				@click="handleReset"
			>
				Reset all
			</button>
		</div>

		<p v-if="items.length === 0" class="empty-state">No checklist items yet.</p>

		<ul v-else class="checklist-items">
			<li v-for="(item, index) in items" :key="`${index}-${item.text}`" class="checklist-row">
				<label class="checklist-label" :class="{ done: item.done }">
					<input
						type="checkbox"
						:checked="item.done"
						:disabled="busy || readonly"
						@change="handleToggle(item, $event)"
					/>
					<span class="item-text">{{ item.text }}</span>
				</label>
				<button
					v-if="!readonly"
					type="button"
					class="btn-remove"
					:disabled="busy"
					:title="`Remove '${item.text}'`"
					:aria-label="`Remove ${item.text}`"
					@click="handleRemove(item.text)"
				>
					<AppIcon name="trash" />
				</button>
			</li>
		</ul>

		<form v-if="!readonly" class="add-item-form" @submit.prevent="handleAdd">
			<input
				v-model="newItemText"
				type="text"
				class="add-item-input"
				placeholder="Add checklist item..."
				:disabled="busy"
			/>
			<button type="submit" class="btn-add" :disabled="!canSubmitNew">
				<AppIcon name="plus" />
				<span>Add</span>
			</button>
		</form>
	</div>
</template>

<style scoped>
.task-checklist {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.checklist-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
}

.progress-text {
	font-size: 0.85rem;
	opacity: 0.85;
}

.empty-state {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

.checklist-items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
}

.checklist-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0.35rem 0.5rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.checklist-label {
	display: flex;
	align-items: center;
	gap: 0.55rem;
	flex: 1;
	min-width: 0;
	cursor: pointer;
}

.checklist-label input[type='checkbox'] {
	accent-color: var(--accent);
	cursor: pointer;
	flex-shrink: 0;
}

.item-text {
	font-size: 0.92rem;
	color: var(--text-h);
	word-break: break-word;
}

.checklist-label.done .item-text {
	text-decoration: line-through;
	opacity: 0.65;
}

.btn-remove {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0.25rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
	opacity: 0.65;
}

.btn-remove:hover:not(:disabled) {
	opacity: 1;
	color: var(--text-h);
	background: var(--accent-bg);
}

.btn-text {
	padding: 0.2rem 0.5rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--accent);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

.btn-text:hover:not(:disabled) {
	background: var(--accent-bg);
}

.add-item-form {
	display: flex;
	gap: 0.5rem;
}

.add-item-input {
	flex: 1;
	min-width: 0;
	padding: 0.45rem 0.65rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
}

.add-item-input:focus {
	outline: none;
	border-color: var(--accent-border);
}

.btn-add {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.45rem 0.8rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.btn-add:hover:not(:disabled) {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.btn-add:disabled,
.btn-remove:disabled,
.btn-text:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}
</style>
