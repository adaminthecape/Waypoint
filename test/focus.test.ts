import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/core/domain/AppService.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import {
	FOCUS_SILENT_TOKEN,
	FocusAgent,
	formatElapsedDuration,
} from '../src/core/llm/focus.js';
import type { LlmClient } from '../src/core/llm/openai.js';
import type { AgentRuntime } from '../src/core/llm/runner.js';
import { TOOL_REGISTRY, type ToolContext } from '../src/core/llm/tools/index.js';
import { createTempWorkspace, getApp, removeWorkspace, workspaceRoot } from './helpers.js';

const NOW = new Date(2026, 0, 2, 9, 30, 15);
const ID = '2026-01-02_093015';

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	await app.categories().createCategory('main', 'garden', 'Garden');
	await app.categories().createCategory('main', 'errands', 'Errands');
	await app.categories().createInstance('main', 'garden', NOW);
});

afterEach(async () => {
	await removeWorkspace(ws);
});

function taskCtx(id = ID, category = 'garden', stage: 'pending' | 'active' = 'pending'): ToolContext {
	return { app, wid: 'main', category, id, stage };
}

function standaloneCtx(): ToolContext {
	return { app, wid: 'main' };
}

function makeRuntime(llm: LlmClient): AgentRuntime {
	return {
		provider: 'mock',
		baseUrl: 'https://mock.local/v1',
		apiKey: 'test-key',
		model: 'mock-model',
		maxIterations: 4,
		timeoutMs: 5000,
		tools: TOOL_REGISTRY,
		llm,
	};
}

describe('Focus Mode workspace tools', () => {
	it('lists existing categories in standalone mode', async () => {
		const res = (await TOOL_REGISTRY.list_categories.invoke({}, standaloneCtx())) as {
			categories: { id: string; title: string }[];
		};
		expect(res.categories.map((c) => c.id).sort()).toEqual(['errands', 'garden']);
	});

	it('creates a side-task in an existing category from standalone mode', async () => {
		const created = (await TOOL_REGISTRY.create_task.invoke(
			{ category: 'errands', title: 'Buy potting soil', notes: '2 bags' },
			standaloneCtx(),
		)) as { id: string; category: string; stage: string; title: string };

		expect(created.category).toBe('errands');
		expect(created.stage).toBe('pending');

		const doc = await app.instances().getInstanceDocument('main', 'errands', 'pending', created.id);
		expect(doc.getText()).toContain('Buy potting soil');
		expect(doc.getText()).toContain('2 bags');
	});

	it('appends notes, updates checklist, adds reminder, and moves task stage on attached task', async () => {
		await TOOL_REGISTRY.append_notes.invoke({ text: 'Cleared weeds from bed 1' }, taskCtx());
		await TOOL_REGISTRY.update_checklist.invoke(
			{ action: 'add', items: ['Water tomatoes'] },
			taskCtx(),
		);
		await TOOL_REGISTRY.update_checklist.invoke(
			{ action: 'check', items: ['Water tomatoes'] },
			taskCtx(),
		);
		await TOOL_REGISTRY.add_reminder.invoke(
			{ text: 'Check soil moisture', due_at: '2026-01-03T09:00:00+02:00' },
			taskCtx(),
		);
		const moved = await TOOL_REGISTRY.move_task_stage.invoke({ stage: 'active' }, taskCtx());
		expect(moved).toEqual({ id: ID, category: 'garden', from: 'pending', to: 'active' });

		const doc = await app.instances().getInstanceDocument('main', 'garden', 'active', ID);
		expect(doc.getText()).toContain('Cleared weeds from bed 1');
		expect(doc.getText()).toContain('- [x] Water tomatoes');

		const reminders = await app.reminders().listCategoryReminders('main', 'garden');
		expect(reminders).toHaveLength(1);
		expect(reminders[0].text).toBe('Check soil moisture');
	});
});

