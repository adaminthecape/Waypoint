import { describe, expect, it, vi } from 'vitest';
import { CachedPipelineService } from '../src/core/service/cached-pipeline-service.js';
import type { InstanceDetail, PipelineService } from '../src/core/service/pipeline-service.js';
import type { CategoryMetadata } from '../src/core/file-api/CategoryFileApi.js';
import type { InstanceListing } from '../src/core/pipeline/instances/types.js';

function makeStubService(overrides: Partial<PipelineService> = {}): PipelineService {
	const stub = {
		wid: vi.fn(async () => 'ws-1'),
		ensureWorkspace: vi.fn(async () => {}),
		getAppConfig: vi.fn(async () => null),
		saveAppConfig: vi.fn(async () => {}),
		provisionWorkspace: vi.fn(async () => {}),
		listCategories: vi.fn(async () => [{ name: 'tasks', title: 'Tasks' }] as CategoryMetadata[]),
		addCategory: vi.fn(async () => {}),
		createCategory: vi.fn(async (name: string, title: string) => ({ name, title }) as CategoryMetadata),
		getCategoryMetadata: vi.fn(async (name: string) => ({ name, title: name }) as CategoryMetadata),
		updateCategoryMetadata: vi.fn(
			async (name: string, patch: Partial<CategoryMetadata>) =>
				({ name, title: patch.title ?? name, ...patch }) as CategoryMetadata,
		),
		removeCategory: vi.fn(async () => {}),
		getCategoryTemplate: vi.fn(async () => ''),
		updateCategoryTemplate: vi.fn(async () => {}),
		removeCategoryTemplate: vi.fn(async () => {}),
		getCategoryData: vi.fn(async () => ({})),
		setCategoryDataEntry: vi.fn(async () => {}),
		removeCategoryDataKey: vi.fn(async () => {}),
		clearCategoryData: vi.fn(async () => {}),
		listCategoryAgents: vi.fn(async () => []),
		saveCategoryAgent: vi.fn(async () => {}),
		removeCategoryAgent: vi.fn(async () => {}),
		listCategoryReminders: vi.fn(async () => []),
		clearCategoryReminders: vi.fn(async () => {}),
		createInstance: vi.fn(async () => ({ id: 'inst-1', stage: 'pending' }) as never),
		createNote: vi.fn(async () => ({ id: 'inst-2', stage: 'pending' }) as never),
		appendToInstance: vi.fn(async () => {}),
		addInstanceNote: vi.fn(async () => ({ id: 1, text: 'note', createdAt: '' }) as never),
		updateInstanceNote: vi.fn(async () => ({ id: 1, text: 'updated', createdAt: '' }) as never),
		listInstances: vi.fn(async () => [] as InstanceListing[]),
		getWorkspaceDashboard: vi.fn(async () => ({
			categories: [{ name: 'tasks', title: 'Tasks' }] as CategoryMetadata[],
			instances: [] as InstanceListing[],
		})),
		getCategoryOverview: vi.fn(async (category: string) => ({
			metadata: { name: category, title: category } as CategoryMetadata,
			instances: [] as InstanceListing[],
		})),
		listAiQueue: vi.fn(async () => []),
		listAllAiQueues: vi.fn(async () => []),
		waitForAiQueue: vi.fn(async () => []),
		getInstanceFile: vi.fn(async () => ({ stage: 'pending', text: '# Task' })),
		getInstanceDetail: vi.fn(
			async ({ id }) =>
				({
					id,
					stage: 'pending',
					title: 'Task',
					text: '# Task',
					checklist: [],
					notes: [],
					metadata: null,
				}) satisfies InstanceDetail,
		),
		updateInstanceChecklist: vi.fn(
			async ({ id, stage }) =>
				({
					id,
					stage,
					title: 'Task',
					text: '# Task',
					checklist: [{ text: 'Item', done: true }],
					notes: [],
					metadata: null,
				}) satisfies InstanceDetail,
		),
		removeInstance: vi.fn(async () => {}),
		transitionInstance: vi.fn(async () => ({ id: 'inst-1', from: 'pending', to: 'active' }) as never),
		chatWithInstance: vi.fn(async () => ({ reply: 'ok', toolEvents: [], reasoning: null })),
		getChatHistory: vi.fn(async () => []),
		clearChatHistory: vi.fn(async () => {}),
		getSettings: vi.fn(async () => ({}) as never),
		setProvider: vi.fn(async () => {}),
		setModel: vi.fn(async () => {}),
		setVoiceSpeaker: vi.fn(async () => {}),
		setVoiceSpeed: vi.fn(async () => {}),
		setSpeechEnabled: vi.fn(async () => {}),
		setSttModel: vi.fn(async () => {}),
		listSttModels: vi.fn(async () => []),
		transcribeAudio: vi.fn(async () => ''),
		setThinkingLevel: vi.fn(async () => {}),
		listModels: vi.fn(async () => []),
		modelChoices: vi.fn(async () => ({ current: 'm', models: ['m'] })),
		listProviders: vi.fn(async () => ({ current: 'p', providers: ['p'] })),
		listWorkspaces: vi.fn(async () => ({ workspaces: [] })),
		addWorkspace: vi.fn(async () => {}),
		selectWorkspace: vi.fn(async () => {}),
		hasSecret: vi.fn(async () => false),
		setSecret: vi.fn(async () => {}),
		deleteSecret: vi.fn(async () => {}),
		...overrides,
	};
	return stub as PipelineService;
}

