import { describe, expect, it } from 'vitest';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';
import { DataAccessApi } from '../src/core/files/DataAccessApi.js';
import { AppDataManager } from '../src/core/files/AppDataManager.js';
import { exportWorkspaceBundle, importWorkspaceBundle } from '../src/core/lan-transfer/index.js';

async function setupWorkspaces() {
	const root = await mkdtemp(path.join(tmpdir(), 'lan-transfer-test-'));
	const wsA = path.join(root, 'ws-a');
	const wsB = path.join(root, 'ws-b');
	await mkdir(wsA, { recursive: true });
	await mkdir(wsB, { recursive: true });

	const fs = new NodeFileSystem(root);
	const dal = new DataAccessApi({
		appRoot: root,
		fs,
		folderInspector: new NodeFolderInspector(root),
		getAppSettings: async () => ({
			workspaces: {
				source: { name: 'Source WS', path: wsA },
				target: { name: 'Target WS', path: wsB },
			},
			integrations: {},
		}),
	});
	return new AppDataManager(dal);
}

describe('LAN workspace bundle export and import', () => {
	it('exports categories and instances and imports them into a target workspace', async () => {
		const adm = await setupWorkspaces();
		await adm.workspace('source').provisionCategory('notes', {
			metadata: { title: 'Notes', stages: ['pending', 'completed'] },
			data: { counter: 3 },
			template: '# Template\n',
		});
		await adm
			.instance('source', 'notes')
			.createInstance({ stage: 'pending', id: '2026-01-01_100000' }, '# Hello\n\nBody text');

		const bundle = await exportWorkspaceBundle(adm, 'source');
		expect(Object.keys(bundle.categories)).toEqual(['notes']);
		expect(bundle.categories.notes.instances).toHaveLength(1);

		const result = await importWorkspaceBundle(adm, 'target', bundle, 'skip');
		expect(result.categoriesImported).toBe(1);
		expect(result.instancesImported).toBe(1);

		const imported = await adm
			.instance('target', 'notes')
			.readInstance({ stage: 'pending', id: '2026-01-01_100000' });
		expect(imported).toContain('# Hello');
	});

	it('respects skip vs overwrite conflict strategies', async () => {
		const adm = await setupWorkspaces();
		await adm.workspace('source').provisionCategory('work', {
			metadata: { title: 'Work' },
		});
		await adm
			.instance('source', 'work')
			.createInstance({ stage: 'pending', id: '2026-01-02_120000' }, '# From Source');

		await adm.workspace('target').provisionCategory('work', {
			metadata: { title: 'Work' },
		});
		await adm
			.instance('target', 'work')
			.createInstance({ stage: 'pending', id: '2026-01-02_120000' }, '# Existing Target');

		const bundle = await exportWorkspaceBundle(adm, 'source');

		const skipRes = await importWorkspaceBundle(adm, 'target', bundle, 'skip');
		expect(skipRes.instancesSkipped).toBe(1);
		expect(
			await adm.instance('target', 'work').readInstance({ stage: 'pending', id: '2026-01-02_120000' }),
		).toBe('# Existing Target');

		const overwriteRes = await importWorkspaceBundle(adm, 'target', bundle, 'overwrite');
		expect(overwriteRes.instancesImported).toBe(1);
		expect(
			await adm.instance('target', 'work').readInstance({ stage: 'pending', id: '2026-01-02_120000' }),
		).toBe('# From Source');
	});

	it('rejects bundles with path-traversal identifiers', async () => {
		const adm = await setupWorkspaces();
		await expect(
			importWorkspaceBundle(adm, 'target', {
				version: 1,
				exportedAt: new Date().toISOString(),
				sourceWorkspaceId: '../escape',
				categories: {},
			}),
		).rejects.toThrow();
	});
});
