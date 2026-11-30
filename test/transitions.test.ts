import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Stage } from '../src/core/pipeline/utils.js';
import { transitionInstance } from '../src/core/pipeline/transitions.js';
import { getApp, addCategory, createTempWorkspace, removeWorkspace, workspaceRoot } from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { parseMetadataBlock } from '../src/core/pipeline/instances/document-helpers.js';
import { App } from '../src/core/domain/AppService.js';

const NOW = new Date(2026, 0, 2, 9, 30, 15);
const ID = '2026-01-02_093015';

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	await addCategory(ws, 'garden', 'Garden');
});

afterEach(async () => {
	await removeWorkspace(ws);
});

function exists(stage: Stage, category = 'garden', id = ID): Promise<boolean> {
	return ws.getInstanceApi(category).instanceExists({ stage, id });
}

async function placeInstance(stage: Stage, id = ID, category = 'garden'): Promise<void> {
	const header = { id, category, status: stage, created_at: '2026-01-02T09:30:15+00:00' };
	const text = [
		'```json',
		JSON.stringify(header),
		'```',
		'',
		'# Garden',
		'',
		'## Timeline',
		'- created',
		'',
	];
	await ws.getInstanceApi(category).updateInstance({ stage, id }, text.join('\n'));
}

function timelineEntries(text: string): string[] {
	return text.split(/\r?\n/).filter((line) => line.startsWith('- '));
}

describe('transitionInstance', () => {
	it.each([
		['pending', 'active'],
		['pending', 'paused'],
		['pending', 'archived'],
		['active', 'paused'],
		['active', 'completed'],
		['active', 'archived'],
		['paused', 'active'],
		['paused', 'archived'],
	] as const)('moves an instance from %s to %s', async (from, to) => {
		await placeInstance(from);

		const result = await transitionInstance(app, 'main', ID, to);

		expect(result).toMatchObject({ id: ID, from, to });
		expect(await exists(from)).toBe(false);
		const text = (await ws.getInstanceApi('garden').readInstance({ stage: to, id: ID })) ?? '';
		expect(parseMetadataBlock(text, ID).status).toBe(to);
		expect(timelineEntries(text).at(-1)).toMatch(new RegExp(`moved ${from} -> ${to}$`));
	});

	it.each([
		['pending', 'completed'],
		['paused', 'completed'],
		['completed', 'active'],
		['archived', 'pending'],
	] as const)('rejects a move from %s to %s', async (from, to) => {
		await placeInstance(from);

		await expect(transitionInstance(app, 'main', ID, to)).rejects.toThrow(
			`Cannot move ${ID} from ${from} to ${to}`,
		);
		expect(await exists(from)).toBe(true);
	});

	it('explains that terminal stages allow no moves', async () => {
		await placeInstance('archived');
		await expect(transitionInstance(app, 'main', ID, 'pending')).rejects.toThrow(
			'archived is a terminal stage',
		);
	});

	it('refuses to move when the same id already exists in another stage', async () => {
		await placeInstance('pending');
		await placeInstance('active');

		await expect(transitionInstance(app, 'main', ID, 'paused')).rejects.toThrow('matches 2 instances');
		expect(await exists('pending')).toBe(true);
	});

	it('rejects an unknown or malformed id', async () => {
		await expect(transitionInstance(app, 'main', '2026-01-01_000000', 'active')).rejects.toThrow(
			'No instance matches',
		);
		await expect(transitionInstance(app, 'main', 'not an id', 'active')).rejects.toMatchObject({
			exitCode: 2,
		});
	});

	it('asks for a longer id when a prefix matches several instances', async () => {
		await placeInstance('pending', '2026-01-02_093015');
		await placeInstance('active', '2026-01-02_093016');

		await expect(transitionInstance(app, 'main', '2026-01-02_0930', 'paused')).rejects.toThrow(
			'matches 2 instances',
		);
	});

	it('uses the category to choose between categories sharing an id', async () => {
		await addCategory(ws, 'home', 'Home');
		await placeInstance('pending', ID, 'garden');
		await placeInstance('pending', ID, 'home');

		await expect(transitionInstance(app, 'main', ID, 'active')).rejects.toThrow('matches 2 instances');

		const result = await transitionInstance(app, 'main', ID, 'active', { category: 'home' });
		expect(result).toMatchObject({ category: 'home', from: 'pending', to: 'active' });
		expect(await exists('pending', 'home')).toBe(false);
	});
});

describe('instance lifecycle', () => {
	it('keeps the header and timeline in step with each move', async () => {
		await app.categories().createInstance('main', 'garden', NOW);
		for (const target of ['active', 'paused', 'active', 'completed'] as const) {
			await transitionInstance(app, 'main', ID, target);
		}

		const instance = await app.instances().loadInstance('main', 'garden', 'completed', ID);
		const text = instance?.doc?.getText() ?? '';
		expect(parseMetadataBlock(text, ID).status).toBe('completed');

		const entries = timelineEntries(text);
		expect(entries).toHaveLength(5);
		expect(entries[0]).toMatch(/ created \(pending\)$/);
		expect(entries.slice(1).map((entry) => entry.replace(/^- \S+ /, ''))).toEqual([
			'moved pending -> active',
			'moved active -> paused',
			'moved paused -> active',
			'moved active -> completed',
		]);
	});

	it('appends an audit line for creation and each completed move', async () => {
		await app.categories().createInstance('main', 'garden', NOW);
		await transitionInstance(app, 'main', ID, 'active');

		const lines = await ws.readAuditLog();
		expect(lines.map((line) => line.notes)).toEqual(['created', 'moved from=pending to=active']);
		expect(lines[1]).toMatchObject({
			stage: 'active',
			file_path: `categories/garden/inbox/active/${ID}.md`,
		});
	});
});
