<script setup lang="ts">
import { ref } from 'vue';
import { DEFAULT_STAGES, isValidStageName } from '@core/pipeline/utils.js';
import AppIcon from '@/components/common/AppIcon.vue';

const props = defineProps<{
	stages: readonly string[];
	disabled?: boolean;
}>();

const emit = defineEmits<{
	'update:stages': [stages: string[]];
}>();

const newStageName = ref('');
const validationError = ref<string | null>(null);

function handleAddStage(): void {
	const candidate = newStageName.value.trim().toLowerCase();
	if (!candidate) {
		validationError.value = 'Enter a stage name.';
		return;
	}
	if (!isValidStageName(candidate)) {
		validationError.value =
			'Use lowercase letters, digits, "-" or "_", starting with a letter or digit (cannot be "chat").';
		return;
	}
	if (props.stages.includes(candidate)) {
		validationError.value = `Stage "${candidate}" already exists.`;
		return;
	}

	validationError.value = null;
	emit('update:stages', [...props.stages, candidate]);
	newStageName.value = '';
}

function handleRemoveStage(index: number): void {
	if (props.stages.length <= 1) {
		return;
	}
	const next = props.stages.filter((_, i) => i !== index);
	emit('update:stages', next);
}

function handleMoveStage(index: number, direction: -1 | 1): void {
	const target = index + direction;
	if (target < 0 || target >= props.stages.length) {
		return;
	}
	const next = [...props.stages];
	const [moved] = next.splice(index, 1);
	next.splice(target, 0, moved);
	emit('update:stages', next);
}

function handleResetDefaults(): void {
	validationError.value = null;
	emit('update:stages', [...DEFAULT_STAGES]);
}
</script>

<template>
	<div class="stage-editor">
		<div class="stage-editor-header">
			<p class="stage-help">
				Stages define the ordered pipeline columns for tasks in this category. The first stage is
				used for new tasks.
			</p>
			<button
				type="button"
				class="btn-reset"
				:disabled="disabled"
				@click="handleResetDefaults"
			>
				<AppIcon name="reset" />
				<span>Reset Defaults</span>
			</button>
		</div>

		<ul class="stage-list">
			<li v-for="(stage, index) in stages" :key="stage" class="stage-item">
				<div class="stage-info">
					<span class="stage-index">{{ index + 1 }}</span>
					<code class="stage-name">{{ stage }}</code>
					<span v-if="index === 0" class="initial-badge">Initial</span>
				</div>

				<div class="stage-actions">
					<button
						type="button"
						class="icon-btn"
						title="Move up"
						aria-label="Move stage up"
						:disabled="disabled || index === 0"
						@click="handleMoveStage(index, -1)"
					>
						<AppIcon name="arrow-up" />
					</button>
					<button
						type="button"
						class="icon-btn"
						title="Move down"
						aria-label="Move stage down"
						:disabled="disabled || index === stages.length - 1"
						@click="handleMoveStage(index, 1)"
					>
						<AppIcon name="arrow-down" />
					</button>
					<button
						type="button"
						class="icon-btn danger"
						title="Remove stage"
						aria-label="Remove stage"
						:disabled="disabled || stages.length <= 1"
						@click="handleRemoveStage(index)"
					>
						<AppIcon name="trash" />
					</button>
				</div>
			</li>
		</ul>

		<div class="add-stage-row">
			<input
				v-model="newStageName"
				type="text"
				placeholder="Add stage (e.g. review)"
				:disabled="disabled"
				@keydown.enter.prevent="handleAddStage"
			/>
			<button
				type="button"
				class="btn-add"
				:disabled="disabled"
				@click="handleAddStage"
			>
				<AppIcon name="plus" />
				<span>Add Stage</span>
			</button>
		</div>

		<p v-if="validationError" class="validation-error" role="alert">
			{{ validationError }}
		</p>
	</div>
</template>

<style scoped>
.stage-editor {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.stage-editor-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.stage-help {
	margin: 0;
	font-size: 0.85rem;
	flex: 1;
	min-width: 220px;
}

.stage-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
}

.stage-item {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.75rem;
	padding: 0.5rem 0.7rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.stage-info {
	display: flex;
	align-items: center;
	gap: 0.55rem;
	min-width: 0;
}

.stage-index {
	font-size: 0.78rem;
	opacity: 0.75;
	width: 1.2rem;
	text-align: center;
}

.stage-name {
	font-size: 0.85rem;
}

.initial-badge {
	font-size: 0.72rem;
	font-weight: 600;
	padding: 0.1rem 0.45rem;
	border-radius: var(--radius-pill);
	background: var(--accent-bg);
	border: 1px solid var(--accent-border);
	color: var(--text-h);
}

.stage-actions {
	display: flex;
	gap: 0.3rem;
}

.add-stage-row {
	display: flex;
	gap: 0.5rem;
	flex-wrap: wrap;
}

.add-stage-row input {
	flex: 1;
	min-width: 180px;
	padding: 0.42rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
}

.add-stage-row input:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.4rem 0.7rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.45;
	cursor: default;
}

.icon-btn {
	padding: 0.32rem 0.5rem;
	font-size: 0.78rem;
}

.icon-btn.danger:hover:not(:disabled) {
	border-color: #ef4444;
	color: #dc2626;
}

.btn-add {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.validation-error {
	margin: 0;
	font-size: 0.84rem;
	color: #dc2626;
}
</style>
