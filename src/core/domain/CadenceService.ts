import { AppDataManager } from '../files/AppDataManager.js';
import {
	DailyBucketsDay,
	DailyBucketsFile,
	DailyBucketTaskRef,
	EnergyBucket,
	SparksFile,
} from '../file-api/WorkspaceFileApi.js';
import { InstanceDocument } from '../pipeline/instances/instance-document.js';
import { InstanceSummary } from '../pipeline/instances/types.js';
import { REPEATABLE_STAGE, resolveCategoryStagesWithRepeatable } from '../pipeline/utils.js';
import { localTimestamp } from '../utils/time.js';

export interface SparkEntry {
	category: string;
	id: string;
	addedAt: string;
	instance: InstanceSummary;
}

export interface DailyBucketTask {
	category: string;
	id: string;
	addedAt: string;
	instance: InstanceSummary;
}

export interface DailyBucketsState {
	date: string;
	high: DailyBucketTask[];
	medium: DailyBucketTask[];
	low: DailyBucketTask[];
	hasPreviousDay: boolean;
	previousDate: string | null;
}

export interface CompletedWinEntry {
	id: string;
	category: string;
	title: string;
	stage: string;
	timestamp: string;
	kind: 'completed' | 'repeat';
	repeatNumber?: number;
	fromSparks: boolean;
	bucket?: EnergyBucket;
}

export interface CompletedTodayReport {
	date: string;
	totalWins: number;
	repeatCount: number;
	sparkWins: number;
	byBucket: Record<EnergyBucket, number>;
	wins: CompletedWinEntry[];
}

const AUDIT_FILE_PATH_PATTERN = /^categories\/([^/]+)\/inbox\/([^/]+)\/([^/]+)\.md$/;
const REPEAT_AUDIT_NOTE_PATTERN = /^repeat \[(\d+)\]: completed/;

function emptyDay(): DailyBucketsDay {
	return { high: [], medium: [], low: [] };
}

export function todayDateString(now: Date = new Date()): string {
	return localTimestamp(now).slice(0, 10);
}

/**
 * Domain service for Cadence workspace features: Sparks (quick-hit tasks),
 * Daily Buckets (energy-sorted daily planning), and Completed Today (daily wins).
 */
export class CadenceService {
	private adm: AppDataManager;

	constructor(adm: AppDataManager) {
		this.adm = adm;
	}

	private async resolveInstanceSummary(
		wid: string,
		category: string,
		id: string,
	): Promise<InstanceSummary | null> {
		const instanceApi = this.adm.instance(wid, category);
		const catMeta = await this.adm.category(wid, category).loadMetadata();
		const stages = resolveCategoryStagesWithRepeatable(catMeta);
		for (const stage of stages) {
			const text = await instanceApi.readInstance({ stage, id });
			if (text !== undefined) {
				const doc = new InstanceDocument({ id, category, stage }, text);
				return instanceApi.toInstanceSummary({ id, category, stage }, doc);
			}
		}
		return null;
	}

	// -------------------------------------------------------------------------
	// Sparks
	// -------------------------------------------------------------------------

	async getSparks(wid: string): Promise<SparkEntry[]> {
		const ws = this.adm.workspace(wid);
		const sparks = await ws.readSparks();
		const entries: SparkEntry[] = [];
		const validItems = [];
		let changed = false;

		for (const item of sparks.items) {
			const summary = await this.resolveInstanceSummary(wid, item.category, item.id);
			if (!summary || summary.stage === 'archived' || summary.stage === 'completed') {
				changed = true;
				continue;
			}
			validItems.push(item);
			entries.push({
				category: item.category,
				id: item.id,
				addedAt: item.addedAt,
				instance: summary,
			});
		}

		if (changed) {
			await ws.writeSparks({ items: validItems });
		}
		return entries;
	}

	async isSpark(wid: string, category: string, id: string): Promise<boolean> {
		const sparks = await this.adm.workspace(wid).readSparks();
		return sparks.items.some((item) => item.category === category && item.id === id);
	}

	async addToSparks(wid: string, category: string, id: string): Promise<SparksFile> {
		const ws = this.adm.workspace(wid);
		const sparks = await ws.readSparks();
		if (sparks.items.some((item) => item.category === category && item.id === id)) {
			return sparks;
		}
		const updated: SparksFile = {
			items: [...sparks.items, { category, id, addedAt: localTimestamp() }],
		};
		await ws.writeSparks(updated);
		return updated;
	}

