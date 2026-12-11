import { computed, ref, readonly } from 'vue';
import {
	isCloudWorkspace,
	type AppConfig,
	type CloudWorkspaceConfig,
	type LocalWorkspaceConfig,
	type WorkspaceConfig,
} from '@core/config/app-config.js';
import { appendLinesToSection } from '@core/pipeline/instances/document-helpers.js';
import { renderNoteBody } from '@core/pipeline/instances/templates.js';
import { workspaceBundleSchema, type WorkspaceBundle } from '@core/service/workspace-bundle.js';
import { localTimestamp } from '@core/utils/time.js';
import {
	canOpenLocalFolder,
	openWorkspaceFolder as openFolderInPlatformExplorer,
} from '@/services/platform.js';
import { getCloudService, getPipelineService } from '@/services/tauriApp.js';
import {
	emptyAppConfig,
	ensureSettingsLoaded,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import { createAsyncRunner } from '@/state/asyncState.js';

export interface NewLocalWorkspaceInput {
	type?: 'local';
	id: string;
	name: string;
	path: string;
	description?: string;
	select?: boolean;
}

export interface NewCloudWorkspaceInput {
	type: 'cloud';
	id: string;
	name: string;
	cloudUrl: string;
	remoteWorkspaceId?: string;
	serverKey: string;
	description?: string;
	select?: boolean;
}

export type NewWorkspaceInput = NewLocalWorkspaceInput | NewCloudWorkspaceInput;

const activeWorkspaceId = ref<string | null>(null);
const runner = createAsyncRunner();

function resolvePreferredWorkspaceId(config: AppConfig | null): string | null {
	if (!config) {
		return null;
	}
	const ids = Object.keys(config.workspaces);
	if (activeWorkspaceId.value && ids.includes(activeWorkspaceId.value)) {
		return activeWorkspaceId.value;
	}
	if (config.selected_workspace && ids.includes(config.selected_workspace)) {
		return config.selected_workspace;
	}
	return ids[0] ?? null;
}

/** Ensures settings are loaded and resolves the active workspace ID. */
export async function initializeWorkspaceSelection(): Promise<string | null> {
	const loaded = await ensureSettingsLoaded();
	const preferred = resolvePreferredWorkspaceId(loaded);
	activeWorkspaceId.value = preferred;
	return preferred;
}

/** Switches the active workspace and persists the selection in app settings. */
export async function selectWorkspace(wid: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		if (settings.value && settings.value.selected_workspace !== wid) {
			const saved = await saveAppSettings({
				...settings.value,
				selected_workspace: wid,
			});
			if (!saved) {
				return false;
			}
		}
		activeWorkspaceId.value = wid;
		return true;
	});
	return ok ?? false;
}

