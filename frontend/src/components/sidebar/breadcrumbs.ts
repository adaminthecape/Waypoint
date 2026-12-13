import type { WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import type { AppIconName } from '@/services/icons.js';
import type {
	ActiveView,
	CategoryTarget,
	TaskTarget,
} from '@/state/navigationState.js';
import type { FocusTaskTarget } from '@/state/focusState.js';
import { categoryKey } from '@/state/sidebarState.js';

export interface BreadcrumbItem {
	id: string;
	label: string;
	icon: AppIconName;
	kind: 'workspace' | 'category' | 'task' | 'settings';
	clickable: boolean;
	active: boolean;
	collapsible?: boolean;
}

export interface BuildBreadcrumbsInput {
	activeView: ActiveView;
	activeWorkspaceId: string | null;
	activeCategoryTarget: CategoryTarget | null;
	activeTaskTarget: TaskTarget | null;
	settingsWorkspaceId: string | null;
	settingsCategoryTarget: CategoryTarget | null;
	focusTaskTarget?: FocusTaskTarget | null;
	workspaces: Record<string, WorkspaceConfig>;
	workspaceCategories: Record<string, readonly CategoryMetadata[]>;
	categoryInstances: Record<string, readonly InstanceSummary[]>;
}

function resolveWorkspaceLabel(
	workspaces: Record<string, WorkspaceConfig>,
	wid: string,
): string {
	return workspaces[wid]?.name ?? wid;
}

function resolveCategoryLabel(
	workspaceCategories: Record<string, readonly CategoryMetadata[]>,
	wid: string,
	cid: string,
): string {
	const match = workspaceCategories[wid]?.find((c) => (c.name ?? c.title) === cid);
	return match?.title ?? cid;
}

function resolveTaskLabel(
	categoryInstances: Record<string, readonly InstanceSummary[]>,
	wid: string,
	cid: string,
	tid: string,
): string {
	const match = categoryInstances[categoryKey(wid, cid)]?.find((inst) => inst.id === tid);
	return match?.title || tid;
}

/** Builds the ordered breadcrumb trail for the current navigation target. */
export function buildBreadcrumbs(input: BuildBreadcrumbsInput): BreadcrumbItem[] {
	const { activeView } = input;

	if (activeView === 'daily-buckets') {
		const rootLabel = input.activeWorkspaceId
			? resolveWorkspaceLabel(input.workspaces, input.activeWorkspaceId)
			: 'Workspace';
		return [
			{
				id: input.activeWorkspaceId ? `ws:${input.activeWorkspaceId}` : 'home',
				label: rootLabel,
				icon: 'workspace',
				kind: 'workspace',
				clickable: Boolean(input.activeWorkspaceId),
				active: false,
			},
			{
				id: 'daily-buckets',
				label: 'Daily Buckets',
				icon: 'category',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'completed-today') {
		const rootLabel = input.activeWorkspaceId
			? resolveWorkspaceLabel(input.workspaces, input.activeWorkspaceId)
			: 'Workspace';
		return [
			{
				id: input.activeWorkspaceId ? `ws:${input.activeWorkspaceId}` : 'home',
				label: rootLabel,
				icon: 'workspace',
				kind: 'workspace',
				clickable: Boolean(input.activeWorkspaceId),
				active: false,
			},
			{
				id: 'completed-today',
				label: 'Completed Today',
				icon: 'check',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'focus') {
		const focusContextLabel = input.focusTaskTarget
			? input.focusTaskTarget.title ||
				resolveTaskLabel(
					input.categoryInstances,
					input.focusTaskTarget.workspaceId,
					input.focusTaskTarget.categoryId,
					input.focusTaskTarget.taskId,
				)
			: 'Standalone';
		return [
			{
				id: 'focus-context',
				label: focusContextLabel,
				icon: input.focusTaskTarget ? 'task' : 'workspace',
				kind: 'task',
				clickable: false,
				active: false,
			},
			{
				id: 'focus',
				label: 'Focus Mode',
				icon: 'bullseye',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'voice-test') {
		return [
			{
				id: 'app-settings',
				label: 'App Settings',
				icon: 'cog',
				kind: 'settings',
				clickable: true,
				active: false,
			},
			{
				id: 'voice-test',
				label: 'Voice Model Test',
				icon: 'volume-high',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'settings') {
		return [
			{
				id: 'app-settings',
				label: 'App Settings',
				icon: 'cog',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'ai-queue') {
		return [
			{
				id: 'app-settings',
				label: 'App Settings',
				icon: 'cog',
				kind: 'settings',
				clickable: true,
				active: false,
			},
			{
				id: 'ai-queue',
				label: 'AI Queue',
				icon: 'plug',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'workspace-settings') {
		const wid = input.settingsWorkspaceId ?? input.activeWorkspaceId;
		const items: BreadcrumbItem[] = [];
		if (wid) {
			items.push({
				id: `ws:${wid}`,
				label: resolveWorkspaceLabel(input.workspaces, wid),
				icon: 'workspace',
				kind: 'workspace',
				clickable: true,
				active: false,
			});
		}
		items.push({
			id: 'workspace-settings',
			label: 'Workspace Settings',
			icon: 'cog',
			kind: 'settings',
			clickable: false,
			active: true,
		});
		return items;
	}

	if (activeView === 'category-settings' && input.settingsCategoryTarget) {
		const { workspaceId, categoryId } = input.settingsCategoryTarget;
		return [
			{
				id: `ws:${workspaceId}`,
				label: resolveWorkspaceLabel(input.workspaces, workspaceId),
				icon: 'workspace',
				kind: 'workspace',
				clickable: true,
				active: false,
				collapsible: true,
			},
			{
				id: `cat:${workspaceId}:${categoryId}`,
				label: resolveCategoryLabel(input.workspaceCategories, workspaceId, categoryId),
				icon: 'category',
				kind: 'category',
				clickable: true,
				active: false,
				collapsible: true,
			},
			{
				id: 'category-settings',
				label: 'Category Settings',
				icon: 'cog',
				kind: 'settings',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'category-overview' && input.activeCategoryTarget) {
		const { workspaceId, categoryId } = input.activeCategoryTarget;
		return [
			{
				id: `ws:${workspaceId}`,
				label: resolveWorkspaceLabel(input.workspaces, workspaceId),
				icon: 'workspace',
				kind: 'workspace',
				clickable: true,
				active: false,
				collapsible: true,
			},
			{
				id: `cat:${workspaceId}:${categoryId}`,
				label: resolveCategoryLabel(input.workspaceCategories, workspaceId, categoryId),
				icon: 'category',
				kind: 'category',
				clickable: false,
				active: true,
			},
		];
	}

	if (activeView === 'task-overview' && input.activeTaskTarget) {
		const { workspaceId, categoryId, taskId } = input.activeTaskTarget;
		return [
			{
				id: `ws:${workspaceId}`,
				label: resolveWorkspaceLabel(input.workspaces, workspaceId),
				icon: 'workspace',
				kind: 'workspace',
				clickable: true,
				active: false,
				collapsible: true,
			},
			{
				id: `cat:${workspaceId}:${categoryId}`,
				label: resolveCategoryLabel(input.workspaceCategories, workspaceId, categoryId),
				icon: 'category',
				kind: 'category',
				clickable: true,
				active: false,
				collapsible: true,
			},
			{
				id: `task:${taskId}`,
				label: resolveTaskLabel(input.categoryInstances, workspaceId, categoryId, taskId),
				icon: 'task',
				kind: 'task',
				clickable: false,
				active: true,
			},
		];
	}

	const wid = input.activeWorkspaceId;
	return [
		{
			id: wid ? `ws:${wid}` : 'dashboard',
			label: wid ? resolveWorkspaceLabel(input.workspaces, wid) : 'Workspaces',
			icon: 'workspace',
			kind: 'workspace',
			clickable: false,
			active: true,
		},
	];
}