	async removeFromSparks(wid: string, category: string, id: string): Promise<SparksFile> {
		const ws = this.adm.workspace(wid);
		const sparks = await ws.readSparks();
		const nextItems = sparks.items.filter((item) => !(item.category === category && item.id === id));
		if (nextItems.length === sparks.items.length) {
			return sparks;
		}
		const updated: SparksFile = { items: nextItems };
		await ws.writeSparks(updated);
		return updated;
	}

	// -------------------------------------------------------------------------
	// Daily Buckets
	// -------------------------------------------------------------------------

	private findPreviousDayWithTasks(store: DailyBucketsFile, currentDate: string): string | null {
		const candidates = Object.keys(store.days)
			.filter((d) => d < currentDate)
			.sort((a, b) => b.localeCompare(a));
		for (const date of candidates) {
			const day = store.days[date];
			if (day && (day.high.length > 0 || day.medium.length > 0 || day.low.length > 0)) {
				return date;
			}
		}
		return null;
	}

	async getDailyBuckets(wid: string, date: string = todayDateString()): Promise<DailyBucketsState> {
		const store = await this.adm.workspace(wid).readDailyBuckets();
		const day = store.days[date] ?? emptyDay();
		const previousDate = this.findPreviousDayWithTasks(store, date);

		const resolveBucket = async (refs: DailyBucketTaskRef[]): Promise<DailyBucketTask[]> => {
			const resolved = await Promise.all(
				refs.map(async (ref): Promise<DailyBucketTask | null> => {
					const summary = await this.resolveInstanceSummary(wid, ref.category, ref.id);
					if (!summary) {
						return null;
					}
					return {
						category: ref.category,
						id: ref.id,
						addedAt: ref.addedAt,
						instance: summary,
					};
				}),
			);
			return resolved.filter((entry): entry is DailyBucketTask => entry !== null);
		};

		const [high, medium, low] = await Promise.all([
			resolveBucket(day.high),
			resolveBucket(day.medium),
			resolveBucket(day.low),
		]);

		return {
			date,
			high,
			medium,
			low,
			hasPreviousDay: previousDate !== null,
			previousDate,
		};
	}

	async addToDailyBucket(
		wid: string,
		date: string,
		bucket: EnergyBucket,
		category: string,
		id: string,
	): Promise<void> {
		const ws = this.adm.workspace(wid);
		const store = await ws.readDailyBuckets();
		const day = store.days[date] ? { ...store.days[date] } : emptyDay();
		// Ensure task appears in at most one bucket per day.
		const filterOut = (list: DailyBucketTaskRef[]) =>
			list.filter((item) => !(item.category === category && item.id === id));
		day.high = filterOut(day.high);
		day.medium = filterOut(day.medium);
		day.low = filterOut(day.low);
		day[bucket] = [...day[bucket], { category, id, addedAt: localTimestamp() }];
		await ws.writeDailyBuckets({
			days: { ...store.days, [date]: day },
		});
	}

	async removeFromDailyBucket(
		wid: string,
		date: string,
		category: string,
		id: string,
	): Promise<void> {
		const ws = this.adm.workspace(wid);
		const store = await ws.readDailyBuckets();
		const existing = store.days[date];
		if (!existing) {
			return;
		}
		const filterOut = (list: DailyBucketTaskRef[]) =>
			list.filter((item) => !(item.category === category && item.id === id));
		const day: DailyBucketsDay = {
			high: filterOut(existing.high),
			medium: filterOut(existing.medium),
			low: filterOut(existing.low),
		};
		await ws.writeDailyBuckets({
			days: { ...store.days, [date]: day },
		});
	}