/** Adds a local or cloud workspace to app settings and optionally selects it. */
export async function addWorkspace(input: NewWorkspaceInput): Promise<boolean> {
	const id = input.id.trim();
	const name = input.name.trim();
	const description = input.description?.trim();

	const { settings } = useSettingsState();
	const current = settings.value ?? emptyAppConfig();
	if (current.workspaces[id]) {
		runner.setError(`Workspace "${id}" already exists.`);
		return false;
	}

	const shouldSelect = input.select ?? !activeWorkspaceId.value;

	if (input.type === 'cloud') {
		const cloudUrl = input.cloudUrl.trim().replace(/\/+$/, '');
		const remoteWorkspaceId = (input.remoteWorkspaceId ?? id).trim();
		const serverKey = input.serverKey;
		if (!id || !name || !cloudUrl || !remoteWorkspaceId || !serverKey) {
			runner.setError('Workspace ID, name, server URL, remote ID, and server key are required.');
			return false;
		}
		const credential_ref = `CLOUD_WS_${id.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()}_TOKEN`;
		const cloudConfig: CloudWorkspaceConfig = {
			type: 'cloud',
			name,
			cloudUrl,
			remoteWorkspaceId,
			credential_ref,
			...(description ? { description } : {}),
		};
		const updated: AppConfig = {
			...current,
			workspaces: {
				...current.workspaces,
				[id]: cloudConfig,
			},
			selected_workspace: shouldSelect ? id : current.selected_workspace,
		};

		const ok = await runner.run(async () => {
			const [cloud, service] = await Promise.all([getCloudService(), getPipelineService()]);
			const token = await cloud.loginAndProvision(cloudUrl, remoteWorkspaceId, serverKey);
			await service.setSecret(credential_ref, token);
			try {
				const saved = await saveAppSettings(updated);
				if (!saved) {
					await service.deleteSecret(credential_ref).catch(() => {});
					return false;
				}
				await cloud.connect(id, cloudConfig);
			} catch (err) {
				await saveAppSettings(current).catch(() => {});
				await service.deleteSecret(credential_ref).catch(() => {});
				throw err;
			}
			if (shouldSelect) {
				activeWorkspaceId.value = id;
			}
			return true;
		});
		return ok ?? false;
	}

	const path = input.path.trim();
	if (!id || !name || !path) {
		runner.setError('Workspace ID, name, and folder path are required.');
		return false;
	}

	const updated: AppConfig = {
		...current,
		workspaces: {
			...current.workspaces,
			[id]: {
				name,
				path,
				...(description ? { description } : {}),
			},
		},
		selected_workspace: shouldSelect ? id : current.selected_workspace,
	};

	const ok = await runner.run(async () => {
		const saved = await saveAppSettings(updated);
		if (!saved) {
			return false;
		}
		try {
			const service = await getPipelineService();
			await service.provisionWorkspace(id);
		} catch (err) {
			await saveAppSettings(current).catch(() => {});
			throw err;
		}
		if (shouldSelect) {
			activeWorkspaceId.value = id;
		}
		return true;
	});
	return ok ?? false;
}

/** Updates a workspace's configuration in app settings. */
export async function updateWorkspace(
	wid: string,
	patch: Partial<WorkspaceConfig>,
): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.workspaces[wid]) {
		runner.setError(`Workspace "${wid}" not found.`);
		return false;
	}

	const existing = current.workspaces[wid];
	const name = (patch.name ?? existing.name).trim();
	const rawDescription = patch.description !== undefined ? patch.description : existing.description;
	const description = rawDescription?.trim();

	let updatedWorkspace: WorkspaceConfig;
	if (isCloudWorkspace(existing)) {
		const cloudPatch = patch as Partial<CloudWorkspaceConfig>;
		const cloudUrl = (cloudPatch.cloudUrl ?? existing.cloudUrl).trim().replace(/\/+$/, '');
		const remoteWorkspaceId = (cloudPatch.remoteWorkspaceId ?? existing.remoteWorkspaceId).trim();
		if (!name || !cloudUrl || !remoteWorkspaceId) {
			runner.setError('Workspace name, server URL, and remote workspace ID are required.');
			return false;
		}
		updatedWorkspace = {
			type: 'cloud',
			name,
			cloudUrl,
			remoteWorkspaceId,
			credential_ref: existing.credential_ref,
			...(description ? { description } : {}),
		};
	} else {
		const localExisting = existing as LocalWorkspaceConfig;
		const localPatch = patch as Partial<LocalWorkspaceConfig>;
		const path = (localPatch.path ?? localExisting.path).trim();
		if (!name || !path) {
			runner.setError('Workspace name and folder path are required.');
			return false;
		}
		updatedWorkspace = {
			name,
			path,
			...(description ? { description } : {}),
		};
	}

	return saveAppSettings({
		...current,
		workspaces: {
			...current.workspaces,
			[wid]: updatedWorkspace,
		},
	});
}

/** Removes a workspace from app settings and updates the active selection if needed. */
export async function removeWorkspace(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	const existing = current?.workspaces?.[wid];
	if (!current || !existing) {
		return false;
	}

	const { [wid]: _removed, ...remaining } = current.workspaces;
	const nextActive =
		activeWorkspaceId.value === wid ? Object.keys(remaining)[0] ?? null : activeWorkspaceId.value;

	if (!canOpenLocalFolder() && !isCloudWorkspace(existing)) {
		try {
			const service = await getPipelineService();
			await service.deleteWorkspaceData(wid);
		} catch {
			// Continue removing from settings even if storage cleanup fails
		}
	}

	const saved = await saveAppSettings({
		...current,
		workspaces: remaining,
		selected_workspace: nextActive ?? undefined,
	});
	if (saved) {
		activeWorkspaceId.value = nextActive;
		if (isCloudWorkspace(existing)) {
			try {
				const cloud = await getCloudService();
				cloud.disconnect(wid);
			} catch {
				// Ignore if not initialized
			}
			try {
				const service = await getPipelineService();
				await service.deleteSecret(existing.credential_ref).catch(() => {});
			} catch {
				// Ignore if not initialized
			}
		}
	}
	return saved;
}

