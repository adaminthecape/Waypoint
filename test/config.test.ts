import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	AppConfigStore,
	AppSettings,
	AppVoiceSettings,
	type AppConfig,
} from '../src/core/config/app-config.js';
import { WorkspaceRegistry } from '../src/core/config/workspace-config.js';
import { DataAccessApi } from '../src/core/files/DataAccessApi.js';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { credentials, memorySettings } from './helpers.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';

const ollamaOnly = JSON.stringify({
	workspaces: {},
	selected_integration: 'ollama',
	integrations: {
		ollama: { base_url: 'http://localhost:11434/v1', api_key_ref: 'OLLAMA_KEY', model: 'qwen' },
	},
});

describe('AppConfigStore', () => {
	it('uses the default integration when no settings have been saved', async () => {
		const config = new AppConfigStore(memorySettings(), credentials());
		await expect(config.get()).resolves.toMatchObject({
			selected_integration: 'ollama',
			integrations: { ollama: { model: 'gemma4:e2b' } },
		});
	});

	it('resolves the API key by reference, and never stores the key in settings', async () => {
		const settings = memorySettings(
			JSON.stringify({
				workspaces: {},
				selected_integration: 'ollama',
				integrations: {
					ollama: { base_url: 'http://x/v1', api_key_ref: 'MY_KEY', model: 'm' },
				},
			}),
		);
		const config = new AppConfigStore(settings, credentials({ MY_KEY: 'secret' }));

		await expect(config.getAgentSettings()).resolves.toMatchObject({
			provider: 'ollama',
			baseUrl: 'http://x/v1',
			apiKey: 'secret',
			model: 'm',
			maxIterations: 6,
			timeoutMs: 120000,
		});
		expect(settings.text).not.toContain('secret');
	});

	it('creates a new integration on select, with its base URL from the environment and the current model', async () => {
		const settings = memorySettings(ollamaOnly);
		const config = new AppConfigStore(
			settings,
			credentials({ OPENAI_OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1' }),
		);

		await config.selectProvider('openrouter');

		const app = await config.get();
		expect(app.selected_integration).toBe('openrouter');
		expect(app.integrations.openrouter).toEqual({
			base_url: 'https://openrouter.ai/api/v1',
			api_key_ref: 'OPENAI_OPENROUTER_API_KEY',
			model: 'qwen',
		});
		await expect(config.selectProvider('local-ai')).rejects.toThrow(/Invalid provider name/);
	});
});

describe('settings edits', () => {
	const base: AppConfig = {
		workspaces: {},
		selected_integration: 'ollama',
		integrations: { ollama: { base_url: '', api_key_ref: 'K', model: 'm' } },
	};

	it('rejects a blank model and trims a valid one', () => {
		expect(() => AppSettings.setModel(base, '   ')).toThrow('Model name cannot be empty.');
		expect(AppSettings.setModel(base, ' qwen3:8b ').integrations.ollama?.model).toBe('qwen3:8b');
	});

	it('refuses to set a model when no integration is selected', () => {
		expect(() => AppSettings.setModel({ ...base, selected_integration: undefined }, 'x')).toThrow(
			'No AI integration is selected.',
		);
	});

	it('sets a known voice, a speed in range, and a thinking level, and rejects invalid ones', () => {
		expect(AppVoiceSettings.setVoiceSpeaker(base, 'am_adam').voice).toEqual({ speaker: 'am_adam' });
		expect(() => AppVoiceSettings.setVoiceSpeaker(base, 'nobody')).toThrow('Unknown voice "nobody".');
		expect(AppVoiceSettings.setVoiceSpeed(base, 1.25).voice).toEqual({ speed: 1.25 });
		expect(() => AppVoiceSettings.setVoiceSpeed(base, Number.NaN)).toThrow(/Voice speed must be between/);
		expect(AppVoiceSettings.setSttModel(base, ' ggml-base.en.bin ').stt_model).toBe('ggml-base.en.bin');
		expect(() => AppVoiceSettings.setSttModel(base, '   ')).toThrow('STT model name cannot be empty.');
		expect(AppSettings.setThinkingLevel(base, false).thinking).toBe(false);
		expect(() => AppSettings.setThinkingLevel(base, 'extreme')).toThrow(/Unknown thinking level/);
	});
});

describe('WorkspaceRegistry', () => {
	let folder: string;
	let registry: WorkspaceRegistry;
	let settings: ReturnType<typeof memorySettings>;

	beforeEach(async () => {
		folder = await mkdtemp(join(tmpdir(), 'ap-ws-'));
		settings = memorySettings(
			JSON.stringify({ workspaces: { main: { name: 'main', path: 'main-data' } } }),
		);
		const config = new AppConfigStore(settings, credentials());
		registry = new WorkspaceRegistry(
			config,
			new DataAccessApi({
				appRoot: folder,
				fs: new NodeFileSystem(folder),
				folderInspector: new NodeFolderInspector(folder),
				getAppSettings: () => config.get()
			}),
		);
	});

	afterEach(async () => {
		await rm(folder, { recursive: true, force: true });
	});

	it('registers a path that does not exist yet and provisions its folder without selecting it', async () => {
		const target = join(folder, 'new-space');
		await registry.add({ name: 'side', path: target });

		expect(await registry.list()).toContainEqual({ name: 'side', path: target });
		expect(await registry.getSelected()).toBeUndefined();
		expect(existsSync(target)).toBe(true);
		expect(existsSync(join(target, 'categories'))).toBe(true);
		expect(await readdir(folder)).toEqual(['new-space']);
	});

	it('creates nested missing parent directories when createDirectory is called on an unprovisioned workspace', async () => {
		const target = join(folder, 'nested', 'unprovisioned-space');
		await settings.write({
			workspaces: { nested: { name: 'nested', path: target } },
		});
		const config = new AppConfigStore(settings, credentials());
		const dal = new DataAccessApi({
			appRoot: folder,
			fs: new NodeFileSystem(folder),
			folderInspector: new NodeFolderInspector(folder),
			getAppSettings: () => config.get(),
		});

		await dal.createDirectory({
			scope: 'category',
			workspace: 'nested',
			category: 'engineering',
			name: 'engineering',
			type: 'directory',
		});

		expect(existsSync(join(target, 'categories', 'engineering'))).toBe(true);
	});

	it('rejects a path where a folder already exists, and leaves that folder alone', async () => {
		await writeFile(join(folder, 'keep.txt'), 'mine');

		await expect(registry.add({ name: 'side', path: folder })).rejects.toThrow(
			`Path already exists: ${folder}`,
		);
		expect(existsSync(join(folder, 'keep.txt'))).toBe(true);
	});

	it('rejects a path inside a file, since no folder can be created there', async () => {
		const file = join(folder, 'file.txt');
		await writeFile(file, 'x');

		await expect(registry.add({ name: 'side', path: join(file, 'child') })).rejects.toMatchObject({
			kind: 'invalid',
		});
	});

	it('rejects a name that is already registered and keeps its original path', async () => {
		await expect(registry.add({ name: 'main', path: join(folder, 'other') })).rejects.toThrow(
			'Workspace already exists: main',
		);
		expect(settings.text).toContain('main-data');
	});

	it('throws a usage error when no workspace is selected', async () => {
		await expect(registry.getWorkspaceFileApi()).rejects.toMatchObject({ kind: 'conflict' });
	});
});
