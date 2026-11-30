import type { Stage } from '@core/pipeline/utils.js';

export interface DashboardCounts {
	inProgress: number;
	done: number;
	forgotten: number;
}

export interface ForgottenTask {
	id: string;
	categoryId: string;
	categoryTitle: string;
	title: string;
	reason: 'past-due' | 'stale';
	/** Human-readable label, e.g. "2 days overdue" or "No activity for 3 days". */
	detail: string;
}

export interface RecentlyDoneTask {
	id: string;
	categoryId: string;
	title: string;
	completedAt: string;
	encouragement: string;
}

export interface CategoryCardItem {
	id: string;
	title: string;
	inProgress: number;
	done: number;
	isMisc?: boolean;
	tasks: readonly { readonly id: string; readonly title: string; readonly stage: Stage }[];
}