/** Opens a local workspace's folder in the platform's File Explorer. */
export async function openWorkspaceFolder(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const ws = settings.value?.workspaces?.[wid];
	if (!ws) {
		runner.setError(`Workspace "${wid}" not found.`);
		return false;
	}
	if (ws.type === 'cloud') {
		runner.setError('Cloud workspaces do not have a local folder.');
		return false;
	}
	const wsPath = ws.path;
	const ok = await runner.run(async () => {
		await openFolderInPlatformExplorer(wsPath);
		return true;
	});
	return ok ?? false;
}

/**
 * Converts a display name into a unique, URL/path-safe workspace ID.
 */
export function slugifyWorkspaceId(name: string, existingIds: Iterable<string> = []): string {
	const taken = new Set(existingIds);
	const base =
		name
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '') || 'workspace';
	if (!taken.has(base)) {
		return base;
	}
	let suffix = 2;
	while (taken.has(`${base}-${suffix}`)) {
		suffix += 1;
	}
	return `${base}-${suffix}`;
}

/**
 * Creates a browser-backed workspace from just a display name (deriving ID and virtual path).
 */
export async function createBrowserWorkspace(name: string, description?: string): Promise<boolean> {
	const trimmedName = name.trim();
	if (!trimmedName) {
		runner.setError('Workspace name is required.');
		return false;
	}
	const { settings } = useSettingsState();
	const existingIds = Object.keys(settings.value?.workspaces ?? {});
	const id = slugifyWorkspaceId(trimmedName, existingIds);
	return addWorkspace({
		type: 'local',
		id,
		name: trimmedName,
		path: `/${id}`,
		description,
		select: true,
	});
}

