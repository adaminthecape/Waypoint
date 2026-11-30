import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TOOL_REGISTRY } from '../src/core/llm/tools/index.js';
import { createTempWorkspace, getApp, removeWorkspace, workspaceRoot } from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';
import { InstanceDocument } from '../src/core/pipeline/instances/instance-document.js';
import { Stage } from '../src/core/pipeline/utils.js';

describe('drop-in notes and tags', () => {
	let ws: WorkspaceFileApi;
	let app: App;

	beforeEach(async () => {
		ws = await createTempWorkspace();
		app = getApp(workspaceRoot(ws));
		await app.addCategory('main', 'notes', { metadata: { title: 'Notes' } });
	});

	afterEach(async () => {
		await removeWorkspace(ws);
	});

	it('imports a headerless drop-in into a new instance with the body under Content', async () => {
		const ref = { id: 'gardening', stage: 'pending' as Stage, category: 'gardening' };
		const doc = new InstanceDocument(ref, 'Buy tomato seeds.\n\n## Ideas\n- raised beds\n');
		await app.data().instance('main', 'notes').updateInstance(ref, doc.getText());

		const listed = await app.instances().listInstances('main', 'notes', 'pending');

		expect(listed).toHaveLength(1);
		const imported = listed[0];
		expect(imported.id).not.toBe('gardening');
		expect(await app.instances().loadInstance('main', 'gardening', 'pending', 'gardening')).toBe(null);

		const instance = await app.instances().loadInstance('main', 'notes', 'pending', imported.id);
		const text = instance?.doc?.getText() ?? '';
		expect(text).toMatch(/^```json\n\{.*"status":"pending"/);
		expect(text).toContain('## Content\n\nBuy tomato seeds.\n\n### Ideas\n- raised beds\n');
		expect(text).toMatch(/## Timeline\n- .* created \(pending\)\n- .* imported from gardening\.md\n$/);
	});

	it('does not import a file that already has a header, and does not duplicate on rescan', async () => {
		const created = await app.categories().createInstance('main', 'notes');
		const before = await app.instances().loadInstance('main', 'notes', 'pending', created.id);

		await app.instances().listInstances('main', 'notes');
		await app.instances().listInstances('main', 'notes');

		expect(await app.instances().loadInstance('main', 'notes', 'pending', created.id)).toStrictEqual(before);
		expect(await app.instances().listInstances('main', 'notes', 'pending')).toEqual([{ id: created.id, category: 'notes', stage: 'pending' }]);
	});

	it('imports each drop-in once when scans overlap', async () => {
		const ref = { id: 'idea', stage: 'pending' as Stage, category: 'notes' };
		const doc = new InstanceDocument(ref, 'A thought.\n');
		await app.instances().updateInstance('main', 'notes', 'pending', 'idea', doc);

		await Promise.all([
			app.instances().listInstances('main', 'notes'),
			app.instances().listInstances('main', 'notes'),
		]);

		expect(await app.instances().listInstances('main', 'notes', 'pending')).toHaveLength(1);
	});

	it('records tags as one Timeline line of [tag=...] markers', async () => {
		const created = await app.categories().createInstance('main', 'notes');
		const ctx = { app, wid: 'main', category: 'notes', id: created.id, stage: 'pending' as const };

		await TOOL_REGISTRY.add_tags.invoke({ tags: ['Gardening', 'ideas', 'ideas'] }, ctx);

		const instance = await app.instances().loadInstance('main', 'notes', 'pending', created.id);
		const text = (instance?.doc?.getText()) ?? '';
		const tagLines = text.split('\n').filter((line) => line.includes('[tag='));
		expect(tagLines).toHaveLength(1);
		expect(tagLines[0]).toMatch(/^- .* \[tag=gardening\] \[tag=ideas\]$/);
	});

	it('rejects more than 5 tags and invalid tag names', async () => {
		const created = await app.categories().createInstance('main', 'notes');
		const ctx = { app, wid: 'main', category: 'notes', id: created.id, stage: 'pending' as const };

		await expect(
			TOOL_REGISTRY.add_tags.invoke({ tags: ['a', 'b', 'c', 'd', 'e', 'f'] }, ctx),
		).rejects.toThrow();
		await expect(TOOL_REGISTRY.add_tags.invoke({ tags: ['has space'] }, ctx)).rejects.toThrow();
		expect(await app.instances().loadInstance('main', 'notes', 'pending', created.id)).not.toContain('[tag=');
	});

	it('does not let templates write the Content section', async () => {
		const ctx = { app, wid: 'main', category: 'notes', id: 'unused', stage: 'pending' as const };

		await expect(
			TOOL_REGISTRY.add_to_template.invoke({ section: 'Content', text: 'Agent text.' }, ctx),
		).rejects.toThrow(/Content/);
	});

	it('creates a typed note with its Markdown under Content and headings demoted', async () => {
		const created = await app.categories().createNote('main', 'notes', 'Remember the lamp.\n\n## Ideas\n- brass\n');

		const instance = await app.instances().loadInstance('main', 'notes', 'pending', created.id);
		const text = (instance?.doc?.getText()) ?? '';
		expect(text).toContain('## Content\n\nRemember the lamp.\n\n### Ideas\n- brass\n');
		expect(text).toMatch(/## Timeline\n- .* created \(pending\)\n$/);
	});

	it('appends to the end of Content, and adds Content to an instance created before it existed', async () => {
		const created = await app.categories().createNote('main', 'notes', 'First line.');
		const ref = await app.instances().findInstanceRef('main', 'notes', created.id);
		await app.instances().appendContent('main', ref.category, ref.stage, ref.id, 'Second line.');
		const instance2 = await app.instances().loadInstance('main', 'notes', 'pending', created.id);
		expect((instance2?.doc?.getText()) ?? '').toContain(
			'## Content\n\nFirst line.\n\nSecond line.\n',
		);

		const legacy = await app.categories().createInstance('main', 'notes');
		const legacyInstance = await app.instances().loadInstance('main', 'notes', 'pending', legacy.id);
		const legacyText = ((legacyInstance?.doc?.getText()) ?? '').replace(
			'## Content\n\n',
			'',
		);
		await app.instances().updateInstance('main', 'notes', 'pending', legacy.id, InstanceDocument.fromText(ref, legacyText));
		const ref2 = await app.instances().findInstanceRef('main', 'notes', legacy.id);
		await app.instances().appendContent('main', 'notes', 'pending', legacy.id, 'Added later.');

		const updatedInstance = await app.instances().loadInstance('main', 'notes', 'pending', legacy.id);
		const updated = (updatedInstance?.doc?.getText()) ?? '';
		expect(updated.indexOf('## Content')).toBeLessThan(updated.indexOf('## Timeline'));
		expect(updated).toContain('## Content\n\nAdded later.\n');
	});
});
