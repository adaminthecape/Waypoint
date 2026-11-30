import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/core/domain/AppService.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import type { AgentRuntime } from '../src/core/llm/runner.js';
import { parseMetadataBlock } from '../src/core/pipeline/instances/document-helpers.js';
import { transitionInstance } from '../src/core/pipeline/transitions.js';
import { createPipelineService, type PipelineService } from '../src/core/service/pipeline-service.js';
import { PipelineError } from '../src/core/utils/errors.js';
import {
	createTempWorkspace,
	getApp,
	removeWorkspace,
	serviceDeps,
	workspaceRoot,
} from './helpers.js';

let ws: WorkspaceFileApi;
let app: App;
let service: PipelineService;

const unconfiguredRuntime: AgentRuntime = {
	provider: 'ollama',
	baseUrl: '',
	apiKey: '',
	model: 'test-model',
	maxIterations: 1,
	timeoutMs: 1000,
	tools: {},
};

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	service = createPipelineService(serviceDeps(ws, async () => unconfiguredRuntime));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

describe('configurable category stages', () => {
	it('provisions only the configured stages in inbox/ and stores them in metadata.json', async () => {
		await app.categories().createCategory('main', 'workout', 'Workout', '', {
			stages: ['warmup', 'active', 'completed'],
		});

		const metadata = await ws.getCategoryApi('workout').loadMetadata();
		expect(metadata).toEqual({
			name: 'workout',
			title: 'Workout',
			stages: ['warmup', 'active', 'completed'],
		});

		const inboxEntries = await readdir(join(workspaceRoot(ws), 'categories', 'workout', 'inbox'));
		expect(inboxEntries.sort()).toEqual(['active', 'completed', 'warmup']);
	});

	it('creates instances and notes in the first configured stage', async () => {
		await app.categories().createCategory('main', 'workout', 'Workout', '- [ ] stretch\n', {
			stages: ['warmup', 'active', 'completed'],
		});

		const created = await app.categories().createInstance('main', 'workout');
		expect(created.stage).toBe('warmup');

		const note = await app.categories().createNote('main', 'workout', 'Leg day');
		expect(note.stage).toBe('warmup');

		const doc = await app.instances().getInstanceDocument('main', 'workout', 'warmup', created.id);
		expect(parseMetadataBlock(doc.getText(), created.id).status).toBe('warmup');

		const listed = await app.instances().listInstances('main', 'workout');
		expect(listed.map((item) => item.id).sort()).toEqual([created.id, note.id].sort());
		expect(listed.every((item) => item.stage === 'warmup')).toBe(true);
	});

	it('allows transitions between custom stages when no explicit transitions map is configured', async () => {
		await app.categories().createCategory('main', 'workout', 'Workout', '', {
			stages: ['warmup', 'active', 'completed'],
		});
		const created = await app.categories().createInstance('main', 'workout');

		const step1 = await transitionInstance(app, 'main', created.id, 'active');
		expect(step1).toMatchObject({ id: created.id, category: 'workout', from: 'warmup', to: 'active' });

		const step2 = await transitionInstance(app, 'main', created.id, 'completed');
		expect(step2).toMatchObject({ id: created.id, category: 'workout', from: 'active', to: 'completed' });

		const loaded = await app.instances().loadInstance('main', 'workout', 'completed', created.id);
		expect(parseMetadataBlock(loaded.doc.getText(), created.id).status).toBe('completed');

		await expect(transitionInstance(app, 'main', created.id, 'paused')).rejects.toMatchObject({
			kind: 'invalid',
		});
	});

	it('enforces explicit transition rules when configured in metadata.json', async () => {
		await app.categories().createCategory('main', 'workout', 'Workout', '', {
			stages: ['warmup', 'active', 'completed'],
			transitions: {
				warmup: ['active'],
				active: ['completed'],
				completed: [],
			},
		});
		const created = await app.categories().createInstance('main', 'workout');

		await expect(transitionInstance(app, 'main', created.id, 'completed')).rejects.toThrow(
			`Cannot move ${created.id} from warmup to completed. Allowed from warmup: active.`,
		);

		await transitionInstance(app, 'main', created.id, 'active');
		await transitionInstance(app, 'main', created.id, 'completed');

		await expect(transitionInstance(app, 'main', created.id, 'active')).rejects.toThrow(
			'completed is a terminal stage',
		);
	});

	it('updates stages via saveCategoryMetadata and provisions new stage directories', async () => {
		await app.categories().createCategory('main', 'workout', 'Workout');

		const updated = await app.categories().saveCategoryMetadata('main', 'workout', {
			stages: ['warmup', 'active', 'cooldown', 'completed'],
		});
		expect(updated.stages).toEqual(['warmup', 'active', 'cooldown', 'completed']);

		const inboxEntries = await readdir(join(workspaceRoot(ws), 'categories', 'workout', 'inbox'));
		expect(inboxEntries).toContain('cooldown');
	});

	it('rejects invalid stage configurations', async () => {
		await expect(
			app.categories().createCategory('main', 'empty', 'Empty', '', { stages: [] }),
		).rejects.toBeInstanceOf(PipelineError);

		await expect(
			app.categories().createCategory('main', 'dup', 'Dup', '', { stages: ['warmup', 'warmup'] }),
		).rejects.toBeInstanceOf(PipelineError);

		await expect(
			app.categories().createCategory('main', 'badname', 'Bad', '', { stages: ['Bad Stage'] }),
		).rejects.toBeInstanceOf(PipelineError);

		await expect(
			app.categories().createCategory('main', 'chatcol', 'Chat', '', { stages: ['chat'] }),
		).rejects.toBeInstanceOf(PipelineError);

		await expect(
			app.categories().createCategory('main', 'badtrans', 'Bad Trans', '', {
				stages: ['warmup', 'active'],
				transitions: { warmup: ['completed'] },
			}),
		).rejects.toBeInstanceOf(PipelineError);
	});

	it('supports custom stages through PipelineService', async () => {
		const category = await service.createCategory('workout', 'Workout', '', {
			stages: ['warmup', 'active', 'completed'],
		});
		expect(category.stages).toEqual(['warmup', 'active', 'completed']);

		const created = await service.createInstance('workout');
		expect(created.stage).toBe('warmup');

		const warmupList = await service.listInstances({ category: 'workout', stage: 'warmup' });
		expect(warmupList).toHaveLength(1);

		const allWarmupList = await service.listInstances({ stage: 'warmup' });
		expect(allWarmupList).toHaveLength(1);

		await expect(service.listInstances({ category: 'workout', stage: 'pending' })).rejects.toMatchObject({
			kind: 'invalid',
		});
	});

	it('validates, saves, and clears sidebarStages in category metadata', async () => {
		await app.categories().createCategory('main', 'tasks', 'Tasks', '');

		const saved = await app.categories().saveCategoryMetadata('main', 'tasks', {
			sidebarStages: ['pending', 'active'],
		});
		expect(saved.sidebarStages).toEqual(['pending', 'active']);

		const loaded = await app.categories().loadCategoryMetadata('main', 'tasks');
		expect(loaded.sidebarStages).toEqual(['pending', 'active']);

		const cleared = await app.categories().saveCategoryMetadata('main', 'tasks', {
			sidebarStages: undefined,
		});
		expect(cleared.sidebarStages).toBeUndefined();

		await expect(
			app.categories().saveCategoryMetadata('main', 'tasks', {
				sidebarStages: ['nonexistent'],
			}),
		).rejects.toBeInstanceOf(PipelineError);

		await expect(
			app.categories().saveCategoryMetadata('main', 'tasks', {
				sidebarStages: ['pending', 'pending'],
			}),
		).rejects.toBeInstanceOf(PipelineError);
	});
});
