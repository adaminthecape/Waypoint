import { computed, ref, readonly } from 'vue';
import { isCloudWorkspace } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { StageAgent } from '@core/llm/types.js';
import { getCoreApp } from '@/services/tauriApp.js';
import { openCategoryFolder as openFolderInPlatformExplorer } from '@tauri/platform.js';
import { createAsyncRunner } from '@/state/asyncState.js';
import { refreshCategories } from '@/state/categoryState.js';
import { loadWorkspaceCategories } from '@/state/sidebarState.js';
import { useSettingsState } from '@/state/settingsState.js';

export interface CategoryAgentEntry {
	/** Stage name or 'chat' (matches the agent's filename without .md). */
	target: string;
	agent: StageAgent;
}

const metadata = ref<CategoryMetadata | null>(null);
const template = ref('');
const agents = ref<CategoryAgentEntry[]>([]);
const data = ref<Record<string, unknown>>({});
const reminderCount = ref(0);

const saving = ref(false);
const savingTemplate = ref(false);
const savedTemplate = ref(false);
const savingAgent = ref(false);
const savingData = ref(false);
const clearingReminders = ref(false);
const removing = ref(false);
const saved = ref(false);
const runner = createAsyncRunner();

async function loadAgentsList(wid: string, cid: string): Promise<CategoryAgentEntry[]> {
	const app = await getCoreApp();
	const names = await app.agents().listAgents(wid, cid);
	const loaded = await Promise.all(
		names.map(async (target) => {
			const agent = await app.agents().loadAgent(wid, cid, target);
			return agent ? { target, agent } : null;
		}),
	);
	return loaded.filter((entry): entry is CategoryAgentEntry => entry !== null);
}

/** Loads metadata, template, agents, data, and reminder count for a category. */
export async function loadCategorySettings(wid: string, cid: string): Promise<CategoryMetadata | null> {
	saved.value = false;
	savedTemplate.value = false;
	const result = await runner.run(async () => {
		const app = await getCoreApp();
		const [loadedMeta, loadedTemplate, loadedAgents, loadedData, loadedReminders] =
			await Promise.all([
				app.categories().loadCategoryMetadata(wid, cid),
				app.categories().loadCategoryTemplate(wid, cid),
				loadAgentsList(wid, cid),
				app.categories().loadCategoryData(wid, cid),
				app.reminders().listCategoryReminders(wid, cid),
			]);
		metadata.value = loadedMeta;
		template.value = loadedTemplate;
		agents.value = loadedAgents;
		data.value = loadedData;
		reminderCount.value = loadedReminders.length;
		return loadedMeta;
	});
	return result ?? null;
}

/** Saves updated category metadata and refreshes category lists. */
export async function saveCategorySettings(
	wid: string,
	cid: string,
	next: Partial<CategoryMetadata>,
): Promise<boolean> {
	saving.value = true;
	saved.value = false;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			const updated = await app.categories().saveCategoryMetadata(wid, cid, next);
			metadata.value = updated;
			return true;
		});
		if (ok) {
			saved.value = true;
			await Promise.all([refreshCategories(), loadWorkspaceCategories(wid)]);
		}
		return ok ?? false;
	} finally {
		saving.value = false;
	}
}

/** Saves the category Markdown template. */
export async function saveCategoryTemplate(
	wid: string,
	cid: string,
	nextTemplate: string,
): Promise<boolean> {
	savingTemplate.value = true;
	savedTemplate.value = false;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().saveCategoryTemplate(wid, cid, nextTemplate);
			template.value = nextTemplate;
			return true;
		});
		if (ok) {
			savedTemplate.value = true;
		}
		return ok ?? false;
	} finally {
		savingTemplate.value = false;
	}
}

/** Clears the category Markdown template. */
export async function clearCategoryTemplate(wid: string, cid: string): Promise<boolean> {
	savingTemplate.value = true;
	savedTemplate.value = false;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().removeCategoryTemplate(wid, cid);
			template.value = '';
			return true;
		});
		if (ok) {
			savedTemplate.value = true;
		}
		return ok ?? false;
	} finally {
		savingTemplate.value = false;
	}
}

