import { type Stage } from './utils.js';
import { AgentOrchestrator } from '../llm/orchestrator.js';
import type { AgentRuntime } from '../llm/runner.js';
import type { App } from '../domain/AppService.js';

export const COMMAND_TARGETS = {
	start: 'active',
	pause: 'paused',
	complete: 'completed',
	archive: 'archived',
} as const satisfies Record<string, Stage>;

export type Command = keyof typeof COMMAND_TARGETS;

export interface TransitionResult {
	id: string;
	category: string;
	from: Stage;
	to: Stage;
}

export interface TransitionOptions {
	category?: string;
	agents?: AgentRuntime;
}

export async function transitionInstance(
	app: App,
	wid: string,
	query: string,
	target: Stage,
	options: TransitionOptions = {},
): Promise<TransitionResult> {
	const instance = await app.instances().findInstanceRef(wid, options.category, query);
	const from = instance.stage;
	const moved = await app.instances().moveInstance(wid, instance, target);

	if (options.agents) {
		const orchestrator = new AgentOrchestrator(app, wid);
		await orchestrator.runStageAgent(moved, options.agents, `Moved ${instance.id} to ${target}`);
	}

	return { id: moved.id, category: moved.category, from, to: moved.stage };
}
