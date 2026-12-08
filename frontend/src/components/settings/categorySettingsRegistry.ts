import type {
	CategorizedNavItem,
	CategorizedSearchItem,
} from '@/components/ui/categorizedNav.js';

export type CategorySettingsCategoryId =
	| 'general'
	| 'stages'
	| 'template'
	| 'agents'
	| 'data'
	| 'danger';

/** Top-level categories for the Category Settings navigation container. */
export const CATEGORY_SETTINGS_CATEGORIES: readonly CategorizedNavItem[] = [
	{
		id: 'general',
		label: 'General & Metadata',
		description: 'Edit category title, frequency, description, and starter content.',
		icon: 'edit',
		keywords: ['metadata', 'title', 'description', 'frequency', 'starter', 'content', 'general'],
	},
	{
		id: 'stages',
		label: 'Stages & Workflow',
		description: 'Configure lifecycle stages, allowed stage transitions, and sidebar visibility.',
		icon: 'task',
		keywords: ['stage', 'stages', 'workflow', 'transition', 'transitions', 'sidebar'],
	},
	{
		id: 'template',
		label: 'Template',
		description: 'Define the markdown template used when creating new tasks in this category.',
		icon: 'file',
		keywords: ['template', 'markdown', 'task', 'new'],
	},
	{
		id: 'agents',
		label: 'Agents',
		description: 'Configure per-stage AI agents, prompts, models, and allowed tools.',
		icon: 'assistant',
		keywords: ['agent', 'agents', 'ai', 'llm', 'prompt', 'tools', 'stage'],
	},
	{
		id: 'data',
		label: 'Category Data',
		description: 'Inspect and edit key-value data stored in this category.',
		icon: 'cog',
		keywords: ['data', 'json', 'key', 'value', 'storage'],
	},
	{
		id: 'danger',
		label: 'Danger Zone',
		description: 'Clear stored reminders or permanently delete this category.',
		icon: 'trash',
		keywords: ['danger', 'delete', 'remove', 'clear', 'reminders'],
	},
];

/** Granular searchable options mapped to their parent Category Settings category. */
export const CATEGORY_SETTINGS_SEARCH_ITEMS: readonly CategorizedSearchItem[] = [
	{
		id: 'category-title',
		categoryId: 'general',
		label: 'Category Title & ID',
		description: 'Set the display title and inspect the category identifier.',
		keywords: ['name', 'title', 'id', 'metadata'],
	},
	{
		id: 'category-frequency',
		categoryId: 'general',
		label: 'Frequency & Description',
		description: 'Specify optional cadence (daily, weekly, on-demand) and category description.',
		keywords: ['frequency', 'cadence', 'schedule', 'description', 'summary'],
	},
	{
		id: 'starter-content',
		categoryId: 'general',
		label: 'Starter Content',
		description: 'Pre-fill the Content box when clicking Add Task in this category.',
		keywords: ['starter', 'prefill', 'default', 'content', 'add task'],
	},
	{
		id: 'stages-list',
		categoryId: 'stages',
		label: 'Lifecycle Stages',
		description: 'Add, rename, reorder, or remove workflow stages for tasks.',
		keywords: ['stages', 'columns', 'pipeline', 'reorder', 'workflow'],
	},
	{
		id: 'stage-transitions',
		categoryId: 'stages',
		label: 'Stage Transitions',
		description: 'Restrict which target stages a task can move to from each stage.',
		keywords: ['transitions', 'rules', 'allowed', 'next', 'move'],
	},
	{
		id: 'sidebar-stages',
		categoryId: 'stages',
		label: 'Sidebar Stages',
		description: 'Choose which stages appear under this category in the navigation sidebar.',
		keywords: ['sidebar', 'navigation', 'filter', 'visible'],
	},
	{
		id: 'category-template',
		categoryId: 'template',
		label: 'Task Template',
		description: 'Edit or clear the markdown template applied to new tasks.',
		keywords: ['template', 'markdown', 'scaffold', 'clear'],
	},
	{
		id: 'category-agents',
		categoryId: 'agents',
		label: 'Stage & Chat Agents',
		description: 'Assign AI agents, system prompts, and tools to stages or chat.',
		keywords: ['agent', 'prompt', 'tool', 'model', 'automation', 'ai'],
	},
	{
		id: 'category-data',
		categoryId: 'data',
		label: 'Category Key-Value Data',
		description: 'Add, update, remove, or clear entries in category data.',
		keywords: ['data', 'key', 'value', 'entry', 'clear'],
	},
	{
		id: 'clear-reminders',
		categoryId: 'danger',
		label: 'Clear All Reminders',
		description: 'Remove all reminders stored in reminders.json for this category.',
		keywords: ['reminders', 'clear', 'purge', 'delete'],
	},
	{
		id: 'remove-category',
		categoryId: 'danger',
		label: 'Remove Category',
		description: 'Permanently delete this category folder, metadata, tasks, agents, and chat history.',
		keywords: ['delete', 'remove', 'destroy', 'folder'],
	},
];
