<script setup lang="ts">
import { computed } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import AppIcon from '@/components/common/AppIcon.vue';

const props = withDefaults(
	defineProps<{
		stages: readonly Stage[];
		currentStage: Stage;
		allowedTargets: readonly Stage[];
		busy?: boolean;
	}>(),
	{
		busy: false,
	},
);

const emit = defineEmits<{
	transition: [targetStage: Stage];
}>();

const allowedSet = computed(() => new Set(props.allowedTargets));

function isCurrent(stage: Stage): boolean {
	return stage === props.currentStage;
}

function isAllowed(stage: Stage): boolean {
	return allowedSet.value.has(stage);
}

function getStageTitle(stage: Stage): string {
	if (isCurrent(stage)) {
		return `Current stage: ${stage}`;
	}
	if (isAllowed(stage)) {
		return `Move to ${stage}`;
	}
	return `Cannot move from ${props.currentStage} to ${stage}`;
}

function handleClick(stage: Stage): void {
	if (props.busy || isCurrent(stage) || !isAllowed(stage)) {
		return;
	}
	emit('transition', stage);
}
</script>

<template>
	<div class="stage-transition-bar">
		<div class="stage-track" role="group" aria-label="Task stage transitions">
			<button
				v-for="stage in stages"
				:key="stage"
				type="button"
				class="stage-btn"
				:class="{
					current: isCurrent(stage),
					allowed: isAllowed(stage),
					disabled: !isCurrent(stage) && !isAllowed(stage),
				}"
				:disabled="busy || isCurrent(stage) || !isAllowed(stage)"
				:aria-current="isCurrent(stage) ? 'step' : undefined"
				:title="getStageTitle(stage)"
				@click="handleClick(stage)"
			>
				<AppIcon v-if="isCurrent(stage)" name="check" />
				<span>{{ stage }}</span>
			</button>
		</div>

		<p v-if="busy" class="transition-note">Moving task...</p>
		<!-- <p v-else-if="isTerminal" class="transition-note">
			Terminal stage — no transitions available from <code>{{ currentStage }}</code>.
		</p> -->
	</div>
</template>

<style scoped>
.stage-transition-bar {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.stage-track {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-xs);
}

.stage-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	min-height: 1.75rem;
	padding: 0.15rem var(--space-sm);
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
	font: inherit;
	font-size: 0.82rem;
	font-weight: 500;
	line-height: 1.2;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.stage-btn.allowed {
	color: var(--text-h);
	cursor: pointer;
}

.stage-btn.allowed:hover:not(:disabled) {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.stage-btn.current {
	border-color: var(--accent);
	background: var(--accent-bg);
	color: var(--text-h);
	cursor: default;
}

.stage-btn.disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

.stage-btn:disabled {
	cursor: not-allowed;
}

.transition-note {
	margin: 0;
	font-size: 0.85rem;
	opacity: 0.8;
}
</style>
