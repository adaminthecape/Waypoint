<script setup lang="ts">
import { computed } from 'vue';
import { resolveAllowedTransitions } from '@core/pipeline/utils.js';
import AppIcon from '@/components/common/AppIcon.vue';

const props = defineProps<{
	stages: readonly string[];
	transitions: Record<string, string[]> | undefined;
	disabled?: boolean;
}>();

const emit = defineEmits<{
	'update:transitions': [transitions: Record<string, string[]> | undefined];
}>();

const isCustom = computed(() => props.transitions !== undefined);

function allowedTargetsFor(fromStage: string): readonly string[] {
	return resolveAllowedTransitions(props.stages, fromStage, props.transitions);
}

function isTransitionEnabled(fromStage: string, toStage: string): boolean {
	return allowedTargetsFor(fromStage).includes(toStage);
}

function buildExplicitTransitions(): Record<string, string[]> {
	const next: Record<string, string[]> = {};
	for (const stage of props.stages) {
		next[stage] = [...resolveAllowedTransitions(props.stages, stage, props.transitions)];
	}
	return next;
}

function handleToggleTransition(fromStage: string, toStage: string): void {
	const next = buildExplicitTransitions();
	const currentTargets = next[fromStage] ?? [];
	if (currentTargets.includes(toStage)) {
		next[fromStage] = currentTargets.filter((t) => t !== toStage);
	} else {
		next[fromStage] = props.stages.filter(
			(s) => s !== fromStage && (s === toStage || currentTargets.includes(s)),
		);
	}
	emit('update:transitions', next);
}

function handleResetDefaults(): void {
	emit('update:transitions', undefined);
}
</script>

<template>
	<div class="transitions-editor">
		<div class="transitions-header">
			<p class="transitions-help">
				<template v-if="isCustom">
					Using custom stage transition rules.
				</template>
				<template v-else>
					Using default transition rules for the current stage list. Toggle any target below to
					customize.
				</template>
			</p>
			<button
				v-if="isCustom"
				type="button"
				class="btn-reset"
				:disabled="disabled"
				@click="handleResetDefaults"
			>
				<AppIcon name="reset" />
				<span>Use Defaults</span>
			</button>
		</div>

		<div class="transitions-list">
			<div v-for="fromStage in stages" :key="fromStage" class="transition-row">
				<div class="from-stage">
					<code>{{ fromStage }}</code>
					<span class="arrow">→</span>
				</div>

				<div class="target-options">
					<span v-if="stages.length <= 1" class="no-targets">
						Add another stage to configure transitions.
					</span>
					<label
						v-for="toStage in stages.filter((s) => s !== fromStage)"
						:key="toStage"
						class="target-checkbox"
					>
						<input
							type="checkbox"
							:checked="isTransitionEnabled(fromStage, toStage)"
							:disabled="disabled"
							@change="handleToggleTransition(fromStage, toStage)"
						/>
						<span>{{ toStage }}</span>
					</label>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.transitions-editor {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.transitions-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.transitions-help {
	margin: 0;
	font-size: 0.85rem;
	flex: 1;
	min-width: 220px;
}

.transitions-list {
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
}

.transition-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
	flex-wrap: wrap;
	padding: 0.6rem 0.75rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.from-stage {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	min-width: 120px;
}

.from-stage code {
	font-size: 0.85rem;
}

.arrow {
	opacity: 0.65;
	font-size: 0.9rem;
}

.target-options {
	display: flex;
	flex-wrap: wrap;
	gap: 0.75rem;
	flex: 1;
}

.target-checkbox {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.85rem;
	color: var(--text-h);
	cursor: pointer;
}

.no-targets {
	font-size: 0.82rem;
	opacity: 0.7;
}

.btn-reset {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.38rem 0.7rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

.btn-reset:hover:not(:disabled) {
	border-color: var(--accent-border);
}

.btn-reset:disabled {
	opacity: 0.45;
	cursor: default;
}
</style>
