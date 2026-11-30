import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { addCategory, createTempWorkspace, getApp, logAuditNotes, removeWorkspace, workspaceRoot } from './helpers.js';
import { appendLinesToSection, markChecklistItemDone, parseMetadataBlock } from '../src/core/pipeline/instances/document-helpers.js';
import { App } from '../src/core/domain/AppService.js';

const NOW = new Date(2026, 0, 2, 9, 30, 15);
const BASE_ID = '2026-01-02_093015';

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

describe('appendLinesToSection', () => {
	const TEXT = ['# Garden', '', '## Remarks', '- first', '', '## Timeline', '- created', ''].join(
		'\n',
	);

	it('adds the line after the last entry of the section', () => {
		expect(appendLinesToSection(TEXT, 'Remarks', ['- second'])).toBe(
			[
				'# Garden',
				'',
				'## Remarks',
				'- first',
				'- second',
				'',
				'## Timeline',
				'- created',
				'',
			].join('\n'),
		);
	});

	it('keeps CRLF line endings', () => {
		const crlf = TEXT.replace(/\n/g, '\r\n');
		expect(appendLinesToSection(crlf, 'Timeline', ['- moved'])).toBe(
			crlf.replace('- created\r\n', '- created\r\n- moved\r\n'),
		);
	});

	it('creates a missing section just above the Timeline', () => {
		expect(appendLinesToSection(TEXT, 'Checklist', ['- [ ] water'])).toBe(
			[
				'# Garden',
				'',
				'## Remarks',
				'- first',
				'',
				'## Checklist',
				'- [ ] water',
				'',
				'## Timeline',
				'- created',
				'',
			].join('\n'),
		);
	});

	it('appends a missing section to the end when there is no Timeline', () => {
		expect(appendLinesToSection('# Garden\n', 'Checklist', ['- [ ] water'])).toBe(
			'# Garden\n\n## Checklist\n- [ ] water\n',
		);
	});
});

describe('markChecklistItemDone', () => {
	it('reports no matching item when the instance has no Checklist yet', () => {
		expect(() => markChecklistItemDone('# Garden\n\n## Timeline\n- created\n', 'water')).toThrow(
			'No unchecked Checklist item matches "water".',
		);
	});
});

describe('createInstance', () => {
	it('writes a pending header and template under the category', async () => {
		await app.categories().createCategory('main', 'garden', 'Garden');
		const created = await app.categories().createInstance('main', 'garden', NOW);
		expect(created).toMatchObject({ id: BASE_ID, category: 'garden', stage: 'pending' });

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: created.id })) ?? '';
		expect(parseMetadataBlock(text, created.id)).toMatchObject({
			id: BASE_ID,
			category: 'garden',
			status: 'pending',
		});
		expect(text).toContain('# Garden');
		expect(text).toContain('## Content');
		expect(text).toContain('## Timeline');
		for (const heading of ['Intent', 'Checklist', 'Achieved', 'Problems', 'Remarks']) {
			expect(text).not.toContain(`## ${heading}`);
		}
	});

	it('copies the category template after the title', async () => {
		await app.categories().createCategory('main', 'garden', 'Garden', '- [ ] water the beds\n');
		const created = await app.categories().createInstance('main', 'garden', NOW);

		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: created.id })) ?? '';
		expect(text).toContain('# Garden\n\n- [ ] water the beds\n\n## Content\n');
	});

	it('adds numeric suffixes when the id is used in any stage', async () => {
		await app.categories().createCategory('main', 'garden', 'Garden');
		await ws.getInstanceApi('garden').updateInstance({ stage: 'active', id: BASE_ID }, 'placeholder');

		expect((await app.categories().createInstance('main', 'garden', NOW)).id).toBe(`${BASE_ID}-2`);
		expect((await app.categories().createInstance('main', 'garden', NOW)).id).toBe(`${BASE_ID}-3`);
	});

	it('rejects a category without metadata', async () => {
		await expect(app.categories().createInstance('main', 'missing', NOW)).rejects.toThrow(/Invalid metadata/);
	});

	it('rejects the _example template as a category', async () => {
		await expect(app.categories().createInstance('main', '_example', NOW)).rejects.toThrow(/Invalid metadata/);
	});
});

describe('App instance API', () => {
	it('creates a note, appends to its content, and finds it by id', async () => {
		await addCategory(ws, 'garden', 'Garden');
		const created = await app.categories().createNote('main', 'garden', 'First thought', NOW);
		expect(created).toEqual({ id: BASE_ID, category: 'garden', stage: 'pending' });

		await app.instances().appendContent('main', 'garden', 'pending', BASE_ID, 'Second thought');
		const text = (await app.instances().getInstanceDocument('main', 'garden', 'pending', BASE_ID)).getText();
		expect(text).toMatch(/## Content\n[\s\S]*First thought[\s\S]*Second thought/);
		expect(await logAuditNotes(ws)).toContain('added content');
		expect(await app.instances().findInstanceRef('main', 'garden', BASE_ID)).toEqual(created);

		const summaries = await app.instances().listInstances('main', 'garden');
		expect(summaries).toHaveLength(1);
		expect(summaries[0].content).toBe('First thought\n\nSecond thought');
	});

	it('lists summaries of pending instances with the category title', async () => {
		await addCategory(ws, 'garden', 'Garden');
		const created = await app.categories().createInstance('main', 'garden', NOW);
		expect(await app.instances().listInstances('main', 'garden')).toEqual([
			expect.objectContaining({ id: created.id, category: 'garden', stage: 'pending', title: 'Garden' }),
		]);
	});

	it('reports a query that matches no instance as not found', async () => {
		await addCategory(ws, 'garden', 'Garden');
		await expect(app.instances().findInstanceRef('main', 'garden', '2099')).rejects.toThrow(/No instance matches/);
	});
});

describe('listInstances', () => {
	it('reports title and the first Intent line', async () => {
		await addCategory(ws, 'garden', 'Garden');
		const created = await app.categories().createInstance('main', 'garden', NOW);
		const text = (await ws.getInstanceApi('garden').readInstance({ stage: 'pending', id: BASE_ID })) ?? '';
		await ws.getInstanceApi('garden').updateInstance(
			{ stage: 'pending', id: BASE_ID },
			text.replace('## Timeline\n', '## Intent\n\nWater the ferns\n\n## Timeline\n'),
		);

		expect(await app.instances().listInstances('main', 'garden')).toEqual([
			{
				id: BASE_ID,
				category: 'garden',
				stage: 'pending',
				title: 'Garden',
				intent: 'Water the ferns',
				content: '',
			},
		]);
		expect(created).toMatchObject({ id: BASE_ID });
	});

	it('filters by stage and ignores files that are not instances', async () => {
		await app.categories().createCategory('main', 'garden', 'Garden');
		await app.categories().createInstance('main', 'garden', NOW);
		await ws.getInstanceApi('garden').updateInstance({ stage: 'active', id: '2026-01-02_100000' }, '');
		await ws.getInstanceApi('garden').updateInstance({ stage: 'pending', id: 'README' }, '');

		const pendingIds = (await app.instances().listInstances('main', 'garden', 'pending')).map(
			(i: { id: string }) => i.id,
		);
		const activeIds = (await app.instances().listInstances('main', 'garden', 'active')).map(
			(i: { id: string }) => i.id,
		);
		const allIds = (await app.instances().listInstances('main', 'garden')).map((i: { id: string }) => i.id);

		expect(pendingIds).toEqual([BASE_ID]);
		expect(activeIds).toEqual(['2026-01-02_100000']);
		expect(allIds).toEqual([BASE_ID, '2026-01-02_100000']);
	});
});