function buildSampleWorkspaceBundle(): WorkspaceBundle {
	const now = localTimestamp();
	const makeInstance = (
		id: string,
		category: string,
		categoryTitle: string,
		stage: string,
		body: string,
		options?: { checklist?: Array<{ text: string; done?: boolean }>; notes?: string[] },
	): string => {
		let content = renderNoteBody(
			{ id, category, status: stage, created_at: now },
			categoryTitle,
			'## Checklist\n\n## Notes\n',
			body,
		);
		if (options?.checklist?.length) {
			content = appendLinesToSection(
				content,
				'Checklist',
				options.checklist.map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`),
			);
		}
		if (options?.notes?.length) {
			content = appendLinesToSection(
				content,
				'Notes',
				options.notes.map((note, idx) => `- [${idx + 1}] (${now}) ${note}`),
			);
		}
		return content;
	};

	return {
		version: 1,
		exportedAt: now,
		workspace: {
			name: 'Family Hub',
			description: 'Sample family productivity pipeline showcasing stages, stage agents, and task AI chats',
		},
		categories: [
			{
				id: 'meals',
				metadata: {
					name: 'meals',
					title: 'Meals & Groceries',
					description: 'Plan weekly dinners, dietary notes, and grocery runs.',
				},
				template: '## Checklist\n\n## Notes\n',
				data: {
					dietary_notes: 'No peanuts; vegetarian Mondays',
					weekly_budget: '$180',
				},
				agents: {
					active: {
						name: 'meal-planner',
						description: 'Turns a meal idea into a grocery checklist and prep timeline when moved to active.',
						tools: ['add_to_checklist', 'add_note'],
						systemPrompt:
							'You are a practical family meal planner. Respect category dietary notes and break the meal into a short grocery checklist and 15-minute prep steps.',
					},
					completed: {
						name: 'pantry-logger',
						description: 'Logs leftovers and reusable ingredients after a meal is completed.',
						tools: ['add_note', 'set_category_data'],
						systemPrompt:
							'Summarize leftover ingredients and note whether this meal should be repeated.',
					},
				},
				reminders: [],
				instances: [
					{
						id: '2026-12-11_100000',
						stage: 'active',
						content: makeInstance(
							'2026-12-11_100000',
							'meals',
							'Meals & Groceries',
							'active',
							'# Taco Night & Grocery Run\n\nThursday family dinner for 4 people. Keep it peanut-free and quick to prep after work.',
							{
								checklist: [
									{ text: 'Corn tortillas & black beans', done: true },
									{ text: 'Avocados, lime, cilantro, salsa' },
									{ text: 'Shredded cheese & sour cream' },
									{ text: 'Marinate chicken / season tofu at 5:30 PM' },
								],
							},
						),
						chatHistory: [
							{
								role: 'user',
								text: 'Break this down into a quick grocery list and prep order for 4 people.',
								tools: [],
								created_at: now,
							},
							{
								role: 'assistant',
								text: 'I added a 4-item grocery and prep checklist based on your Meals & Groceries rules (peanut-free, 4 servings). Start the protein/tofu at 5:30 PM while warming tortillas so dinner is ready by 6:00 PM.',
								tools: [{ name: 'add_to_checklist', ok: true, detail: 'Added 4 grocery & prep items' }],
								created_at: now,
							},
						],
					},
					{
						id: '2026-12-11_100001',
						stage: 'pending',
						content: makeInstance(
							'2026-12-11_100001',
							'meals',
							'Meals & Groceries',
							'pending',
							'# Sunday Meal Prep: Overnight Oats & Soup\n\nBatch-prep breakfasts and lunches for Monday–Wednesday. Move this task to Active to trigger the meal-planner stage agent.',
						),
						chatHistory: [],
					},
					{
						id: '2026-12-11_100002',
						stage: 'completed',
						content: makeInstance(
							'2026-12-11_100002',
							'meals',
							'Meals & Groceries',
							'completed',
							'# Monday Vegetarian Pasta Bake\n\nRoasted zucchini, marinara, and mozzarella bake.',
							{
								notes: ['Kids loved the crispy cheese topping — 2 lunch portions left for Tuesday.'],
							},
						),
						chatHistory: [],
					},
				],
			},
			{
				id: 'home',
				metadata: {
					name: 'home',
					title: 'Home & Chores',
					description: 'Household repairs, maintenance checklists, and weekend projects.',
				},
				template: '## Checklist\n\n## Notes\n',
				data: {},
				agents: {
					active: {
						name: 'chore-planner',
						description: 'Lists tools, parts, and safety checks when a home task starts.',
						tools: ['add_to_checklist', 'add_note'],
						systemPrompt:
							'You are a helpful home-maintenance assistant. List required tools, parts, and step-by-step safety checks.',
					},
				},
				reminders: [],
				instances: [
					{
						id: '2026-12-11_100003',
						stage: 'active',
						content: makeInstance(
							'2026-12-11_100003',
							'home',
							'Home & Chores',
							'active',
							'# Fix Leaky Kitchen Faucet\n\nSlow drip from the single-handle Moen kitchen tap when shut off.',
							{
								checklist: [
									{ text: 'Shut off hot & cold valves under sink' },
									{ text: 'Remove handle cap with hex wrench' },
									{ text: 'Replace 1255 cartridge & test for drips' },
								],
							},
						),
						chatHistory: [
							{
								role: 'user',
								text: 'What should I check before taking the handle off?',
								tools: [],
								created_at: now,
							},
							{
								role: 'assistant',
								text: 'Turn off both supply valves under the sink and open the faucet briefly to release water pressure. Keep a towel and small bowl handy for residual water in the cartridge housing.',
								tools: [{ name: 'add_to_checklist', ok: true, detail: 'Added shutoff & cartridge steps' }],
								created_at: now,
							},
						],
					},
					{
						id: '2026-12-11_100004',
						stage: 'paused',
						content: makeInstance(
							'2026-12-11_100004',
							'home',
							'Home & Chores',
							'paused',
							'# Organize Garage Shelves\n\nSort camping gear, seasonal bins, and kids bikes.',
							{
								notes: ['Paused until the clear 60L storage totes arrive on Friday.'],
							},
						),
						chatHistory: [],
					},
				],
			},
			{
				id: 'trips',
				metadata: {
					name: 'trips',
					title: 'Weekend Trips',
					description: 'Outings, packing lists, and booking reminders.',
				},
				template: '## Checklist\n\n## Notes\n',
				data: {},
				agents: {},
				reminders: [],
				instances: [
					{
						id: '2026-12-11_100005',
						stage: 'pending',
						content: makeInstance(
							'2026-12-11_100005',
							'trips',
							'Weekend Trips',
							'pending',
							'# Saturday Botanical Garden Visit\n\nPack water bottles, sunscreen, and snacks. Open this task to chat with the in-browser AI or test voice logging in Focus Mode.',
						),
						chatHistory: [],
					},
				],
			},
		],
	};
}

/**
 * Creates a pre-populated Family Hub sample workspace so first-time users immediately see
 * categories, lifecycle stages, stage agents, checklists, and AI chat history in action.
 */
export async function createSampleWorkspace(): Promise<boolean> {
	const { settings } = useSettingsState();
	const existingIds = Object.keys(settings.value?.workspaces ?? {});
	const id = slugifyWorkspaceId('Family Hub', existingIds);

	const created = await addWorkspace({
		type: 'local',
		id,
		name: 'Family Hub',
		path: `/${id}`,
		description: 'Sample family productivity pipeline showcasing stages, stage agents, and task AI chats',
		select: false,
	});
	if (!created) {
		return false;
	}

	const seeded = await runner.run(async () => {
		const service = await getPipelineService();
		await service.importWorkspaceBundle(buildSampleWorkspaceBundle(), id);
		return true;
	});
	if (!seeded) {
		return false;
	}

	await selectWorkspace(id);
	return true;
}

/**
 * Exports a workspace's categories, agents, tasks, and chat histories as a formatted JSON string.
 */
export async function exportWorkspaceJson(workspaceId?: string): Promise<string | null> {
	const result = await runner.run(async () => {
		const service = await getPipelineService();
		const bundle = await service.exportWorkspaceBundle(workspaceId);
		return JSON.stringify(bundle, null, 2);
	});
	return result ?? null;
}

/**
 * Imports a portable workspace bundle JSON string into a new workspace and selects it.
 */
export async function importWorkspaceFromJson(
	jsonText: string,
): Promise<{ workspaceId: string; categoriesImported: number; instancesImported: number } | null> {
	const result = await runner.run(async () => {
		let parsed: unknown;
		try {
			parsed = JSON.parse(jsonText);
		} catch {
			throw new Error('Selected file is not valid JSON.');
		}
		const validation = workspaceBundleSchema.safeParse(parsed);
		if (!validation.success) {
			throw new Error('Selected file is not a valid Waypoint workspace export.');
		}
		const bundle = validation.data;
		const bundleName = bundle.workspace.name.trim() || 'Imported Workspace';
		const bundleDescription = bundle.workspace.description;

		const { settings } = useSettingsState();
		const existingIds = Object.keys(settings.value?.workspaces ?? {});
		const id = slugifyWorkspaceId(bundleName, existingIds);

		const created = await addWorkspace({
			type: 'local',
			id,
			name: bundleName,
			path: `/${id}`,
			description: bundleDescription,
			select: false,
		});
		if (!created) {
			throw new Error('Failed to register imported workspace.');
		}

		const service = await getPipelineService();
		const importResult = await service.importWorkspaceBundle(parsed, id);
		await selectWorkspace(id);
		return {
			workspaceId: id,
			categoriesImported: importResult.categoriesImported,
			instancesImported: importResult.instancesImported,
		};
	});
	return result ?? null;
}

/** Exposes reactive workspace selection state and management actions. */
export function useWorkspaceState() {
	const { settings } = useSettingsState();
	const activeWorkspace = computed<WorkspaceConfig | null>(() => {
		const id = activeWorkspaceId.value;
		if (!id || !settings.value) {
			return null;
		}
		return settings.value.workspaces[id] ?? null;
	});

	return {
		activeWorkspaceId: readonly(activeWorkspaceId),
		activeWorkspace,
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		initializeWorkspaceSelection,
		selectWorkspace,
		addWorkspace,
		createBrowserWorkspace,
		createSampleWorkspace,
		exportWorkspaceJson,
		importWorkspaceFromJson,
		updateWorkspace,
		removeWorkspace,
		openWorkspaceFolder,
	};
}
