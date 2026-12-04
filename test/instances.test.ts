import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { addCategory, createTempWorkspace, getApp, logAuditNotes, removeWorkspace, workspaceRoot } from './helpers.js';
import { appendLinesToSection, markChecklistItemDone, parseMetadataBlock, addNote, updateNote, getNotes, getLatestNoteId } from '../src/core/pipeline/instances/document-helpers.js';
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

describe('instance notes', () => {
	const BASE_DOC = [
		'# Garden',
		'',
		'## Content',
		'',
		'### Intent',
		'',
		'I need to do a thing.',
		'',
		'## Timeline',
		'- 2026-12-03T21:01:25+02:00 created (pending)',
		'',
	].join('\n');

	it('adds sequential notes in ## Notes and records creation only in ## Timeline', () => {
		const t1 = new Date('2026-12-04T17:48:19+02:00');
		const t2 = new Date('2026-12-04T17:50:00+02:00');

		const r1 = addNote(BASE_DOC, 'Started doing the thing.', t1);
		expect(r1.note).toEqual({ id: 1, text: 'Started doing the thing.' });
		expect(getLatestNoteId(r1.text)).toBe(1);

		const r2 = addNote(r1.text, 'Second note.', t2);
		expect(r2.note).toEqual({ id: 2, text: 'Second note.' });
		expect(getLatestNoteId(r2.text)).toBe(2);
		expect(getNotes(r2.text)).toEqual([
			{ id: 1, text: 'Started doing the thing.' },
			{ id: 2, text: 'Second note.' },
		]);

		// ## Notes appears above ## Timeline and contains no timestamps
		const notesIdx = r2.text.indexOf('## Notes');
		const timelineIdx = r2.text.indexOf('## Timeline');
		expect(notesIdx).toBeGreaterThan(-1);
		expect(notesIdx).toBeLessThan(timelineIdx);
		expect(r2.text.slice(notesIdx, timelineIdx)).toContain('- [1] Started doing the thing.\n- [2] Second note.');

		// Timeline has separate creation records without repeating note body
		const timeline = r2.text.slice(timelineIdx);
		expect(timeline).toMatch(/note \[1\]: added/);
		expect(timeline).toMatch(/note \[2\]: added/);
		expect(timeline).not.toContain('Started doing the thing.');
	});

	it('updates an existing note in ## Notes and appends a separate update record in ## Timeline', () => {
		const t1 = new Date('2026-12-04T17:48:19+02:00');
		const t2 = new Date('2026-12-04T17:55:00+02:00');

		const added = addNote(BASE_DOC, 'Initial note.', t1);
		const updated = updateNote(added.text, 1, 'Revised note.', t2);

		expect(updated.note).toEqual({ id: 1, text: 'Revised note.' });
		expect(getNotes(updated.text)).toEqual([{ id: 1, text: 'Revised note.' }]);

		const timeline = updated.text.slice(updated.text.indexOf('## Timeline'));
		expect(timeline).toMatch(/note \[1\]: added/);
		expect(timeline).toMatch(/note \[1\]: updated/);
	});

	it('avoids ID conflicts even if a note line is removed from ## Notes', () => {
		const r1 = addNote(BASE_DOC, 'First note.');
		const withoutNoteLine = r1.text.replace('- [1] First note.\n', '');
		expect(getLatestNoteId(withoutNoteLine)).toBe(1);

		const r2 = addNote(withoutNoteLine, 'Next note.');
		expect(r2.note.id).toBe(2);
	});

	it('rejects empty, multi-line, or unknown-id notes', () => {
		expect(() => addNote(BASE_DOC, '   ')).toThrow('Note text cannot be empty.');
		expect(() => addNote(BASE_DOC, 'line 1\nline 2')).toThrow('Note text must be a single line.');
		expect(() => updateNote(BASE_DOC, 1, 'nope')).toThrow('Note [1] not found.');
	});

	it('persists notes and audit entries through InstanceService', async () => {
		await app.categories().createCategory('main', 'garden', 'Garden');
		const created = await app.categories().createInstance('main', 'garden', NOW);

		const added = await app.instances().addNote('main', 'garden', created.stage, created.id, 'Started watering.');
		expect(added).toEqual({ id: 1, text: 'Started watering.' });

		const updated = await app.instances().updateNote('main', 'garden', created.stage, created.id, 1, 'Finished watering.');
		expect(updated).toEqual({ id: 1, text: 'Finished watering.' });

		const doc = await app.instances().getInstanceDocument('main', 'garden', created.stage, created.id);
		expect(doc.getNotes()).toEqual([{ id: 1, text: 'Finished watering.' }]);
		expect(await logAuditNotes(ws)).toEqual([
			'created',
			'added note [1]',
			'updated note [1]',
		]);
	});
});
