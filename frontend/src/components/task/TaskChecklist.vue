<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { ChecklistEntry } from '@core/pipeline/instances/document-helpers.js';
import UiButton from '@/components/ui/UiButton.vue';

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
const expandedIndices = ref<Set<number>>(new Set());
const truncatedIndices = ref<Set<number>>(new Set());
const listRef = ref<HTMLUListElement | null>(null);
const textRefs = new Map<number, HTMLElement>();
let resizeObserver: ResizeObserver | null = null;

function setTextRef(index: number, el: unknown): void {
	if (el instanceof HTMLElement) {
		textRefs.set(index, el);
	} else {
		textRefs.delete(index);
	}
}

function measureTruncation(): void {
	const next = new Set<number>();
	for (const [index, el] of textRefs.entries()) {
		if (!expandedIndices.value.has(index) && el.scrollWidth > el.clientWidth) {
			next.add(index);
		}
	}
	truncatedIndices.value = next;
}

watch(
	() => props.items.length,
	async () => {
		expandedIndices.value = new Set();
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

const doneCount = computed(() => props.items.filter((item) => item.done).length);
const hasDoneItems = computed(() => doneCount.value > 0);
const canSubmitNew = computed(() => newItemText.value.trim().length > 0 && !props.busy && !props.readonly);

function isExpanded(index: number): boolean {
	return expandedIndices.value.has(index);
}

function isTruncated(index: number): boolean {
	return truncatedIndices.value.has(index);
}

function toggleExpand(index: number): void {
	const next = new Set(expandedIndices.value);
	if (next.has(index)) {
		next.delete(index);
	} else {
		next.add(index);
	}
	expandedIndices.value = next;
	void nextTick(measureTruncation);
}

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
		<div class="checklist-toolbar">
			<div class="toolbar-title-group">
				<h2 class="section-label">Checklist</h2>
				<span v-if="items.length > 0" class="progress-text">{{ doneCount }} / {{ items.length }} done</span>
			</div>
			<UiButton
				v-if="!readonly && hasDoneItems"
				variant="ghost"
				size="xs"
				color="accent"
				label="Reset all"
				:disabled="busy"
				class="btn-text"
				@click="handleReset"
			/>
		</div>

		<p v-if="items.length === 0" class="empty-state">No checklist items yet.</p>

		<ul v-else ref="listRef" class="checklist-items">
			<li
				v-for="(item, index) in items"
				:key="`${index}-${item.text}`"
				class="checklist-row"
				:class="{ expanded: isExpanded(index) }"
			>
				<label class="checklist-label" :class="{ done: item.done, expanded: isExpanded(index) }">
					<input
						type="checkbox"
						class="checklist-checkbox"
						:checked="item.done"
						:disabled="busy || readonly"
						@change="handleToggle(item, $event)"
					/>
					<span :ref="(el) => setTextRef(index, el)" class="item-text">{{ item.text }}</span>
				</label>
				<UiButton
					v-if="isExpanded(index) || isTruncated(index)"
					variant="ghost"
					size="xs"
					:icon="isExpanded(index) ? 'chevron-down' : 'chevron-right'"
					class="btn-expand"
					:aria-expanded="isExpanded(index)"
					:tooltip="isExpanded(index) ? 'Collapse item' : 'Expand item'"
					:aria-label="isExpanded(index) ? 'Collapse item' : 'Expand item'"
					@click="toggleExpand(index)"
				/>
				<UiButton
					v-if="!readonly"
					variant="ghost"
					size="xs"
					icon="trash"
					class="btn-remove"
					:disabled="busy"
					:tooltip="`Remove '${item.text}'`"
					:aria-label="`Remove ${item.text}`"
					@click="handleRemove(item.text)"
				/>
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
			<UiButton type="submit" variant="secondary" size="sm" icon="plus" :disabled="!canSubmitNew">
				Add
			</UiButton>
		</form>
	</div>
</template>

<style scoped>
.task-checklist {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.checklist-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.toolbar-title-group {
	display: flex;
	align-items: baseline;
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

.progress-text {
	font-size: 0.8rem;
	color: var(--text);
	opacity: 0.75;
}

.empty-state {
	margin: 0;
	font-size: 0.85rem;
	opacity: 0.75;
}

.checklist-items {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
}

.checklist-row {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	min-height: 2.15rem;
	padding: 0.25rem 0;
	border-bottom: 1px solid var(--border);
}

.checklist-row:last-child {
	border-bottom: none;
}

.checklist-row.expanded {
	align-items: flex-start;
	padding-top: 0.45rem;
	padding-bottom: 0.45rem;
}

.checklist-label {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	flex: 1;
	min-width: 0;
	cursor: pointer;
}

.checklist-label.expanded {
	align-items: flex-start;
}

.checklist-checkbox {
	accent-color: var(--accent);
	cursor: pointer;
	flex-shrink: 0;
	margin: 0;
}

.checklist-row.expanded .checklist-checkbox {
	margin-top: 0.2rem;
}

.item-text {
	flex: 1;
	min-width: 0;
	font-size: 0.88rem;
	line-height: 1.35;
	color: var(--text-h);
	text-align: left;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.checklist-label.expanded .item-text {
	white-space: normal;
	word-break: break-word;
}

.checklist-label.done .item-text {
	text-decoration: line-through;
	opacity: 0.65;
}

.btn-expand,
.btn-remove {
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

.btn-expand:hover,
.btn-remove:hover:not(:disabled) {
	opacity: 1;
	color: var(--text-h);
	background: var(--accent-bg);
}

.btn-text {
	padding: 0.1rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--accent);
	font: inherit;
	font-size: 0.8rem;
	cursor: pointer;
}

.btn-text:hover:not(:disabled) {
	background: var(--accent-bg);
}

.add-item-form {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.add-item-input {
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

.add-item-input:focus {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.btn-remove:disabled,
.btn-text:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}
</style>
