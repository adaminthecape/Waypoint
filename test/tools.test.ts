import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TOOL_REGISTRY, type ToolContext } from '../src/core/llm/tools/index.js';
import { type AgentRuntime } from '../src/core/llm/runner.js';
import { AiQueue } from '../src/core/llm/ai-queue.js';
import { transitionInstance } from '../src/core/pipeline/transitions.js';
import { startFakeOllama, type FakeOllama } from './fake-ollama.js';
import { createTempWorkspace, getApp, removeWorkspace, workspaceRoot, writeAgentFile } from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';

const NOW = new Date(2026, 0, 2, 9, 30, 15);
const ID = '2026-01-02_093015';

let ws: WorkspaceFileApi;
let app: App;
let servers: FakeOllama[];

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	await app.categories().createCategory('main', 'garden', 'Garden');
	await app.categories().createInstance('main', 'garden', NOW);
	servers = [];
});

afterEach(async () => {
	await Promise.all(servers.map((server) => server.close()));
	await removeWorkspace(ws);
});

function ctx(id = ID): ToolContext {
	return { app, wid: 'main', category: 'garden', id, stage: 'pending' };
}

function invoke(name: string, args: unknown, context = ctx()) {
	return TOOL_REGISTRY[name].invoke(args, context);
}

/** Lines of a section, without the blank lines around them. */
function sectionLines(text: string, heading: string): string[] {
	const lines = text.split(/\r?\n/);
	const start = lines.indexOf(`## ${heading}`);
	const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
	return lines.slice(start + 1, end === -1 ? undefined : end).filter((line) => line.trim() !== '');
}

describe('add_to_checklist', () => {
	it('appends unchecked items after the existing checklist items and keeps the timeline last', async () => {
		const before = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';
		await ws.getInstanceApi('garden').updateInstance(
			{ stage: 'pending', id: ID },
			before.replace('## Timeline\n', '## Checklist\n\n- [x] Drink water\n\n## Timeline\n'),
		);

		await expect(invoke('add_to_checklist', { items: ['Stretch', 'Walk'] })).resolves.toEqual({
			added: 2,
		});

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';
		expect(sectionLines(text, 'Checklist')).toEqual([
			'- [x] Drink water',
			'- [ ] Stretch',
			'- [ ] Walk',
		]);
		expect(sectionLines(text, 'Timeline').slice(-2)).toEqual([
			expect.stringMatching(/^- \S+ checklist: added "Stretch"$/),
			expect.stringMatching(/^- \S+ checklist: added "Walk"$/),
		]);
	});

	it('rejects too many items and multi-line items without changing the file', async () => {
		const before = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';
		const tooMany = Array.from({ length: 21 }, (_, i) => `Item ${i}`);

		await expect(invoke('add_to_checklist', { items: tooMany })).rejects.toThrow(
			'Invalid arguments',
		);
		await expect(invoke('add_to_checklist', { items: ['one\ntwo'] })).rejects.toThrow(
			'must be a single line',
		);

		expect(await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })).toBe(before);
	});
});

describe('mark_checklist_item_done', () => {
	it('ticks the matching unchecked item and leaves the others alone', async () => {
		await invoke('add_to_checklist', { items: ['Stretch', 'Walk'] });

		await expect(invoke('mark_checklist_item_done', { item: 'Stretch' })).resolves.toEqual({
			done: 'Stretch',
		});

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';
		expect(sectionLines(text, 'Checklist')).toEqual(['- [x] Stretch', '- [ ] Walk']);
		expect(sectionLines(text, 'Timeline').slice(-1)).toEqual([
			expect.stringMatching(/^- \S+ checklist: checked "Stretch"$/),
		]);
	});

	it('fails for an unknown item or one that is already done, without changing the file', async () => {
		await invoke('add_to_checklist', { items: ['Stretch'] });
		await invoke('mark_checklist_item_done', { item: 'Stretch' });
		const before = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';

		await expect(invoke('mark_checklist_item_done', { item: 'Stretch' })).rejects.toThrow(
			'already done',
		);
		await expect(invoke('mark_checklist_item_done', { item: 'Swim' })).rejects.toThrow(
			'No unchecked Checklist item matches "Swim"',
		);

		expect(await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })).toBe(before);
	});
});

