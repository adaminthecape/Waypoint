import type { App } from '../domain/AppService.js';
import type { Stage } from '../pipeline/utils.js';
import { resolveCategoryStages } from '../pipeline/utils.js';
import { transitionInstance } from '../pipeline/transitions.js';
import { PipelineError } from '../utils/errors.js';
import type { ChatTurn } from './chat.js';
import type { ChatMessage } from './openai.js';
import {
	AgentConversationUtils,
	StageRunner,
	type AgentRuntime,
	type ReasoningSummary,
	type ToolEvent,
} from './runner.js';
import { FOCUS_TOOL_NAMES, type ToolContext } from './tools/index.js';

export const FOCUS_SILENT_TOKEN = 'SILENT';

export interface FocusAttachedTask {
	category: string;
	id: string;
	stage: Stage;
}

export interface FocusTurnInput {
	utterance: string;
	addressed: boolean;
	elapsedSeconds: number;
	attachedTask?: FocusAttachedTask;
	history?: ChatTurn[];
	/** When true, runs Focus Mode turns without tools (conversational / silent logging only). */
	disableTools?: boolean;
}

export interface FocusTurnResult {
	reply: string;
	spoken: boolean;
	toolEvents: ToolEvent[];
	reasoning: ReasoningSummary | null;
}

export interface FocusUtteranceRecord {
	timestamp: string;
	text: string;
	reply?: string;
	toolEvents?: ToolEvent[];
}

export interface FocusSummaryInput {
	startedAt: string;
	endedAt: string;
	elapsedSeconds: number;
	utterances: FocusUtteranceRecord[];
	attachedTask?: FocusAttachedTask;
}

export interface FocusSummaryResult {
	summary: string;
	elapsedFormatted: string;
	bulletPoints: string[];
}

export interface SaveFocusSummaryInput {
	summary: string;
	startedAt: string;
	endedAt: string;
	elapsedSeconds: number;
	attachedTask?: FocusAttachedTask;
	targetCategory?: string;
	title?: string;
}

export function formatElapsedDuration(totalSeconds: number): string {
	const clamped = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(clamped / 3600);
	const minutes = Math.floor((clamped % 3600) / 60);
	const seconds = clamped % 60;

	if (hours > 0) {
		return minutes > 0
			? `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`
			: `${hours} hour${hours === 1 ? '' : 's'}`;
	}
	if (minutes > 0) {
		return `${minutes} minute${minutes === 1 ? '' : 's'}`;
	}
	return `${seconds} second${seconds === 1 ? '' : 's'}`;
}

function buildFocusSystemPrompt(addressed: boolean, disableTools = false): string {
	const base = [
		'You are Waypoint, a calm, encouraging focus companion — not a manager.',
		'The user is in a hands-free Focus Mode work session.',
		...(disableTools
			? []
			: [
					'You have workspace tools: list_categories, create_task, append_notes, update_checklist, move_task_stage, and add_reminder.',
					'Always call list_categories before create_task so side-tasks are routed to an existing category.',
					'Never invent or create a new category without asking the user for explicit confirmation first.',
				]),
		'Never use markdown formatting, bullet lists, or asterisks in spoken replies.',
	];

	if (addressed) {
		base.push(
			'The user addressed you directly. Reply aloud in 1 to 2 ultra-brief, natural, encouraging sentences (under 35 words).',
			'Reflect concrete progress when relevant and keep momentum without being directive.',
		);
	} else if (disableTools) {
		base.push(
			'The user did NOT address you directly; they are thinking aloud or logging progress.',
			`Reply with the exact token "${FOCUS_SILENT_TOKEN}" and nothing else.`,
		);
	} else {
		base.push(
			'The user did NOT address you directly; they are thinking aloud or logging progress.',
			'Listen more than respond: only call a tool if they clearly mentioned a side-task, reminder, checklist update, progress note, or stage change.',
			`If no spoken confirmation is strictly required, reply with the exact token "${FOCUS_SILENT_TOKEN}" and nothing else.`,
			'Only speak aloud (1 brief sentence) if you must ask for confirmation (e.g. creating a new category).',
		);
	}

	return base.join(' ');
}

export class FocusAgent {
	private app: App;
	private wid: string;
	private runtime: AgentRuntime;

	constructor(app: App, wid: string, runtime: AgentRuntime) {
		this.app = app;
		this.wid = wid;
		this.runtime = runtime;
	}

	private async buildFocusContext(
		elapsedSeconds: number,
		attachedTask?: FocusAttachedTask,
	): Promise<string> {
		const elapsed = formatElapsedDuration(elapsedSeconds);
		if (attachedTask) {
			const runner = new StageRunner(this.app, this.wid);
			const instance = await this.app
				.instances()
				.findInstanceRef(this.wid, attachedTask.category, attachedTask.id);
			const taskContext = await runner.buildContextMessage(instance);
			return `Session elapsed time: ${elapsed}\n\nAttached task context:\n${taskContext}`;
		}

		const categories = await this.app.listCategories(this.wid);
		const catSummary =
			categories.length > 0
				? categories.map((c) => `- ${c.name ?? c.title} ("${c.title}")`).join('\n')
				: '(no categories yet)';
		return `Session mode: Standalone focus session\nSession elapsed time: ${elapsed}\nAvailable categories:\n${catSummary}`;
	}

	private buildToolContext(attachedTask?: FocusAttachedTask): ToolContext {
		return {
			app: this.app,
			wid: this.wid,
			...(attachedTask
				? {
						category: attachedTask.category,
						id: attachedTask.id,
						stage: attachedTask.stage,
					}
				: {}),
		};
	}

