<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import type { InstanceListing } from '@core/pipeline/instances/types.js';
import type { Stage } from '@core/pipeline/utils.js';
import KanbanCard from '@/components/category/KanbanCard.vue';
import UiButton from '@/components/ui/UiButton.vue';

const PRESET_COLORS = [
	'#64748b',
	'#3b82f6',
	'#06b6d4',
	'#10b981',
	'#f59e0b',
	'#f97316',
	'#ef4444',
	'#a855f7',
] as const;

const props = withDefaults(
	defineProps<{
		stage: Stage;
		instances: readonly InstanceListing[];
		focusedTaskId: string | null;
		color?: string;
		busy?: boolean;
	}>(),
	{
		color: undefined,
		busy: false,
	},
);

const emit = defineEmits<{
	focusTask: [taskId: string];
	openTask: [taskId: string];
	updateColor: [stage: Stage, color: string | null];
}>();

const pickerOpen = ref(false);
const pickerRef = ref<HTMLElement | null>(null);

function togglePicker(): void {
	if (props.busy) {
		return;
	}
	pickerOpen.value = !pickerOpen.value;
}

function selectColor(nextColor: string | null): void {
	pickerOpen.value = false;
	emit('updateColor', props.stage, nextColor);
}

function handleNativeColorInput(event: Event): void {
	const value = (event.target as HTMLInputElement).value;
	if (/^#[0-9a-fA-F]{6}$/.test(value)) {
		emit('updateColor', props.stage, value);
	}
}

function handleDocumentClick(event: MouseEvent): void {
	if (!pickerOpen.value || !pickerRef.value) {
		return;
	}
	if (!pickerRef.value.contains(event.target as Node)) {
		pickerOpen.value = false;
	}
}

onMounted(() => {
	document.addEventListener('click', handleDocumentClick);
});

onUnmounted(() => {
	document.removeEventListener('click', handleDocumentClick);
});
</script>

<template>
	<section
		class="kanban-column"
		:class="{ 'has-custom-color': Boolean(color) }"
		:style="color ? { '--column-color': color } : undefined"
		:aria-label="`${stage} stage column`"
	>
		<header class="column-header">
			<div class="column-title-group">
				<span class="column-dot" aria-hidden="true" />
				<h2 class="column-title">{{ stage }}</h2>
				<span class="column-count">{{ instances.length }}</span>
			</div>

			<div ref="pickerRef" class="color-picker-anchor">
				<UiButton
					variant="ghost"
					size="xs"
					icon="palette"
					class="color-trigger"
					:disabled="busy"
					:tooltip="`Customize ${stage} column color`"
					:aria-label="`Customize ${stage} column color`"
					:aria-expanded="pickerOpen"
					@click.stop="togglePicker"
				/>

				<div v-if="pickerOpen" class="color-popover" role="dialog" :aria-label="`${stage} color picker`" @click.stop>
					<div class="swatch-grid">
						<UiButton
							v-for="swatch in PRESET_COLORS"
							:key="swatch"
							variant="ghost"
							size="xs"
							:active="color?.toLowerCase() === swatch"
							class="swatch-btn"
							:style="{ backgroundColor: swatch }"
							:tooltip="swatch"
							:aria-label="`Set color ${swatch}`"
							@click="selectColor(swatch)"
						/>
					</div>

					<div class="popover-footer">
						<label class="custom-color-label">
							<span>Custom</span>
							<input
								type="color"
								class="native-color-input"
								:value="color ?? '#64748b'"
								@change="handleNativeColorInput"
							/>
						</label>

						<UiButton
							v-if="color"
							variant="ghost"
							size="xs"
							label="Reset"
							class="reset-color-btn"
							@click="selectColor(null)"
						/>
					</div>
				</div>
			</div>
		</header>

		<div class="column-body">
			<p v-if="instances.length === 0" class="column-empty">No tasks</p>
			<KanbanCard
				v-for="item in instances"
				:key="item.id"
				:instance="item"
				:focused="focusedTaskId === item.id"
				:accent-color="color"
				@focus="emit('focusTask', $event)"
				@open="emit('openTask', $event)"
			/>
		</div>
	</section>
</template>

<style scoped>
.kanban-column {
	flex: 1 0 260px;
	max-width: 340px;
	min-height: 0;
	max-height: 100%;
	display: flex;
	flex-direction: column;
	border: 1px solid var(--border);
	border-top: 3px solid var(--column-color, var(--border));
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.kanban-column.has-custom-color {
	background: color-mix(in srgb, var(--column-color) 7%, var(--code-bg));
}

.column-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0.65rem 0.75rem;
	border-bottom: 1px solid var(--border);
}

.kanban-column.has-custom-color .column-header {
	background: color-mix(in srgb, var(--column-color) 12%, transparent);
}

.column-title-group {
	display: flex;
	align-items: center;
	gap: 0.45rem;
	min-width: 0;
}

.column-dot {
	width: 0.6rem;
	height: 0.6rem;
	border-radius: var(--radius-pill);
	background: var(--column-color, var(--text));
	flex-shrink: 0;
}

.column-title {
	margin: 0;
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--text-h);
	text-transform: capitalize;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.column-count {
	font-size: 0.75rem;
	padding: 0.05rem 0.45rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
}

.color-picker-anchor {
	position: relative;
	flex-shrink: 0;
}

.color-trigger {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0.25rem 0.35rem;
	border: 1px solid transparent;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
}

.color-trigger:hover:not(:disabled) {
	border-color: var(--border);
	background: var(--bg);
	color: var(--text-h);
}

.color-trigger:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.color-popover {
	position: absolute;
	top: calc(100% + 0.35rem);
	right: 0;
	z-index: 30;
	width: 184px;
	padding: 0.6rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	box-shadow: var(--shadow);
	display: flex;
	flex-direction: column;
	gap: 0.55rem;
}

.swatch-grid {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: 0.4rem;
}

.swatch-btn {
	width: 100%;
	height: 24px;
	padding: 0;
	border-radius: var(--radius-sm);
	border: 2px solid transparent;
	cursor: pointer;
}

.swatch-btn.active {
	border-color: var(--text-h);
}

.popover-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.4rem;
	padding-top: 0.4rem;
	border-top: 1px solid var(--border);
}

.custom-color-label {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.78rem;
	color: var(--text);
	cursor: pointer;
}

.native-color-input {
	width: 24px;
	height: 22px;
	padding: 0;
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	background: transparent;
	cursor: pointer;
}

.reset-color-btn {
	padding: 0.2rem 0.45rem;
	border-radius: var(--radius-sm);
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text-h);
	font: inherit;
	font-size: 0.75rem;
	cursor: pointer;
}

.reset-color-btn:hover {
	border-color: var(--accent-border);
}

.column-body {
	flex: 1;
	min-height: 0;
	padding: 0.6rem;
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
	overflow-y: auto;
}

.column-empty {
	margin: 1rem 0;
	text-align: center;
	font-size: 0.82rem;
	color: var(--text);
	opacity: 0.7;
}
</style>
