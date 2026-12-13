import { ref, readonly } from 'vue';
import type {
	CompletedTodayReport,
	DailyBucketsState,
	SparkEntry,
} from '@core/domain/CadenceService.js';
import type { EnergyBucket } from '@core/file-api/WorkspaceFileApi.js';
import type { Stage } from '@core/pipeline/utils.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { triggerCelebration } from '@/services/celebration.js';

const sparksOpen = ref(false);
const sparks = ref<SparkEntry[]>([]);
const sparksLoading = ref(false);
const sparksError = ref<string | null>(null);

const dailyBuckets = ref<DailyBucketsState | null>(null);
const dailyBucketsLoading = ref(false);
const dailyBucketsError = ref<string | null>(null);

const completedToday = ref<CompletedTodayReport | null>(null);
const completedTodayLoading = ref(false);
const completedTodayError = ref<string | null>(null);

export function useCadenceState() {
	return {
		sparksOpen: readonly(sparksOpen),
		sparks: readonly(sparks),
		sparksLoading: readonly(sparksLoading),
		sparksError: readonly(sparksError),
		dailyBuckets: readonly(dailyBuckets),
		dailyBucketsLoading: readonly(dailyBucketsLoading),
		dailyBucketsError: readonly(dailyBucketsError),
		completedToday: readonly(completedToday),
		completedTodayLoading: readonly(completedTodayLoading),
		completedTodayError: readonly(completedTodayError),
		openSparks,
		closeSparks,
		refreshSparks,
		isSpark,
		toggleSparkItem,
		completeSparkItem,
		logTaskRepeat,
		refreshDailyBuckets,
		addToBucket,
		removeFromBucket,
		carryOverYesterday,
		refreshCompletedToday,
	};
}

export async function openSparks(workspaceId?: string): Promise<void> {
	sparksOpen.value = true;
	await refreshSparks(workspaceId);
}

export function closeSparks(): void {
	sparksOpen.value = false;
}

export async function refreshSparks(workspaceId?: string): Promise<void> {
	sparksLoading.value = true;
	sparksError.value = null;
	try {
		const service = await getPipelineService();
		sparks.value = await service.getSparks(workspaceId);
	} catch (err) {
		sparksError.value = err instanceof Error ? err.message : String(err);
	} finally {
		sparksLoading.value = false;
	}
}

export async function isSpark(
	workspaceId: string,
	category: string,
	id: string,
): Promise<boolean> {
	const service = await getPipelineService();
	return service.isSpark({ workspaceId, category, id });
}

export async function toggleSparkItem(
	workspaceId: string,
	category: string,
	id: string,
	currentlySpark: boolean,
): Promise<boolean> {
	const service = await getPipelineService();
	if (currentlySpark) {
		await service.removeFromSparks({ workspaceId, category, id });
	} else {
		await service.addToSparks({ workspaceId, category, id });
	}
	await refreshSparks(workspaceId);
	return !currentlySpark;
}

export async function completeSparkItem(
	workspaceId: string,
	item: SparkEntry,
): Promise<void> {
	sparksError.value = null;
	try {
		const service = await getPipelineService();
		await service.completeSpark({
			workspaceId,
			category: item.category,
			stage: item.instance.stage,
			id: item.id,
		});
		await Promise.all([
			refreshSparks(workspaceId),
			refreshCompletedToday(workspaceId),
			triggerCelebration(item.instance.title),
		]);
	} catch (err) {
		sparksError.value = err instanceof Error ? err.message : String(err);
	}
}

export async function logTaskRepeat(
	workspaceId: string,
	category: string,
	stage: Stage,
	id: string,
	title?: string,
): Promise<void> {
	const service = await getPipelineService();
	await service.logInstanceRepeat({ workspaceId, category, stage, id });
	await Promise.all([
		refreshCompletedToday(workspaceId),
		triggerCelebration(title),
	]);
}

export async function refreshDailyBuckets(workspaceId?: string, date?: string): Promise<void> {
	dailyBucketsLoading.value = true;
	dailyBucketsError.value = null;
	try {
		const service = await getPipelineService();
		dailyBuckets.value = await service.getDailyBuckets({ workspaceId, date });
	} catch (err) {
		dailyBucketsError.value = err instanceof Error ? err.message : String(err);
	} finally {
		dailyBucketsLoading.value = false;
	}
}

export async function addToBucket(
	workspaceId: string,
	bucket: EnergyBucket,
	category: string,
	id: string,
): Promise<void> {
	const service = await getPipelineService();
	await service.addToDailyBucket({ workspaceId, bucket, category, id });
	await refreshDailyBuckets(workspaceId);
}

export async function removeFromBucket(
	workspaceId: string,
	category: string,
	id: string,
): Promise<void> {
	const service = await getPipelineService();
	await service.removeFromDailyBucket({ workspaceId, category, id });
	await refreshDailyBuckets(workspaceId);
}

export async function carryOverYesterday(workspaceId: string): Promise<number> {
	const service = await getPipelineService();
	const count = await service.carryOverPreviousDayBuckets({ workspaceId });
	await refreshDailyBuckets(workspaceId);
	return count;
}

export async function refreshCompletedToday(workspaceId?: string, date?: string): Promise<void> {
	completedTodayLoading.value = true;
	completedTodayError.value = null;
	try {
		const service = await getPipelineService();
		completedToday.value = await service.getCompletedToday({ workspaceId, date });
	} catch (err) {
		completedTodayError.value = err instanceof Error ? err.message : String(err);
	} finally {
		completedTodayLoading.value = false;
	}
}
