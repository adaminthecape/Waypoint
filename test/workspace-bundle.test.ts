import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/core/domain/AppService.js';
import type { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { exportWorkspaceBundle, importWorkspaceBundle } from '../src/core/service/workspace-bundle.js';
import { createTempWorkspace, getApp, removeWorkspace, workspaceRoot } from './helpers.js';

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

describe('workspace bundle export & import', () => {
	it('round-trips categories, data, stage agents, instances, and chat history', async () => {
		await app.provisionWorkspace('main');
		await app.categories().createCategory('main', 'meals', 'Meals & Groceries', '## Checklist\n');
		const existingMeta = await app.categories().loadCategoryMetadata('main', 'meals');
		await app.categories().saveCategoryMetadata('main', 'meals', {
			...existingMeta,
			description: 'Family meal planning',
		});
		await app.categories().saveCategoryData('main', 'meals', 'budget', '$180');
		await app.agents().updateAgent(
			'main',
			'meals',
			{
				name: 'meal-planner',
				description: 'Plans meals',
				tools: ['add_to_checklist'],
				systemPrompt: 'Break down meals into checklists.',
			},
			'active',
		);

		const created = await app.categories().createNote('main', 'meals', '# Taco Night\nFor 4 people.');
		await app.instances().moveInstance('main', created, 'active');
		await app.instances().appendChatHistory('main', 'meals', created.id, [
			{ role: 'user', text: 'What do we need?' },
			{ role: 'assistant', text: 'Tortillas and beans.' },
		]);

		const bundle = await exportWorkspaceBundle(app, 'main', {
			name: 'Family Hub',
			description: 'Test export',
		});

		expect(bundle.version).toBe(1);
		expect(bundle.workspace.name).toBe('Family Hub');
		expect(bundle.categories).toHaveLength(1);
		expect(bundle.categories[0]?.agents.active?.name).toBe('meal-planner');
		expect(bundle.categories[0]?.instances).toHaveLength(1);
		expect(bundle.categories[0]?.instances[0]?.chatHistory).toHaveLength(2);

		const destWs = await createTempWorkspace();
		try {
			const destApp = getApp(workspaceRoot(destWs));
			const result = await importWorkspaceBundle(destApp, 'main', bundle);
			expect(result).toEqual({ categoriesImported: 1, instancesImported: 1 });

			const destMeta = await destApp.categories().loadCategoryMetadata('main', 'meals');
			expect(destMeta.title).toBe('Meals & Groceries');
			expect(destMeta.description).toBe('Family meal planning');

			const destData = await destApp.categories().loadCategoryData('main', 'meals');
			expect(destData).toEqual({ budget: '$180' });

			const destAgent = await destApp.agents().loadAgent('main', 'meals', 'active');
			expect(destAgent?.name).toBe('meal-planner');

			const destInstances = await destApp.instances().listInstances('main', 'meals', 'active');
			expect(destInstances).toHaveLength(1);
			const destChat = await destApp.instances().loadChatHistory('main', 'meals', destInstances[0].id);
			expect(destChat.map((t) => t.text)).toEqual(['What do we need?', 'Tortillas and beans.']);
		} finally {
			await removeWorkspace(destWs);
		}
	});

	it('rejects invalid bundle payloads', async () => {
		await expect(importWorkspaceBundle(app, 'dest-ws', { version: 99 })).rejects.toThrow(
			/Invalid workspace bundle/,
		);
	});
});