describe('CachedPipelineService', () => {
	it('deduplicates concurrent identical reads and caches within TTL', async () => {
		let time = 1_000;
		let resolveCategories!: (value: CategoryMetadata[]) => void;
		const listCategories = vi.fn(
			() =>
				new Promise<CategoryMetadata[]>((resolve) => {
					resolveCategories = resolve;
				}),
		);
		const inner = makeStubService({ listCategories });
		const cached = new CachedPipelineService(inner, { ttlMs: 10_000, now: () => time });

		const p1 = cached.listCategories('ws-1');
		const p2 = cached.listCategories('ws-1');
		await Promise.resolve();
		expect(listCategories).toHaveBeenCalledTimes(1);

		resolveCategories([{ name: 'tasks', title: 'Tasks' }]);
		const [r1, r2] = await Promise.all([p1, p2]);
		expect(r1).toEqual([{ name: 'tasks', title: 'Tasks' }]);
		expect(r2).toEqual([{ name: 'tasks', title: 'Tasks' }]);

		// Subsequent call within TTL hits cache
		await cached.listCategories('ws-1');
		expect(listCategories).toHaveBeenCalledTimes(1);

		// Past TTL, inner is called again
		time += 10_001;
		const p3 = cached.listCategories('ws-1');
		await Promise.resolve();
		resolveCategories([{ name: 'tasks', title: 'Tasks v2' }]);
		expect(await p3).toEqual([{ name: 'tasks', title: 'Tasks v2' }]);
		expect(listCategories).toHaveBeenCalledTimes(2);
	});

	it('uses instancesTtlMs for listInstances and invalidates on instance mutations', async () => {
		let time = 1_000;
		const inner = makeStubService();
		const cached = new CachedPipelineService(inner, {
			ttlMs: 30_000,
			instancesTtlMs: 2_000,
			now: () => time,
		});

		await cached.listInstances({ workspaceId: 'ws-1', category: 'tasks' });
		await cached.listInstances({ workspaceId: 'ws-1', category: 'tasks' });
		expect(inner.listInstances).toHaveBeenCalledTimes(1);

		time += 2_001;
		await cached.listInstances({ workspaceId: 'ws-1', category: 'tasks' });
		expect(inner.listInstances).toHaveBeenCalledTimes(2);

		// Mutation invalidates listInstances even within TTL
		await cached.createInstance('tasks');
		await cached.listInstances({ workspaceId: 'ws-1', category: 'tasks' });
		expect(inner.listInstances).toHaveBeenCalledTimes(3);
	});

	it('invalidates only the mutated workspace and keeps other workspaces cached', async () => {
		const inner = makeStubService();
		const cached = new CachedPipelineService(inner, { ttlMs: 30_000 });

		await cached.listCategories('ws-1');
		await cached.listCategories('ws-2');
		expect(inner.listCategories).toHaveBeenCalledTimes(2);

		await cached.createCategory('notes', 'Notes', '', { workspaceId: 'ws-1' });

		await cached.listCategories('ws-2');
		expect(inner.listCategories).toHaveBeenCalledTimes(2);

		await cached.listCategories('ws-1');
		expect(inner.listCategories).toHaveBeenCalledTimes(3);
	});

	it('prevents stale in-flight reads from repopulating cache after a mutation', async () => {
		let resolveRead!: (value: InstanceDetail) => void;
		const getInstanceDetail = vi
			.fn()
			.mockImplementationOnce(
				() =>
					new Promise<InstanceDetail>((resolve) => {
						resolveRead = resolve;
					}),
			)
			.mockResolvedValueOnce({
				id: 'inst-1',
				stage: 'pending',
				title: 'Fresh',
				text: '# Fresh',
				checklist: [{ text: 'Item', done: true }],
				notes: [],
				metadata: null,
			});

		const inner = makeStubService({ getInstanceDetail });
		const cached = new CachedPipelineService(inner, { ttlMs: 30_000 });

		const inflightRead = cached.getInstanceDetail({
			workspaceId: 'ws-1',
			category: 'tasks',
			id: 'inst-1',
		});

		// Mutation occurs while read is still in-flight
		await cached.updateInstanceChecklist({
			workspaceId: 'ws-1',
			category: 'tasks',
			stage: 'pending',
			id: 'inst-1',
			action: { type: 'set', itemText: 'Item', done: true },
		});

		// Resolve the older read
		resolveRead({
			id: 'inst-1',
			stage: 'pending',
			title: 'Stale',
			text: '# Stale',
			checklist: [],
			notes: [],
			metadata: null,
		});
		expect((await inflightRead).title).toBe('Stale');

		// Next read must NOT return the stale cached value
		const fresh = await cached.getInstanceDetail({
			workspaceId: 'ws-1',
			category: 'tasks',
			id: 'inst-1',
		});
		expect(fresh.title).toBe('Fresh');
		expect(getInstanceDetail).toHaveBeenCalledTimes(2);
	});

	it('bypasses cache for live queue and model listing endpoints', async () => {
		const inner = makeStubService();
		const cached = new CachedPipelineService(inner, { ttlMs: 30_000 });

		await cached.listAllAiQueues();
		await cached.listAllAiQueues();
		expect(inner.listAllAiQueues).toHaveBeenCalledTimes(2);

		await cached.listModels();
		await cached.listModels();
		expect(inner.listModels).toHaveBeenCalledTimes(2);
	});

	it('caches getWorkspaceDashboard and getCategoryOverview, warms related caches, and invalidates on writes', async () => {
		const item: InstanceListing = {
			id: '2026-01-01_100000',
			category: 'tasks',
			stage: 'pending',
			title: 'Test task',
			intent: '',
			content: '',
			running: false,
		};
		const inner = makeStubService({
			getWorkspaceDashboard: vi.fn(async () => ({
				categories: [{ name: 'tasks', title: 'Tasks' }] as CategoryMetadata[],
				instances: [item],
			})),
			getCategoryOverview: vi.fn(async () => ({
				metadata: { name: 'tasks', title: 'Tasks' } as CategoryMetadata,
				instances: [item],
			})),
		});
		const cached = new CachedPipelineService(inner, { ttlMs: 30_000, instancesTtlMs: 2_000 });

		const dash = await cached.getWorkspaceDashboard('ws-1');
		expect(dash.categories).toHaveLength(1);
		expect(dash.instances).toHaveLength(1);

		// Warmed caches should serve listCategories, getCategoryMetadata, and listInstances without calling inner
		expect(await cached.listCategories('ws-1')).toHaveLength(1);
		expect(await cached.getCategoryMetadata('tasks', 'ws-1')).toMatchObject({ title: 'Tasks' });
		expect(await cached.listInstances({ workspaceId: 'ws-1' })).toHaveLength(1);
		expect(await cached.listInstances({ workspaceId: 'ws-1', category: 'tasks' })).toHaveLength(1);
		expect(inner.listCategories).not.toHaveBeenCalled();
		expect(inner.getCategoryMetadata).not.toHaveBeenCalled();
		expect(inner.listInstances).not.toHaveBeenCalled();

		// Instance mutation invalidates dashboard and overview caches
		await cached.createInstance('tasks');
		await cached.getWorkspaceDashboard('ws-1');
		expect(inner.getWorkspaceDashboard).toHaveBeenCalledTimes(2);

		await cached.getCategoryOverview('tasks', 'ws-1');
		await cached.getCategoryOverview('tasks', 'ws-1');
		expect(inner.getCategoryOverview).toHaveBeenCalledTimes(1);

		await cached.updateCategoryMetadata('tasks', { title: 'Updated' }, 'ws-1');
		await cached.getCategoryOverview('tasks', 'ws-1');
		expect(inner.getCategoryOverview).toHaveBeenCalledTimes(2);
	});
});
