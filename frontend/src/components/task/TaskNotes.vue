<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { NoteEntry } from '@core/pipeline/instances/document-helpers.js';
import UiButton from '@/components/ui/UiButton.vue';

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
const expandedIds = ref<Set<number>>(new Set());
const truncatedIds = ref<Set<number>>(new Set());
const listRef = ref<HTMLUListElement | null>(null);
const textRefs = new Map<number, HTMLElement>();
let resizeObserver: ResizeObserver | null = null;

function setTextRef(id: number, el: unknown): void {
	if (el instanceof HTMLElement) {
		textRefs.set(id, el);
	} else {
		textRefs.delete(id);
	}
}

function measureTruncation(): void {
	const next = new Set<number>();
	for (const [id, el] of textRefs.entries()) {
		if (!expandedIds.value.has(id) && el.scrollWidth > el.clientWidth) {
			next.add(id);
		}
	}
	truncatedIds.value = next;
}

watch(
	() => props.notes.length,
	async () => {
		expandedIds.value = new Set();
		await nextTick();
		measureTruncation();
	},
);

onMounted(() => {
	void nextTick(measureTruncation);
	if (typeof ResizeObserver !== 'undefined' && listRef.value) {
		resizeObserver = new ResizeObserver(measureTruncation);
		resizeObserver.observe(listRef.value);
	}
});

onBeforeUnmount(() => {
	resizeObserver?.disconnect();
});

const canSubmitNew = computed(() => newNoteText.value.trim().length > 0 && !props.busy && !props.readonly);
const canSaveEdit = computed(() => editingText.value.trim().length > 0 && !props.busy && !props.readonly);

function isExpanded(id: number): boolean {
	return expandedIds.value.has(id);
}

function isTruncated(id: number): boolean {
	return truncatedIds.value.has(id);
}

function toggleExpand(id: number): void {
	const next = new Set(expandedIds.value);
	if (next.has(id)) {
		next.delete(id);
	} else {
		next.add(id);
	}
	expandedIds.value = next;
	void nextTick(measureTruncation);
}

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
		<div class="notes-toolbar">
			<h2 class="section-label">Notes</h2>
			<span v-if="notes.length > 0" class="notes-count">
				{{ notes.length }} {{ notes.length === 1 ? 'note' : 'notes' }}
			</span>
		</div>

		<p v-if="notes.length === 0" class="empty-state">No notes yet.</p>

		<ul v-else ref="listRef" class="note-items">
			<li
				v-for="note in notes"
				:key="note.id"
				class="note-row"
				:class="{ expanded: editingId !== note.id && isExpanded(note.id) }"
			>
				<template v-if="editingId === note.id">
					<form class="edit-note-form" @submit.prevent="handleSaveEdit">
						<span class="note-id">[{{ note.id }}]</span>
						<input
							v-model="editingText"
							type="text"
							class="note-input note-input-inline"
							:disabled="busy"
							@keydown.esc.prevent="cancelEdit"
						/>
						<UiButton
							type="submit"
							variant="ghost"
							size="xs"
							icon="check"
							class="btn-icon"
							:disabled="!canSaveEdit"
							tooltip="Save note"
							aria-label="Save note"
						/>
						<UiButton
							variant="ghost"
							size="xs"
							icon="close"
							class="btn-icon"
							:disabled="busy"
							tooltip="Cancel"
							aria-label="Cancel edit"
							@click="cancelEdit"
						/>
					</form>
				</template>
				<template v-else>
					<div class="note-content" :class="{ expanded: isExpanded(note.id) }">
						<span class="note-id">[{{ note.id }}]</span>
						<span :ref="(el) => setTextRef(note.id, el)" class="note-text">{{ note.text }}</span>
					</div>
					<UiButton
						v-if="isExpanded(note.id) || isTruncated(note.id)"
						variant="ghost"
						size="xs"
						:icon="isExpanded(note.id) ? 'chevron-down' : 'chevron-right'"
						class="btn-icon"
						:aria-expanded="isExpanded(note.id)"
						:tooltip="isExpanded(note.id) ? 'Collapse note' : 'Expand note'"
						:aria-label="isExpanded(note.id) ? 'Collapse note' : 'Expand note'"
						@click="toggleExpand(note.id)"
					/>
					<UiButton
						v-if="!readonly"
						variant="ghost"
						size="xs"
						icon="edit"
						class="btn-icon"
						:disabled="busy"
						:tooltip="`Edit note ${note.id}`"
						:aria-label="`Edit note ${note.id}`"
						@click="startEdit(note)"
					/>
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
			<UiButton type="submit" variant="secondary" size="sm" icon="plus" :disabled="!canSubmitNew">
				Add
			</UiButton>
		</form>
	</div>
</template>

<style scoped>
.task-notes {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.notes-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.section-label {
	margin: 0;
	font-size: 0.75rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.05em;
	color: var(--text);
	opacity: 0.78;
}

.notes-count {
	font-size: 0.8rem;
	color: var(--text);
	opacity: 0.75;
}

.empty-state {
	margin: 0;
	font-size: 0.85rem;
	opacity: 0.75;
}

.note-items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
}

.note-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	min-height: 2.15rem;
	padding: 0.25rem 0;
	border-bottom: 1px solid var(--border);
}

.note-row:last-child {
	border-bottom: none;
}

.note-row.expanded {
	align-items: flex-start;
	padding-top: 0.45rem;
	padding-bottom: 0.45rem;
}

.note-content {
	display: flex;
	align-items: baseline;
	gap: var(--space-sm);
	flex: 1;
	min-width: 0;
}

.note-id {
	font-family: var(--mono);
	font-size: 0.8rem;
	color: var(--accent);
	flex-shrink: 0;
}

.note-text {
	flex: 1;
	min-width: 0;
	font-size: 0.88rem;
	line-height: 1.35;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.note-content.expanded .note-text {
	white-space: normal;
	word-break: break-word;
}

.edit-note-form {
	display: flex;
	align-items: center;
	gap: 0.35rem;
	flex: 1;
	min-width: 0;
}

.add-note-form {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.note-input {
	flex: 1;
	min-width: 0;
	height: 2rem;
	padding: 0 var(--space-sm);
	border: 1px solid var(--input-border);
	border-radius: var(--radius-md);
	background: var(--input-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.85rem;
	box-sizing: border-box;
	transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.note-input-inline {
	height: 1.65rem;
	padding: 0 var(--space-xs);
	border-radius: var(--radius-sm);
}

.note-input:focus {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.btn-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0.2rem 0.35rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
	opacity: 0.6;
	flex-shrink: 0;
}

.btn-icon:hover:not(:disabled) {
	opacity: 1;
	color: var(--text-h);
	background: var(--accent-bg);
}

.btn-icon:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}
</style>
