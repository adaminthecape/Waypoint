import type {
	CategorizedNavItem,
	CategorizedSearchItem,
} from '@/components/ui/categorizedNav.js';

export type AppSettingsCategoryId =
	| 'workspaces'
	| 'ai'
	| 'speech'
	| 'lan-transfer'
	| 'theme'
	| 'config';

/** Top-level categories for the App Settings navigation container. */
export const APP_SETTINGS_CATEGORIES: readonly CategorizedNavItem[] = [
	{
		id: 'workspaces',
		label: 'Workspaces',
		description: 'Manage registered local workspace folders and active workspace selection.',
		icon: 'folder',
		keywords: ['workspace', 'folder', 'directory', 'project', 'path'],
	},
	{
		id: 'ai',
		label: 'AI & Integrations',
		description: 'Configure AI providers, API keys, models, and inspect the AI job queue.',
		icon: 'plug',
		keywords: ['ai', 'integration', 'openai', 'model', 'api key', 'queue', 'provider'],
	},
	{
		id: 'speech',
		label: 'Speech & Voice',
		description: 'Enable voice dictation, select Whisper STT models, and test microphone input.',
		icon: 'mic',
		keywords: ['speech', 'voice', 'stt', 'dictation', 'whisper', 'microphone', 'audio'],
	},
	{
		id: 'lan-transfer',
		label: 'LAN Transfer',
		description: 'Configure local network peer discovery and transfer settings.',
		icon: 'wifi',
		keywords: ['lan', 'transfer', 'network', 'sync', 'peer', 'wifi', 'port'],
	},
	{
		id: 'theme',
		label: 'Theme & Appearance',
		description: 'Customize presets, colours, border radius, typography, and spacing.',
		icon: 'palette',
		keywords: ['theme', 'color', 'colour', 'dark', 'light', 'font', 'radius', 'padding', 'style'],
	},
	{
		id: 'config',
		label: 'Settings File',
		description: 'Inspect the resolved settings.json summary and raw configuration.',
		icon: 'file',
		keywords: ['settings.json', 'config', 'raw', 'json', 'debug', 'summary'],
	},
];

/** Granular searchable options mapped to their parent App Settings category. */
export const APP_SETTINGS_SEARCH_ITEMS: readonly CategorizedSearchItem[] = [
	{
		id: 'workspace-list',
		categoryId: 'workspaces',
		label: 'Registered Workspaces',
		description: 'Switch active workspace, open workspace settings, or remove a workspace.',
		keywords: ['switch', 'active', 'remove', 'configure'],
	},
	{
		id: 'add-workspace',
		categoryId: 'workspaces',
		label: 'Add Workspace',
		description: 'Register a new local folder as a workspace.',
		keywords: ['create', 'new', 'folder', 'path', 'register'],
	},
	{
		id: 'integration-list',
		categoryId: 'ai',
		label: 'AI Integrations',
		description: 'Select, edit, or remove configured AI providers and API keys.',
		keywords: ['provider', 'api key', 'secret', 'base url', 'model', 'thinking'],
	},
	{
		id: 'add-integration',
		categoryId: 'ai',
		label: 'Add AI Integration',
		description: 'Connect a new OpenAI-compatible AI provider.',
		keywords: ['new', 'add', 'provider', 'endpoint'],
	},
	{
		id: 'ai-queue',
		categoryId: 'ai',
		label: 'AI Queue',
		description: 'View stage agent jobs queued, running, or failed across categories.',
		keywords: ['jobs', 'running', 'failed', 'queue'],
	},
	{
		id: 'stt-toggle',
		categoryId: 'speech',
		label: 'Voice Dictation (STT)',
		description: 'Enable or disable speech-to-text dictation and manage Whisper models.',
		keywords: ['speech', 'microphone', 'record', 'transcribe', 'model', 'folder'],
	},
	{
		id: 'lan-transfer',
		categoryId: 'lan-transfer',
		label: 'LAN Transfer Settings',
		description: 'Enable local network workspace transfer and device pairing.',
		keywords: ['lan', 'sync', 'device', 'pair', 'server'],
	},
	{
		id: 'theme-presets',
		categoryId: 'theme',
		label: 'Theme Presets',
		description: 'Choose from built-in light and dark colour presets.',
		keywords: ['preset', 'dark', 'light', 'palette'],
	},
	{
		id: 'theme-colors',
		categoryId: 'theme',
		label: 'Custom Colours',
		description: 'Override background, surface, text, border, and accent colours.',
		keywords: ['color', 'colour', 'accent', 'background', 'border', 'override'],
	},
	{
		id: 'theme-style',
		categoryId: 'theme',
		label: 'Border Radius, Font & Spacing',
		description: 'Adjust corner roundness, font family, base font size, and padding.',
		keywords: ['radius', 'font', 'size', 'typography', 'padding', 'spacing', 'density'],
	},
	{
		id: 'saved-themes',
		categoryId: 'theme',
		label: 'Saved Custom Themes',
		description: 'Save your current theme configuration and switch back to it later.',
		keywords: ['save', 'custom', 'theme', 'preset', 'export'],
	},
	{
		id: 'settings-summary',
		categoryId: 'config',
		label: 'App Settings File & Raw JSON',
		description: 'View current data/settings.json values and raw JSON.',
		keywords: ['json', 'file', 'summary', 'inspect'],
	},
];