describe('checklist and event timeline', () => {
	it('records each check and uncheck as a timeline line, and rejects unchecking an open item', async () => {
		await invoke('add_to_checklist', { items: ['Stretch'] });
		await invoke('mark_checklist_item_done', { item: 'Stretch' });
		await expect(invoke('unmark_checklist_item_done', { item: 'Stretch' })).resolves.toEqual({
			undone: 'Stretch',
		});

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';
		expect(sectionLines(text, 'Checklist')).toEqual(['- [ ] Stretch']);
		expect(sectionLines(text, 'Timeline').slice(-3)).toEqual([
			expect.stringMatching(/^- \S+ checklist: added "Stretch"$/),
			expect.stringMatching(/^- \S+ checklist: checked "Stretch"$/),
			expect.stringMatching(/^- \S+ checklist: unchecked "Stretch"$/),
		]);
		await expect(invoke('unmark_checklist_item_done', { item: 'Stretch' })).rejects.toThrow(
			'is already open',
		);
	});

	it('appends a timestamped problem or achievement to the timeline', async () => {
		await expect(invoke('record_event', { kind: 'problem', text: 'Hose burst' })).resolves.toEqual({
			kind: 'problem',
		});
		await invoke('record_event', { kind: 'achievement', text: 'Beds weeded' });

		const timeline = sectionLines((await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '', 'Timeline');
		expect(timeline.slice(-2)).toEqual([
			expect.stringMatching(/^- \S+ problem: Hose burst$/),
			expect.stringMatching(/^- \S+ achievement: Beds weeded$/),
		]);
	});
});

describe('template tools', () => {
	it('adds checklist items to the template and leaves existing instances unchanged', async () => {
		const before = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';

		await expect(
			invoke('add_to_template_checklist', { items: ['Weed the beds'] }),
		).resolves.toEqual({ added: 1 });

		expect(await ws.getCategoryApi('garden').loadTemplate()).toBe('## Checklist\n- [ ] Weed the beds\n');
		expect(await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })).toBe(before);
	});

	it('adds multi-line text to a named section of the template, creating it when missing', async () => {
		await invoke('add_to_template', { section: 'Notes', text: 'Water first.\n\nThen weed.' });
		await invoke('add_to_template', { section: 'Notes', text: 'Check the forecast.' });

		const template = await ws.getCategoryApi('garden').loadTemplate();
		expect(template).toBe('## Notes\nWater first.\n\nThen weed.\nCheck the forecast.\n');
	});

	it('refuses checklist sections and headings in the text', async () => {
		await expect(invoke('add_to_template', { section: 'Checklist', text: 'x' })).rejects.toThrow(
			'use add_to_template_checklist',
		);
		await expect(
			invoke('add_to_template', { section: 'Notes', text: '## Other\nx' }),
		).rejects.toThrow('must not contain "##" headings');
	});

	it('copies template checklist items into new instances without a duplicate Checklist section', async () => {
		await invoke('add_to_template_checklist', { items: ['Weed the beds'] });
		const later = new Date(2026, 0, 3, 9, 30, 15);
		const laterId = '2026-01-03_093015';
		await app.categories().createInstance('main', 'garden', later);

		await invoke('add_to_checklist', { items: ['Water'] }, ctx(laterId));

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: laterId })) ?? '';
		expect(text.match(/^## Checklist$/gm)).toHaveLength(1);
		expect(sectionLines(text, 'Checklist')).toEqual(['- [ ] Weed the beds', '- [ ] Water']);
	});
});

describe('set_category_data', () => {
	it('stores a value in data.json, keeps other keys, and leaves instances unchanged', async () => {
		await ws.getCategoryApi('garden').saveData({ zone: '7b' });
		const before = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })) ?? '';

		await expect(
			invoke('set_category_data', { key: 'cv', value: 'Jane Doe\n\nEngineer' }),
		).resolves.toEqual({ key: 'cv' });
		await invoke('set_category_data', { key: 'cv', value: 'Jane Doe, updated' });

		expect(await ws.getCategoryApi('garden').loadData()).toEqual({
			zone: '7b',
			cv: 'Jane Doe, updated',
		});
		expect(await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: ID })).toBe(before);
	});

	it('rejects invalid keys and a data document that is not an object', async () => {
		await expect(invoke('set_category_data', { key: 'My CV', value: 'x' })).rejects.toThrow(
			'must be lowercase',
		);
		await writeFile(join(workspaceRoot(ws), 'categories', 'garden', 'data.json'), '[]');
		await expect(invoke('set_category_data', { key: 'cv', value: 'x' })).rejects.toThrow(
			'must be a JSON object',
		);
	});
});