/** Creates or updates a category agent under its stage/'chat' target filename. */
export async function saveCategoryAgent(
	wid: string,
	cid: string,
	target: string,
	agent: StageAgent,
): Promise<boolean> {
	savingAgent.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.agents().updateAgent(wid, cid, agent, target);
			agents.value = await loadAgentsList(wid, cid);
			return true;
		});
		return ok ?? false;
	} finally {
		savingAgent.value = false;
	}
}

/** Removes a category agent and refreshes the agent list. */
export async function removeCategoryAgent(
	wid: string,
	cid: string,
	agentName: string,
): Promise<boolean> {
	savingAgent.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.agents().removeAgent(wid, cid, agentName);
			agents.value = await loadAgentsList(wid, cid);
			return true;
		});
		return ok ?? false;
	} finally {
		savingAgent.value = false;
	}
}

/** Sets a key-value entry in category data.json. */
export async function setCategoryDataEntry(
	wid: string,
	cid: string,
	key: string,
	value: string,
): Promise<boolean> {
	savingData.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().saveCategoryData(wid, cid, key, value);
			data.value = await app.categories().loadCategoryData(wid, cid);
			return true;
		});
		return ok ?? false;
	} finally {
		savingData.value = false;
	}
}

/** Removes a single key from category data.json. */
export async function removeCategoryDataKey(
	wid: string,
	cid: string,
	key: string,
): Promise<boolean> {
	savingData.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().removeCategoryDataKey(wid, cid, key);
			data.value = await app.categories().loadCategoryData(wid, cid);
			return true;
		});
		return ok ?? false;
	} finally {
		savingData.value = false;
	}
}

/** Clears all entries from category data.json. */
export async function clearCategoryData(wid: string, cid: string): Promise<boolean> {
	savingData.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().removeCategoryData(wid, cid);
			data.value = {};
			return true;
		});
		return ok ?? false;
	} finally {
		savingData.value = false;
	}
}

/** Clears all reminders in the category. */
export async function clearCategoryReminders(wid: string, cid: string): Promise<boolean> {
	clearingReminders.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.reminders().removeCategoryReminders(wid, cid);
			reminderCount.value = 0;
			return true;
		});
		return ok ?? false;
	} finally {
		clearingReminders.value = false;
	}
}

/** Removes a category from the workspace and refreshes category lists. */
export async function deleteCategory(wid: string, cid: string): Promise<boolean> {
	removing.value = true;
	try {
		const ok = await runner.run(async () => {
			const app = await getCoreApp();
			await app.categories().removeCategory(wid, cid);
			metadata.value = null;
			return true;
		});
		if (ok) {
			await Promise.all([refreshCategories(), loadWorkspaceCategories(wid)]);
		}
		return ok ?? false;
	} finally {
		removing.value = false;
	}
}

/** Opens the category's folder in the platform's File Explorer. */
export async function openCategoryFolder(wid: string, cid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const ws = settings.value?.workspaces[wid];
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
		await openFolderInPlatformExplorer(wsPath, cid);
		return true;
	});
	return ok ?? false;
}

/** Exposes reactive category settings state and actions. */
export function useCategorySettingsState() {
	return {
		metadata: readonly(metadata),
		template: readonly(template),
		agents: readonly(agents),
		data: readonly(data),
		reminderCount: readonly(reminderCount),
		loading: computed(() => runner.status.loading),
		saving: readonly(saving),
		savingTemplate: readonly(savingTemplate),
		savedTemplate: readonly(savedTemplate),
		savingAgent: readonly(savingAgent),
		savingData: readonly(savingData),
		clearingReminders: readonly(clearingReminders),
		removing: readonly(removing),
		saved: readonly(saved),
		error: computed(() => runner.status.error),
		loadCategorySettings,
		saveCategorySettings,
		saveCategoryTemplate,
		clearCategoryTemplate,
		saveCategoryAgent,
		removeCategoryAgent,
		setCategoryDataEntry,
		removeCategoryDataKey,
		clearCategoryData,
		clearCategoryReminders,
		deleteCategory,
		openCategoryFolder,
		clearCategoryError: runner.clearError,
	};
}
