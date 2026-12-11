<script setup lang="ts">
import { computed } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		stages: readonly Stage[];
		currentStage: Stage;
		allowedTargets: readonly Stage[];
		stageColors?: Readonly<Record<string, string>>;
		busy?: boolean;
	}>(),
	{
		stageColors: () => ({}),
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

function getStageDotStyle(stage: Stage): Record<string, string> | undefined {
	const color = props.stageColors?.[stage];
	return color ? { backgroundColor: color } : undefined;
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
			<UiButton
				v-for="stage in stages"
				:key="stage"
				size="sm"
				:active="isCurrent(stage)"
				class="stage-btn"
				:class="{
					current: isCurrent(stage),
					allowed: isAllowed(stage),
					disabled: !isCurrent(stage) && !isAllowed(stage),
				}"
				:disabled="busy || isCurrent(stage) || !isAllowed(stage)"
				:aria-current="isCurrent(stage) ? 'step' : undefined"
				:tooltip="getStageTitle(stage)"
				@click="handleClick(stage)"
			>
				<span
					v-if="stageColors?.[stage] || isCurrent(stage)"
					class="stage-dot"
					:class="{ 'is-current-dot': isCurrent(stage) }"
					:style="getStageDotStyle(stage)"
					aria-hidden="true"
				/>
				<span>{{ stage }}</span>
			</UiButton>
		</div>

		<p v-if="busy" class="transition-note">Moving task...</p>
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
	gap: 0.3rem;
}

.stage-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.25rem 0.55rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.8rem;
	line-height: 1.25;
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.stage-dot {
	width: 0.5rem;
	height: 0.5rem;
	border-radius: var(--radius-pill);
	flex-shrink: 0;
}

.stage-dot.is-current-dot {
	background-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 25%, transparent);
}

.stage-btn.allowed {
	cursor: pointer;
}

.stage-btn.allowed:hover:not(:disabled) {
	border-color: var(--accent-border);
}

.stage-btn.current,
.stage-btn.current:disabled {
	opacity: 1;
	border-color: var(--accent);
	background: color-mix(in srgb, var(--accent) 16%, var(--code-bg));
	color: var(--text-h);
	font-weight: 600;
	box-shadow:
		0 0 0 2px color-mix(in srgb, var(--accent) 28%, transparent),
		0 0 12px color-mix(in srgb, var(--accent) 20%, transparent);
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
	font-size: 0.8rem;
	opacity: 0.8;
}
</style>
