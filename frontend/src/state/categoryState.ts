import { computed, ref, readonly } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { CategoryDocuments } from '@core/pipeline/types.js';
import { getCoreApp } from '@/services/tauriApp.js';
import { createAsyncRunner } from '@/state/asyncState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

const categories = ref<CategoryMetadata[]>([]);
const runner = createAsyncRunner();

export interface NewCategoryInput {
	name: string;
	title: string;
	template?: string;
}

/** Reloads categories for the currently active workspace. */
export async function refreshCategories(): Promise<void> {
	const { activeWorkspaceId } = useWorkspaceState();
	const wid = activeWorkspaceId.value;
	if (!wid) {
		categories.value = [];
		return;
	}
	await runner.run(async () => {
		const app = await getCoreApp();
		categories.value = await app.listCategories(wid);
	});
}

/** Creates a category in the active workspace and refreshes the category list. */
export async function addCategory(
	cid: string,
	documents?: Partial<CategoryDocuments>,
): Promise<boolean> {
	const { activeWorkspaceId } = useWorkspaceState();
	const wid = activeWorkspaceId.value;
	if (!wid) {
		runner.setError('No active workspace selected.');
		return false;
	}
	const ok = await runner.run(async () => {
		const app = await getCoreApp();
		await app.addCategory(wid, cid, documents);
		categories.value = await app.listCategories(wid);
		return true;
	});
	return ok ?? false;
}

/** Creates and validates a new category in the active workspace, then refreshes the category list. */
export async function createCategory(input: NewCategoryInput): Promise<boolean> {
	const { activeWorkspaceId } = useWorkspaceState();
	const wid = activeWorkspaceId.value;
	if (!wid) {
		runner.setError('No active workspace selected.');
		return false;
	}
	const ok = await runner.run(async () => {
		const app = await getCoreApp();
		await app
			.categories()
			.createCategory(wid, input.name.trim(), input.title.trim(), input.template ?? '');
		categories.value = await app.listCategories(wid);
		return true;
	});
	return ok ?? false;
}

/** Exposes reactive category list and category actions for the active workspace. */
export function useCategoryState() {
	return {
		categories: readonly(categories),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		refreshCategories,
		addCategory,
		createCategory,
		clearError: runner.clearError,
	};
}
