import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentRuntime } from '../src/core/llm/runner.js';
import { FALLBACK_MODELS } from '../src/core/service/catalog.js';
import {
	createPipelineService,
	type PipelineService,
} from '../src/core/service/pipeline-service.js';
import { PipelineError } from '../src/core/utils/errors.js';
import {
	getApp,
	addCategory,
	createTempWorkspace,
	removeWorkspace,
	serviceDeps,
	workspaceRoot,
	writeAgentFile,
} from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';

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
	await addCategory(ws, 'garden', 'Garden');
	service = createPipelineService(serviceDeps(ws, async () => unconfiguredRuntime));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

describe('provider and model choices', () => {
	it('offers the default provider and keeps the current one', async () => {
		const choices = await service.listProviders();

		expect(choices.providers).toEqual(['ollama']);
		expect(choices.current).toBe('ollama');
	});

	it('offers the saved integrations, including one selected by name', async () => {
		const deps = serviceDeps(ws, async () => unconfiguredRuntime);
		await deps.config.selectProvider('local');
		const local = createPipelineService(deps);

		const choices = await local.listProviders();

		expect(choices.current).toBe('local');
		expect(choices.providers).toContain('local');
	});

	it('falls back to the default models and says why when the provider has no base URL', async () => {
		const choices = await service.modelChoices();

		expect(choices.models).toEqual(FALLBACK_MODELS);
		expect(choices.reason).toMatch(/^Base URL is not set/);
	});
});

describe('pipeline service', () => {
	it('trims the name and title of a new category', async () => {
		const category = await service.createCategory('  health ', '  Health and fitness  ');

		expect(category).toEqual({ name: 'health', title: 'Health and fitness' });
	});

	it('rejects an unknown stage with exit code 2', async () => {
		const error = await service.listInstances({ stage: 'bogus' }).catch((err: unknown) => err);

		expect(error).toBeInstanceOf(PipelineError);
		expect((error as PipelineError).exitCode).toBe(2);
	});

	it('queues the pending agent after creating an instance, and keeps the job when it fails', async () => {
		await writeAgentFile(
			ws,
			'garden',
			'pending',
			'---\nname: helper\ndescription: d\ntools: []\n---\nHelp.\n',
		);

		const created = await service.createInstance('garden');
		const failures = await service.waitForAiQueue();

		expect(failures).toEqual([
			expect.objectContaining({
				instanceId: created.id,
				stage: 'pending',
				message: expect.stringMatching(/^Created \S+, but the pending agent failed: /),
			}),
		]);
		expect(await service.listAiQueue('garden')).toEqual([
			expect.objectContaining({ instanceId: created.id, status: 'failed' }),
		]);
		const pending = await service.listInstances({ category: 'garden', stage: 'pending' });
		expect(pending).toHaveLength(1);
	});

	it('marks an instance as running from enqueue until its queued agent has finished', async () => {
		let release: (agent: AgentRuntime) => void = () => {};
		const gate = new Promise<AgentRuntime>((resolve) => {
			release = resolve;
		});
		const gated = createPipelineService(serviceDeps(ws, () => gate));
		const runningIds = async () =>
			(await gated.listInstances({ category: 'garden' })).filter((item) => item.running).map((item) => item.id);

		const created = await gated.createInstance('garden');

		expect(await runningIds()).toEqual([created.id]);
		release(unconfiguredRuntime);
		expect(await gated.waitForAiQueue()).toEqual([]);
		expect(await runningIds()).toEqual([]);
	});

	it('lists the queued jobs of every category in one list, tagged with their category', async () => {
		await addCategory(ws, 'shed', 'Shed');
		const agent = '---\nname: helper\ndescription: d\ntools: []\n---\nHelp.\n';
		await writeAgentFile(ws, 'garden', 'pending', agent);
		await writeAgentFile(ws, 'shed', 'pending', agent);
		const garden = await service.createInstance('garden');
		const shed = await service.createInstance('shed');
		await service.waitForAiQueue();

		expect(await service.listAllAiQueues()).toEqual([
			expect.objectContaining({ category: 'garden', instanceId: garden.id, status: 'failed' }),
			expect.objectContaining({ category: 'shed', instanceId: shed.id, status: 'failed' }),
		]);
	});
});

describe('speech-to-text integration', () => {
	it('throws when no STT engine is configured and returns empty model list', async () => {
		await expect(service.listSttModels()).resolves.toEqual([]);
		await expect(service.transcribeAudio(new Float32Array([0, 0]))).rejects.toThrow(
			'Speech-to-text is not available on this platform.',
		);
	});

	it('passes configured stt_model and respects speechEnabled', async () => {
		const calls: Array<{ length: number; model?: string }> = [];
		const sttService = createPipelineService({
			...serviceDeps(ws, async () => unconfiguredRuntime),
			stt: {
				async listModels() {
					return [
						{ id: 'ggml-tiny.en.bin', name: 'Tiny (EN)' },
						{ id: 'ggml-base.en.bin', name: 'Base (EN)' },
					];
				},
				async transcribe(samples, options) {
					calls.push({ length: samples.length, model: options?.model });
					return `heard ${options?.model ?? 'default'}`;
				},
			},
		});

		await sttService.setSttModel('ggml-base.en.bin');
		expect((await sttService.getSettings()).sttModel).toBe('ggml-base.en.bin');
		expect(await sttService.listSttModels()).toHaveLength(2);
		expect(await sttService.transcribeAudio(new Float32Array(160))).toBe('heard ggml-base.en.bin');
		expect(calls).toEqual([{ length: 160, model: 'ggml-base.en.bin' }]);

		await sttService.setSpeechEnabled(false);
		await expect(sttService.transcribeAudio(new Float32Array(160))).rejects.toThrow(
			'Speech is disabled in settings.',
		);
	});
});