describe('FocusAgent', () => {
	it('formats deterministic elapsed durations accurately', () => {
		expect(formatElapsedDuration(45)).toBe('45 seconds');
		expect(formatElapsedDuration(1080)).toBe('18 minutes');
		expect(formatElapsedDuration(4320)).toBe('1 hour 12 minutes');
	});

	it('logs silently when unaddressed and model returns SILENT', async () => {
		const llm: LlmClient = {
			listModels: async () => [],
			chat: async () => ({ content: FOCUS_SILENT_TOKEN, toolCalls: [] }),
		};
		const agent = new FocusAgent(app, 'main', makeRuntime(llm));
		const result = await agent.runTurn({
			utterance: 'Just finished rinsing the lemons.',
			addressed: false,
			elapsedSeconds: 300,
			attachedTask: { category: 'garden', id: ID, stage: 'pending' },
		});

		expect(result.spoken).toBe(false);
		expect(result.reply).toBe('');
	});

	it('speaks briefly when addressed directly', async () => {
		const llm: LlmClient = {
			listModels: async () => [],
			chat: async () => ({
				content: 'Nice progress on the garden bed. Want to tackle watering next?',
				toolCalls: [],
			}),
		};
		const agent = new FocusAgent(app, 'main', makeRuntime(llm));
		const result = await agent.runTurn({
			utterance: 'What should I do next?',
			addressed: true,
			elapsedSeconds: 600,
			attachedTask: { category: 'garden', id: ID, stage: 'pending' },
		});

		expect(result.spoken).toBe(true);
		expect(result.reply).toContain('Nice progress');
	});

	it('summarizes using deterministic duration and saves both attached and standalone sessions', async () => {
		const llm: LlmClient = {
			listModels: async () => [],
			chat: async () => ({
				content: 'You focused for 18 minutes and prepped the garden bed.',
				toolCalls: [],
			}),
		};
		const agent = new FocusAgent(app, 'main', makeRuntime(llm));
		const summary = await agent.summarizeSession({
			startedAt: '2026-01-02T10:00:00.000Z',
			endedAt: '2026-01-02T10:18:00.000Z',
			elapsedSeconds: 1080,
			utterances: [{ timestamp: '2026-01-02T10:05:00.000Z', text: 'Prepped the garden bed' }],
			attachedTask: { category: 'garden', id: ID, stage: 'pending' },
		});

		expect(summary.elapsedFormatted).toBe('18 minutes');
		expect(summary.summary).toContain('18 minutes');

		const attachedSaved = await agent.saveSummary({
			summary: summary.summary,
			startedAt: '2026-01-02T10:00:00.000Z',
			endedAt: '2026-01-02T10:18:00.000Z',
			elapsedSeconds: 1080,
			attachedTask: { category: 'garden', id: ID, stage: 'pending' },
		});
		expect(attachedSaved).toEqual({ category: 'garden', id: ID, stage: 'pending' });
		const attachedDoc = await app.instances().getInstanceDocument('main', 'garden', 'pending', ID);
		expect(attachedDoc.getText()).toContain('Focus Session (18 minutes)');

		const standaloneSaved = await agent.saveSummary({
			summary: summary.summary,
			startedAt: '2026-01-02T10:00:00.000Z',
			endedAt: '2026-01-02T10:18:00.000Z',
			elapsedSeconds: 1080,
			targetCategory: 'errands',
		});
		expect(standaloneSaved.category).toBe('errands');
		expect(standaloneSaved.stage).toBe('completed');
	});

	it('records entered and exited focus mode timeline entries on an attached task', async () => {
		await app.instances().addTimelineEntryToInstance('main', 'garden', 'pending', ID, 'entered focus mode');
		await app
			.instances()
			.addTimelineEntryToInstance('main', 'garden', 'pending', ID, 'exited focus mode (18 minutes)');

		const doc = await app.instances().getInstanceDocument('main', 'garden', 'pending', ID);
		const text = doc.getText();
		expect(text).toContain('entered focus mode');
		expect(text).toContain('exited focus mode (18 minutes)');
	});
});
