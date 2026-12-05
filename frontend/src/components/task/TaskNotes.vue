<script setup lang="ts">
import { computed, ref } from 'vue';
import type { NoteEntry } from '@core/pipeline/instances/document-helpers.js';
import AppIcon from '@/components/common/AppIcon.vue';

const props = withDefaults(
	defineProps<{
		notes: readonly NoteEntry[];
		busy?: boolean;
		readonly?: boolean;
	}>(),
	{
		busy: false,
		readonly: false,
	},
);

const emit = defineEmits<{
	add: [text: string];
	update: [id: number, text: string];
}>();

const newNoteText = ref('');
const editingId = ref<number | null>(null);
const editingText = ref('');

const canSubmitNew = computed(() => newNoteText.value.trim().length > 0 && !props.busy && !props.readonly);
const canSaveEdit = computed(() => editingText.value.trim().length > 0 && !props.busy && !props.readonly);

function handleAdd(): void {
	const trimmed = newNoteText.value.trim();
	if (!trimmed || props.busy || props.readonly) {
		return;
	}
	emit('add', trimmed);
	newNoteText.value = '';
}

function startEdit(note: NoteEntry): void {
	if (props.busy || props.readonly) {
		return;
	}
	editingId.value = note.id;
	editingText.value = note.text;
}

function cancelEdit(): void {
	editingId.value = null;
	editingText.value = '';
}

function handleSaveEdit(): void {
	const trimmed = editingText.value.trim();
	if (editingId.value === null || !trimmed || props.busy || props.readonly) {
		return;
	}
	emit('update', editingId.value, trimmed);
	cancelEdit();
}
</script>

<template>
	<div class="task-notes">
		<p v-if="notes.length === 0" class="empty-state">No notes yet.</p>

		<ul v-else class="note-items">
			<li v-for="note in notes" :key="note.id" class="note-row">
				<template v-if="editingId === note.id">
					<form class="edit-note-form" @submit.prevent="handleSaveEdit">
						<span class="note-id">[{{ note.id }}]</span>
						<input
							v-model="editingText"
							type="text"
							class="note-input"
							:disabled="busy"
							@keydown.esc.prevent="cancelEdit"
						/>
						<button
							type="submit"
							class="btn-icon"
							:disabled="!canSaveEdit"
							title="Save note"
							aria-label="Save note"
						>
							<AppIcon name="check" />
						</button>
						<button
							type="button"
							class="btn-icon"
							:disabled="busy"
							title="Cancel"
							aria-label="Cancel edit"
							@click="cancelEdit"
						>
							<AppIcon name="close" />
						</button>
					</form>
				</template>
				<template v-else>
					<div class="note-content">
						<span class="note-id">[{{ note.id }}]</span>
						<span class="note-text">{{ note.text }}</span>
					</div>
					<button
						v-if="!readonly"
						type="button"
						class="btn-icon"
						:disabled="busy"
						:title="`Edit note ${note.id}`"
						:aria-label="`Edit note ${note.id}`"
						@click="startEdit(note)"
					>
						<AppIcon name="edit" />
					</button>
				</template>
			</li>
		</ul>

		<form v-if="!readonly" class="add-note-form" @submit.prevent="handleAdd">
			<input
				v-model="newNoteText"
				type="text"
				class="note-input"
				placeholder="Add a note..."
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
.task-notes {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.empty-state {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

.note-items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
}

.note-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0.35rem 0.5rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.note-content {
	display: flex;
	align-items: baseline;
	gap: 0.5rem;
	flex: 1;
	min-width: 0;
}

.note-id {
	font-family: var(--mono);
	font-size: 0.82rem;
	color: var(--accent);
	flex-shrink: 0;
}

.note-text {
	font-size: 0.92rem;
	color: var(--text-h);
	word-break: break-word;
}

.edit-note-form {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	flex: 1;
	min-width: 0;
}

.add-note-form {
	display: flex;
	gap: 0.5rem;
}

.note-input {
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

.note-input:focus {
	outline: none;
	border-color: var(--accent-border);
}

.btn-icon {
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

.btn-icon:hover:not(:disabled) {
	opacity: 1;
	color: var(--text-h);
	background: var(--accent-bg);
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
.btn-icon:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}
</style>
