import { PipelineError } from '../utils/errors.js';

// Stages

export const DEFAULT_STAGES = ['pending', 'active', 'paused', 'completed', 'archived'] as const;
export const REPEATABLE_STAGE = 'repeatable' as const;
export const STAGES = DEFAULT_STAGES;
export type DefaultStage = (typeof DEFAULT_STAGES)[number];
export type Stage = string;

export const STAGE_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function isValidStageName(name: string): boolean {
	return STAGE_NAME_PATTERN.test(name) && name !== 'chat';
}

export function isStage(value: string, stages: readonly Stage[] = DEFAULT_STAGES): boolean {
	return stages.includes(value);
}

/** The default stages each default stage can move to. Terminal stages have no entries. */
export const DEFAULT_TRANSITIONS: Readonly<Record<DefaultStage, readonly DefaultStage[]>> = {
	pending: ['active', 'paused', 'archived'],
	active: ['paused', 'completed', 'archived'],
	paused: ['active', 'archived'],
	completed: [],
	archived: [],
};

export const TRANSITIONS = DEFAULT_TRANSITIONS;

function isDefaultStageList(stages: readonly Stage[]): boolean {
	return (
		stages.length === DEFAULT_STAGES.length &&
		stages.every((stage, index) => stage === DEFAULT_STAGES[index])
	);
}

/** Resolves the ordered stages for a category, falling back to `DEFAULT_STAGES` when none are configured. */
export function resolveCategoryStages(metadata?: { stages?: readonly string[] } | null): readonly Stage[] {
	return metadata?.stages && metadata.stages.length > 0 ? metadata.stages : DEFAULT_STAGES;
}

/**
 * Resolves the ordered stages for a category including the permanent `repeatable` virtual stage
 * at the far right (without duplicating it if already present).
 */
export function resolveCategoryStagesWithRepeatable(metadata?: { stages?: readonly string[] } | null): readonly Stage[] {
	const base = resolveCategoryStages(metadata);
	return base.includes(REPEATABLE_STAGE) ? base : [...base, REPEATABLE_STAGE];
}

/**
 * Resolves the allowed target stages from `from` within a category.
 * Uses explicit `transitions` when configured; otherwise uses `DEFAULT_TRANSITIONS` for the default stage list,
 * or allows moving to any other configured stage for custom stage lists.
 */
export function resolveAllowedTransitions(
	stages: readonly Stage[],
	from: Stage,
	transitions?: Readonly<Record<string, readonly string[]>>,
): readonly Stage[] {
	const baseStages = stages.filter((stage) => stage !== REPEATABLE_STAGE);
	if (from === REPEATABLE_STAGE) {
		if (isDefaultStageList(baseStages)) {
			return ['active', 'paused', 'archived'];
		}
		return baseStages;
	}
	if (transitions) {
		return transitions[from] ?? [];
	}
	if (isDefaultStageList(baseStages)) {
		const defaults = DEFAULT_TRANSITIONS[from as DefaultStage] ?? [];
		if (stages.includes(REPEATABLE_STAGE) && from !== 'completed' && from !== 'archived') {
			return [...defaults, REPEATABLE_STAGE];
		}
		return defaults;
	}
	return stages.filter((stage) => stage !== from);
}

// Categories

export const CATEGORY_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export function isValidCategoryName(name: string): boolean {
	return CATEGORY_NAME_PATTERN.test(name);
}

export function assertCategoryName(name: string): void {
	if (!isValidCategoryName(name)) {
		throw new PipelineError(
			`Invalid category name "${name}". Use lowercase letters, digits, "-" or "_", starting with a letter or digit.`,
			'invalid',
		);
	}
}