	async carryOverPreviousDayBuckets(wid: string, date: string = todayDateString()): Promise<number> {
		const ws = this.adm.workspace(wid);
		const store = await ws.readDailyBuckets();
		const prevDate = this.findPreviousDayWithTasks(store, date);
		if (!prevDate) {
			return 0;
		}
		const prevDay = store.days[prevDate];
		const todayDay = store.days[date] ? { ...store.days[date] } : emptyDay();
		const existingKeys = new Set(
			[...todayDay.high, ...todayDay.medium, ...todayDay.low].map((r) => `${r.category}:${r.id}`),
		);

		let added = 0;
		const buckets: EnergyBucket[] = ['high', 'medium', 'low'];
		for (const bucket of buckets) {
			const nextList = [...todayDay[bucket]];
			for (const ref of prevDay[bucket]) {
				const key = `${ref.category}:${ref.id}`;
				if (existingKeys.has(key)) {
					continue;
				}
				const summary = await this.resolveInstanceSummary(wid, ref.category, ref.id);
				if (!summary || summary.stage === 'completed' || summary.stage === 'archived') {
					continue;
				}
				existingKeys.add(key);
				nextList.push({ category: ref.category, id: ref.id, addedAt: localTimestamp() });
				added++;
			}
			todayDay[bucket] = nextList;
		}

		if (added > 0) {
			await ws.writeDailyBuckets({
				days: { ...store.days, [date]: todayDay },
			});
		}
		return added;
	}

	// -------------------------------------------------------------------------
	// Completed Today (Wins)
	// -------------------------------------------------------------------------

	async getCompletedToday(wid: string, date: string = todayDateString()): Promise<CompletedTodayReport> {
		const ws = this.adm.workspace(wid);
		const [auditLog, sparks, bucketsStore] = await Promise.all([
			ws.readAuditLog(),
			ws.readSparks(),
			ws.readDailyBuckets(),
		]);

		const sparkSet = new Set(sparks.items.map((item) => `${item.category}:${item.id}`));
		for (const record of auditLog) {
			if (record.ts.startsWith(date) && record.notes === 'spark win') {
				const pathMatch = AUDIT_FILE_PATH_PATTERN.exec(record.file_path);
				if (pathMatch) {
					sparkSet.add(`${pathMatch[1]}:${pathMatch[3]}`);
				}
			}
		}
		const bucketMap = new Map<string, EnergyBucket>();
		const todayBuckets = bucketsStore.days[date];
		if (todayBuckets) {
			for (const b of ['high', 'medium', 'low'] as const) {
				for (const ref of todayBuckets[b]) {
					bucketMap.set(`${ref.category}:${ref.id}`, b);
				}
			}
		}

		const wins: CompletedWinEntry[] = [];
		const summaryCache = new Map<string, InstanceSummary | null>();

		for (const record of auditLog) {
			if (!record.ts.startsWith(date)) {
				continue;
			}
			const pathMatch = AUDIT_FILE_PATH_PATTERN.exec(record.file_path);
			if (!pathMatch) {
				continue;
			}
			const [, category, stage, id] = pathMatch;
			const repeatMatch =
				stage === REPEATABLE_STAGE ? REPEAT_AUDIT_NOTE_PATTERN.exec(record.notes) : null;
			const isCompletionMove =
				record.stage === 'completed' && record.notes.includes('to=completed');
			const isSparkWin = record.notes === 'spark win';

			if (!repeatMatch && !isCompletionMove && !isSparkWin) {
				continue;
			}

			const key = `${category}:${id}`;
			let summary = summaryCache.get(key);
			if (summary === undefined) {
				summary = await this.resolveInstanceSummary(wid, category, id);
				summaryCache.set(key, summary);
			}

			wins.push({
				id,
				category,
				title: summary?.title || id,
				stage,
				timestamp: record.ts,
				kind: repeatMatch ? 'repeat' : 'completed',
				...(repeatMatch ? { repeatNumber: Number(repeatMatch[1]) } : {}),
				fromSparks: sparkSet.has(key) || stage === REPEATABLE_STAGE || isSparkWin,
				bucket: bucketMap.get(key),
			});
		}

		// Most recent wins first
		wins.sort((a, b) => b.timestamp.localeCompare(a.timestamp));

		const byBucket: Record<EnergyBucket, number> = { high: 0, medium: 0, low: 0 };
		let repeatCount = 0;
		let sparkWins = 0;
		for (const win of wins) {
			if (win.kind === 'repeat') repeatCount++;
			if (win.fromSparks) sparkWins++;
			if (win.bucket) byBucket[win.bucket]++;
		}

		return {
			date,
			totalWins: wins.length,
			repeatCount,
			sparkWins,
			byBucket,
			wins,
		};
	}
}
