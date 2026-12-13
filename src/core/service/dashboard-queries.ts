import type { CategoryOverviewData, WorkspaceDashboardData } from '../../types.js';
import type { App } from '../domain/AppService.js';
import type { CategoryMetadata } from '../file-api/CategoryFileApi.js';
import { INSTANCE_ID_PATTERN } from '../pipeline/instances/document-helpers.js';
import { InstanceDocument } from '../pipeline/instances/instance-document.js';
import type { InstanceListing } from '../pipeline/instances/types.js';
import { assertCategoryName, resolveCategoryStagesWithRepeatable } from '../pipeline/utils.js';

async function readCategoryInstances(
	app: App,
	wid: string,
	cid: string,
	metadata: CategoryMetadata | null,
): Promise<InstanceListing[]> {
	const stages = resolveCategoryStagesWithRepeatable(metadata);
	const instanceApi = app.data().instance(wid, cid);
	const [stageEntries, queueFile] = await Promise.all([
		Promise.all(
			stages.map(async (stage) => ({
				stage,
				ids: (await instanceApi.listInstances(stage)).filter((id) => INSTANCE_ID_PATTERN.test(id)),
			})),
		),
		app.categories().loadAiQueue(wid, cid),
	]);
	const activeIds = new Set(
		queueFile.jobs.filter((job) => job.status !== 'failed').map((job) => job.instanceId),
	);
	return Promise.all(
		stageEntries.flatMap(({ stage, ids }) =>
			ids.map(async (id): Promise<InstanceListing> => {
				const text = (await instanceApi.readInstance({ stage, id })) ?? '';
				const doc = new InstanceDocument({ id, category: cid, stage }, text);
				const summary = instanceApi.toInstanceSummary({ id, category: cid, stage }, doc);
				return {
					...summary,
					running: activeIds.has(id),
				};
			}),
		),
	);
}

function compareInstances(a: InstanceListing, b: InstanceListing): number {
	return a.category.localeCompare(b.category) || a.id.localeCompare(b.id);
}

/**
 * Loads all valid category metadata and instance listings (including queue `running` state)
 * for a workspace in a single pass.
 */
export async function buildWorkspaceDashboard(
	app: App,
	wid: string,
): Promise<WorkspaceDashboardData> {
	const categoryNames = await app.data().workspace(wid).listCategories();
	const perCategory = await Promise.all(
		categoryNames.map(async (cid) => {
			const meta = await app.data().category(wid, cid).loadMetadata();
			const instances = await readCategoryInstances(app, wid, cid, meta);
			return {
				meta: meta?.title ? meta : null,
				instances,
			};
		}),
	);
	const categories = perCategory
		.map((entry) => entry.meta)
		.filter((meta): meta is CategoryMetadata => meta !== null);
	const instances = perCategory.flatMap((entry) => entry.instances).sort(compareInstances);
	return { categories, instances };
}

/**
 * Loads category metadata and instance listings (including queue `running` state)
 * for a single category in a single pass.
 */
export async function buildCategoryOverview(
	app: App,
	wid: string,
	cid: string,
): Promise<CategoryOverviewData> {
	assertCategoryName(cid);
	const metadata = await app.categories().loadCategoryMetadata(wid, cid);
	const instances = (await readCategoryInstances(app, wid, cid, metadata)).sort(compareInstances);
	return { metadata, instances };
}
