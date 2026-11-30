import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PipelineError } from '../src/core/utils/errors.js';
import { addCategory, createTempWorkspace, getApp, removeWorkspace, workspaceRoot } from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

async function expectRejection(promise: Promise<unknown>, exitCode: number): Promise<void> {
	const error = await promise.then(
		() => null,
		(err: unknown) => err,
	);
	expect(error).toBeInstanceOf(PipelineError);
	expect((error as PipelineError).exitCode).toBe(exitCode);
}

describe('App category API', () => {
	it('refuses to create a category whose name is taken', async () => {
		await addCategory(ws, 'garden', 'Garden');
		await expectRejection(app.categories().createCategory('main', 'garden', 'Again'), 1);
	});

	it('refuses to update the template of a missing category', async () => {
		await expectRejection(app.categories().saveCategoryTemplate('main', 'missing', 'Text'), 1);
	});

	it('merges each updated data key into the category data', async () => {
		await addCategory(ws, 'garden', 'Garden');
		await app.categories().saveCategoryData('main', 'garden', 'color', 'green');
		await app.categories().saveCategoryData('main', 'garden', 'size', 'large');
		expect(await app.categories().loadCategoryData('main', 'garden')).toEqual({ color: 'green', size: 'large' });
	});
});

describe('createCategory', () => {
	it('stores the metadata, data, reminders, and template of a new category', async () => {
		const categoryApi = app.categories();
		await categoryApi.createCategory('main', 'morning_routine', 'Morning routine', '- [ ] stretch\n');

		const category = ws.getCategoryApi('morning_routine');

		expect(await category.loadMetadata()).toEqual({ name: 'morning_routine', title: 'Morning routine' });
		expect(await category.loadData()).toEqual({});
		expect(await category.loadReminders()).toEqual({ reminders: [] });
		expect(await category.loadTemplate()).toBe('- [ ] stretch\n');
	});

	it('refuses to overwrite an existing category', async () => {
		await app.categories().createCategory('main', 'chores', 'Original');
		const category = ws.getCategoryApi('chores');

		await expectRejection(app.categories().createCategory('main', 'chores', 'Replacement'), 1);
		expect(await category.loadMetadata()).toEqual({ name: 'chores', title: 'Original' });
	});

	it('rejects underscore-prefixed and invalid names without creating anything', async () => {
		await expectRejection(app.categories().createCategory('main', '_example', 'Template'), 2);
		await expectRejection(app.categories().createCategory('main', 'Bad Name', 'Title'), 2);
		await expectRejection(app.categories().createCategory('main', '../escape', 'Title'), 2);
		expect(await app.listCategoryNames('main')).toEqual([]);
	});

	it('rejects an empty or multi-line title without creating the category', async () => {
		await expectRejection(app.categories().createCategory('main', 'notes', '   '), 2);
		await expectRejection(app.categories().createCategory('main', 'notes', 'Line one\nLine two'), 2);
		expect(await app.listCategoryNames('main')).not.toContain('notes');
	});
});

describe('category template', () => {
	it('stores the template given at creation and replaces it on update', async () => {
		await app.categories().createCategory('main', 'health', 'Health', '- [ ] stretch\n');
		expect(await app.categories().loadCategoryTemplate('main', 'health')).toBe('- [ ] stretch\n');

		await app.categories().saveCategoryTemplate('main', 'health', 'Weekly run');
		expect(await app.categories().loadCategoryTemplate('main', 'health')).toBe('Weekly run');
	});

	it('treats a missing template file as empty', async () => {
		await app.categories().createCategory('main', 'chores', 'Chores');
		expect(await app.categories().loadCategoryTemplate('main', 'chores')).toBe('');
	});

	it('refuses to read or update a category that does not exist', async () => {
		await expectRejection(app.categories().loadCategoryTemplate('main', 'missing'), 1);
		await expectRejection(app.categories().saveCategoryTemplate('main', 'missing', 'Text'), 1);
	});
});

describe('category stageColors', () => {
	it('saves and loads valid hex stageColors in category metadata', async () => {
		await app.categories().createCategory('main', 'work', 'Work');
		const saved = await app.categories().saveCategoryMetadata('main', 'work', {
			stageColors: { pending: '#3b82f6', active: '#10b981' },
		});
		expect(saved.stageColors).toEqual({ pending: '#3b82f6', active: '#10b981' });

		const loaded = await app.categories().loadCategoryMetadata('main', 'work');
		expect(loaded.stageColors).toEqual({ pending: '#3b82f6', active: '#10b981' });
	});

	it('rejects non-hex stageColors values', async () => {
		await app.categories().createCategory('main', 'work', 'Work');
		await expectRejection(
			app.categories().saveCategoryMetadata('main', 'work', {
				stageColors: { pending: 'not-a-color' },
			}),
			2,
		);
	});
});

describe('category starterContent', () => {
	it('saves, loads, and clears starterContent in category metadata', async () => {
		await app.categories().createCategory('main', 'jobs', 'Jobs');
		const starter = '- **Company:** \n- **Role:** \n- **Link:** ';
		const saved = await app.categories().saveCategoryMetadata('main', 'jobs', {
			starterContent: starter,
		});
		expect(saved.starterContent).toBe(starter);

		const loaded = await app.categories().loadCategoryMetadata('main', 'jobs');
		expect(loaded.starterContent).toBe(starter);

		const cleared = await app.categories().saveCategoryMetadata('main', 'jobs', {
			starterContent: undefined,
		});
		expect(cleared.starterContent).toBeUndefined();

		const reloaded = await app.categories().loadCategoryMetadata('main', 'jobs');
		expect(reloaded.starterContent).toBeUndefined();
	});
});
