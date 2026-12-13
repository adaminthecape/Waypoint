import type {
	CategorizedNavItem,
	CategorizedSearchItem,
} from '@/components/ui/categorizedNav.js';

export type AppSettingsCategoryId =
	| 'workspaces'
	| 'ai'
	| 'speech'
	| 'notifications'
	| 'theme'
	| 'advanced'
	| 'config';

/** Top-level categories for the App Settings navigation container. */
export const APP_SETTINGS_CATEGORIES: readonly CategorizedNavItem[] = [
	{
		id: 'workspaces',
		label: 'Workspaces',
		description: 'Manage registered local workspace folders and active workspace selection.',
		icon: 'workspace',
		keywords: ['workspace', 'folder', 'directory', 'project', 'path'],
	},
	{
		id: 'ai',
		label: 'AI Integrations',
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
		id: 'notifications',
		label: 'Notifications & Feedback',
		description: 'Control reminder notifications and celebration feedback (confetti, chime, voice).',
		icon: 'bell',
		keywords: ['notifications', 'reminders', 'alerts', 'tray', 'background', 'closed', 'confetti', 'chime', 'voice', 'celebration', 'sparks', 'cadence'],
	},
	{
		id: 'theme',
		label: 'Appearance',
		description: 'Customize presets, colours, border radius, typography, and spacing.',
		icon: 'palette',
		keywords: ['theme', 'color', 'colour', 'dark', 'light', 'font', 'radius', 'padding', 'style'],
	},
	{
		id: 'advanced',
		label: 'Advanced',
		description: 'Experimental and diagnostic tools for local models and runtime testing.',
		icon: 'assistant',
		keywords: ['advanced', 'experimental', 'voice', 'tts', 'kokoro', 'test', 'diagnostics'],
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
		id: 'notifications-enabled',
		categoryId: 'notifications',
		label: 'Enable Notifications',
		description: 'Globally turn reminder notifications on or off.',
		keywords: ['notifications', 'reminders', 'mute', 'disable', 'global'],
	},
	{
		id: 'notifications-fire-when-closed',
		categoryId: 'notifications',
		label: 'Fire Reminders When App Is Closed',
		description: 'Keep running in the system tray when closed so reminders still fire.',
		keywords: ['tray', 'background', 'closed', 'minimize', 'reminders'],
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
		id: 'persistent-sidebar',
		categoryId: 'theme',
		label: 'Persistent Desktop Sidebar',
		description: 'Keep the navigation sidebar docked open on wide screens instead of using the overlay drawer.',
		keywords: ['sidebar', 'drawer', 'navigation', 'persistent', 'desktop', 'mobile'],
	},
	{
		id: 'saved-themes',
		categoryId: 'theme',
		label: 'Saved Custom Themes',
		description: 'Save your current theme configuration and switch back to it later.',
		keywords: ['save', 'custom', 'theme', 'preset', 'export'],
	},
	{
		id: 'voice-model-test',
		categoryId: 'advanced',
		label: 'Voice Model Test',
		description: 'Test local browser neural TTS models (Kokoro-82M, MMS-TTS) and Web Speech voices.',
		keywords: ['voice', 'tts', 'kokoro', 'speech', 'audio', 'model', 'test', 'browser'],
	},
	{
		id: 'settings-summary',
		categoryId: 'config',
		label: 'App Settings File',
		description: 'View current settings summary.',
		keywords: ['settings', 'file', 'summary', 'inspect'],
	},
];

export interface AppSettingsPlatformOptions {
	isTauri: boolean;
	canOpenFolder: boolean;
	enabledCategories?: readonly AppSettingsCategoryId[];
}

/** Returns App Settings categories filtered and tailored for the active runtime. */
export function getAppSettingsCategories(
	options: AppSettingsPlatformOptions,
): readonly CategorizedNavItem[] {
	return APP_SETTINGS_CATEGORIES.filter((cat) => {
		if (options.enabledCategories && !options.enabledCategories.includes(cat.id as AppSettingsCategoryId)) {
			return false;
		}
		return options.isTauri || cat.id !== 'config';
	}).map(
		(cat) => {
			if (cat.id === 'workspaces' && !options.canOpenFolder) {
				return {
					...cat,
					description: 'Manage browser and cloud workspaces and active workspace selection.',
				};
			}
			if (cat.id === 'notifications' && !options.canOpenFolder) {
				return {
					...cat,
					description: 'Control global reminder notifications across all workspaces.',
				};
			}
			return cat;
		},
	);
}

/** Returns App Settings search items filtered for the active runtime. */
export function getAppSettingsSearchItems(
	options: AppSettingsPlatformOptions,
): readonly CategorizedSearchItem[] {
	return APP_SETTINGS_SEARCH_ITEMS.filter((item) => {
		if (
			options.enabledCategories &&
			!options.enabledCategories.includes(item.categoryId as AppSettingsCategoryId)
		) {
			return false;
		}
		if (!options.isTauri && item.categoryId === 'config') {
			return false;
		}
		if (!options.canOpenFolder && item.id === 'notifications-fire-when-closed') {
			return false;
		}
		return true;
	});
}