	async runTurn(input: FocusTurnInput): Promise<FocusTurnResult> {
		const chat = new AgentConversationUtils();
		chat.assertProviderConfigured(this.runtime);

		const disableTools = Boolean(input.disableTools);
		const contextMessage = await this.buildFocusContext(input.elapsedSeconds, input.attachedTask);
		const messages: ChatMessage[] = [
			{ role: 'system', content: buildFocusSystemPrompt(input.addressed, disableTools) },
			{ role: 'user', content: contextMessage },
			...(input.history ?? []).map((turn) => ({ role: turn.role, content: turn.text })),
			{ role: 'user', content: input.utterance },
		];

		const result = await chat.runConversation(
			messages,
			disableTools ? [] : [...FOCUS_TOOL_NAMES],
			this.runtime,
			this.buildToolContext(input.attachedTask),
		);

		const trimmed = result.reply.trim();
		const isSilent = !input.addressed && (trimmed === '' || trimmed === FOCUS_SILENT_TOKEN);
		return {
			reply: isSilent ? '' : trimmed,
			spoken: !isSilent,
			toolEvents: result.toolEvents,
			reasoning: result.reasoning,
		};
	}

	async summarizeSession(input: FocusSummaryInput): Promise<FocusSummaryResult> {
		const elapsedFormatted = formatElapsedDuration(input.elapsedSeconds);
		const utteranceLines =
			input.utterances.length > 0
				? input.utterances
						.map((u) => {
							const tools =
								u.toolEvents && u.toolEvents.length > 0
									? ` [tools: ${u.toolEvents.map((t) => `${t.name}:${t.ok ? 'ok' : 'err'}`).join(', ')}]`
									: '';
							return `- [${u.timestamp}] ${u.text}${tools}`;
						})
						.join('\n')
				: '(no spoken updates logged)';

		const fallbackBullets = input.utterances.map((u) => u.text);
		const fallbackSummary =
			input.utterances.length > 0
				? `You focused for ${elapsedFormatted}. Logged ${input.utterances.length} update${input.utterances.length === 1 ? '' : 's'}: ${input.utterances.map((u) => u.text).join('; ')}.`
				: `You focused for ${elapsedFormatted}.`;

		if (!this.runtime.baseUrl || !this.runtime.apiKey) {
			return {
				summary: fallbackSummary,
				elapsedFormatted,
				bulletPoints: fallbackBullets,
			};
		}

		const chat = new AgentConversationUtils();
		const context = await this.buildFocusContext(input.elapsedSeconds, input.attachedTask);
		const prompt = [
			`Summarize this completed Focus Mode session.`,
			`Deterministic elapsed duration: ${elapsedFormatted} (${input.elapsedSeconds} seconds).`,
			`Start time: ${input.startedAt}`,
			`End time: ${input.endedAt}`,
			`Session utterances:\n${utteranceLines}`,
			`Write a concrete, encouraging 2–3 sentence summary naming what was actually accomplished, the exact elapsed duration (${elapsedFormatted}), any side tasks or reminders captured, and a gentle next step if applicable. Keep it natural for spoken playback (plain text, no markdown).`,
		].join('\n\n');

		const result = await chat.runConversation(
			[
				{
					role: 'system',
					content:
						'You are Waypoint, a warm, concrete focus companion. Summarize only facts present in the session log and deterministic duration. Never invent accomplishments or durations.',
				},
				{ role: 'user', content: `${context}\n\n${prompt}` },
			],
			[],
			this.runtime,
			this.buildToolContext(input.attachedTask),
		);

		const summaryText = result.reply.trim() || fallbackSummary;
		return {
			summary: summaryText,
			elapsedFormatted,
			bulletPoints: fallbackBullets,
		};
	}

	async saveSummary(input: SaveFocusSummaryInput): Promise<{ category: string; id: string; stage: Stage }> {
		const elapsedFormatted = formatElapsedDuration(input.elapsedSeconds);
		if (input.attachedTask) {
			const ref = await this.app
				.instances()
				.findInstanceRef(this.wid, input.attachedTask.category, input.attachedTask.id);
			const noteText = `Focus Session (${elapsedFormatted}): ${input.summary}`;
			await this.app.instances().addNote(this.wid, ref.category, ref.stage, ref.id, noteText);
			return { category: ref.category, id: ref.id, stage: ref.stage };
		}

		const categories = await this.app.listCategories(this.wid);
		if (categories.length === 0) {
			throw new PipelineError('Create at least one category before saving a standalone focus session.', 'invalid');
		}
		const targetCat =
			(input.targetCategory
				? categories.find((c) => (c.name ?? c.title) === input.targetCategory)
				: categories[0]) ?? categories[0];
		const targetCategoryId = targetCat.name ?? targetCat.title;

		const title = input.title?.trim() || `Focus Session (${elapsedFormatted})`;
		const body = [
			`# ${title}`,
			'',
			`Duration: ${elapsedFormatted}`,
			`Started: ${input.startedAt}`,
			`Ended: ${input.endedAt}`,
			'',
			input.summary,
		].join('\n');

		const created = await this.app.categories().createNote(this.wid, targetCategoryId, body);
		const stages = resolveCategoryStages(targetCat);
		const completedStage = stages.includes('completed') ? 'completed' : stages[stages.length - 1];
		if (completedStage && completedStage !== created.stage) {
			let currentStage = created.stage;
			if (currentStage === 'pending' && stages.includes('active') && completedStage !== 'active') {
				const toActive = await transitionInstance(this.app, this.wid, created.id, 'active', {
					category: created.category,
				});
				currentStage = toActive.to;
			}
			if (currentStage !== completedStage) {
				const moved = await transitionInstance(this.app, this.wid, created.id, completedStage, {
					category: created.category,
				});
				return { category: moved.category, id: moved.id, stage: moved.to };
			}
		}
		return { category: created.category, id: created.id, stage: created.stage };
	}
}