describe('set_reminder', () => {
	it('records a reminder for the instance with the expected shape and sequential ids', async () => {
		const first = await invoke('set_reminder', {
			text: 'Stretch',
			due_at: '2026-11-17T15:00:00+02:00',
		});
		const second = await invoke('set_reminder', {
			text: 'Water',
			due_at: '2026-11-17T18:00:00Z',
		});

		expect(first).toEqual({ reminder_id: 'rem_1' });
		expect(second).toEqual({ reminder_id: 'rem_2' });
		const reminders = await app.reminders().listCategoryReminders('main', 'garden', ID);
		expect(reminders).toHaveLength(2);
		expect(reminders[0]).toMatchObject({
			id: 'rem_1',
			instance_id: ID,
			text: 'Stretch',
			due_at: '2026-11-17T15:00:00+02:00',
			status: 'active',
			snoozed_until: null,
		});
		expect(reminders[0].created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
	});

	it('rejects a due time without an offset', async () => {
		await expect(
			invoke('set_reminder', { text: 'Stretch', due_at: '2026-11-17 15:00' }),
		).rejects.toThrow('Invalid arguments');

		expect(await app.reminders().listCategoryReminders('main', 'garden', ID)).toEqual([]);
	});
});

describe('snooze_reminder', () => {
	it('snoozes a reminder of the instance', async () => {
		await invoke('set_reminder', { text: 'Stretch', due_at: '2026-11-17T15:00:00+02:00' });

		await expect(
			invoke('snooze_reminder', { reminder_id: 'rem_1', until: '2026-11-17T16:00:00+02:00' }),
		).resolves.toEqual({ reminder_id: 'rem_1', snoozed_until: '2026-11-17T16:00:00+02:00' });

		const [reminder] = await app.reminders().listCategoryReminders('main', 'garden', ID);
		expect(reminder).toMatchObject({
			status: 'snoozed',
			snoozed_until: '2026-11-17T16:00:00+02:00',
		});
	});

	it('fails for an unknown id, and for a reminder that belongs to another instance', async () => {
		await invoke('set_reminder', { text: 'Stretch', due_at: '2026-11-17T15:00:00+02:00' });
		const otherId = '2026-01-03_093015';
		await app.categories().createInstance('main', 'garden', new Date(2026, 0, 3, 9, 30, 15));

		await expect(
			invoke('snooze_reminder', { reminder_id: 'rem_9', until: '2026-11-17T16:00:00+02:00' }),
		).rejects.toThrow('No reminder "rem_9" for instance');
		await expect(
			invoke(
				'snooze_reminder',
				{ reminder_id: 'rem_1', until: '2026-11-17T16:00:00+02:00' },
				ctx(otherId),
			),
		).rejects.toThrow('No reminder "rem_1"');
	});
});

describe('stage agent using the tool registry', () => {
	it('lets an agent that lists add_to_checklist and set_reminder change the instance and reminders', async () => {
		await writeAgentFile(
			ws,
			'garden',
			'active',
			[
				'---',
				'name: planner',
				'description: Plans the garden task',
				'tools: [add_to_checklist, set_reminder]',
				'---',
				'Plan the garden task.',
				'',
			].join('\n'),
		);
		const server = await startFakeOllama([
			{
				tool_calls: [
					{
						id: 'call-1',
						type: 'function',
						function: {
							name: 'add_to_checklist',
							arguments: JSON.stringify({ items: ['Weed the beds'] }),
						},
					},
				],
			},
			{
				tool_calls: [
					{
						id: 'call-2',
						type: 'function',
						function: {
							name: 'set_reminder',
							arguments: JSON.stringify({
								text: 'Check the beds',
								due_at: '2026-11-17T15:00:00+02:00',
							}),
						},
					},
				],
			},
			{ content: 'Planned.' },
		]);
		servers.push(server);
		const runtime: AgentRuntime = {
			provider: 'ollama',
			baseUrl: `${server.host}/v1`,
			apiKey: 'test-key',
			model: 'test-model',
			maxIterations: 6,
			timeoutMs: 5000,
			tools: TOOL_REGISTRY,
		};

		const queue = new AiQueue(app, async () => runtime);
		await transitionInstance(app, 'main', ID, 'active', { queue });
		expect(await queue.waitForIdle()).toEqual([]);

		const instance = await app.instances().loadInstance('main', 'garden', 'active', ID);
		const text = instance?.doc?.getText() ?? '';
		expect(sectionLines(text, 'Checklist')).toEqual(['- [ ] Weed the beds']);
		expect(await app.reminders().listCategoryReminders('main', 'garden', ID)).toHaveLength(1);
		expect(server.requests[0].messages[1].content).toContain('=== Reminders for instance');
	});
});

describe('add_note and update_note tools', () => {
	it('adds and updates numbered notes in ## Notes and records events in Timeline', async () => {
		const ctx = { app, wid: 'main', category: 'garden', id: ID, stage: 'pending' as const };
		const added = await TOOL_REGISTRY.add_note.invoke({ text: 'Checked soil moisture' }, ctx);
		expect(added).toEqual({ id: 1, text: 'Checked soil moisture' });

		const updated = await TOOL_REGISTRY.update_note.invoke({ id: 1, text: 'Soil is dry' }, ctx);
		expect(updated).toEqual({ id: 1, text: 'Soil is dry' });

		const instance = await app.instances().loadInstance('main', 'garden', 'pending', ID);
		const text = instance?.doc?.getText() ?? '';
		expect(sectionLines(text, 'Notes')).toEqual(['- [1] Soil is dry']);
		expect(sectionLines(text, 'Timeline').some((l) => /note \[1\]: added$/.test(l))).toBe(true);
		expect(sectionLines(text, 'Timeline').some((l) => /note \[1\]: updated$/.test(l))).toBe(true);
	});
});
