export interface ThemeColors {
	background: string;
	surface: string;
	text: string;
	heading: string;
	border: string;
	accent: string;
	hover: string;
}

export type ThemeColorKey = keyof ThemeColors;

export interface ThemeConfig {
	name: string;
	colors?: Partial<ThemeColors>;
}

export interface ThemePreset {
	name: string;
	label: string;
	scheme: 'light' | 'dark';
	colors: ThemeColors;
}

export interface ResolvedTheme {
	name: string;
	scheme: 'light' | 'dark';
	colors: ThemeColors;
	accentBorder: string;
}

export const DEFAULT_THEME_NAME = 'dark';

export const THEME_COLOR_LABELS: Record<ThemeColorKey, { label: string; description: string }> = {
	background: { label: 'Background', description: 'Main app canvas background' },
	surface: { label: 'Surface', description: 'Code blocks and secondary panels' },
	text: { label: 'Text', description: 'Primary body and muted text' },
	heading: { label: 'Heading', description: 'Headings and high-contrast labels' },
	border: { label: 'Border', description: 'Dividers, card outlines, and inputs' },
	accent: { label: 'Accent', description: 'Primary highlight and interactive focus' },
	hover: { label: 'Hover / Active', description: 'Tinted background for active & hovered items' },
};

export const THEME_PRESETS: Record<string, ThemePreset> = {
	light: {
		name: 'light',
		label: 'Default Light',
		scheme: 'light',
		colors: {
			background: '#ffffff',
			surface: '#f4f3ec',
			text: '#6b6375',
			heading: '#08060d',
			border: '#e5e4e7',
			accent: '#aa3bff',
			hover: '#f4e8ff',
		},
	},
	dark: {
		name: 'dark',
		label: 'Default Dark',
		scheme: 'dark',
		colors: {
			background: '#16171d',
			surface: '#1f2028',
			text: '#9ca3af',
			heading: '#f3f4f6',
			border: '#2e303a',
			accent: '#c084fc',
			hover: '#2d223b',
		},
	},
	midnight: {
		name: 'midnight',
		label: 'Midnight Blue',
		scheme: 'dark',
		colors: {
			background: '#0f172a',
			surface: '#1e293b',
			text: '#94a3b8',
			heading: '#f8fafc',
			border: '#334155',
			accent: '#38bdf8',
			hover: '#172e47',
		},
	},
	forest: {
		name: 'forest',
		label: 'Forest',
		scheme: 'dark',
		colors: {
			background: '#111a16',
			surface: '#1a2721',
			text: '#9eb3a8',
			heading: '#ecf5f0',
			border: '#2a3d34',
			accent: '#34d399',
			hover: '#1a3329',
		},
	},
	sand: {
		name: 'sand',
		label: 'Warm Sand',
		scheme: 'light',
		colors: {
			background: '#fbf8f3',
			surface: '#f2ece1',
			text: '#6b6257',
			heading: '#26211b',
			border: '#e3dacb',
			accent: '#d97706',
			hover: '#faecd8',
		},
	},
};

function hexToRgba(hex: string, alpha: number): string | null {
	const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
	if (!match) {
		return null;
	}
	const intVal = Number.parseInt(match[1], 16);
	const r = (intVal >> 16) & 255;
	const g = (intVal >> 8) & 255;
	const b = intVal & 255;
	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Resolves a stored ThemeConfig into a complete colour palette by merging
 * the selected preset's defaults with any per-colour user overrides.
 */
export function resolveTheme(config?: ThemeConfig): ResolvedTheme {
	const preset =
		(config?.name ? THEME_PRESETS[config.name] : undefined) ??
		THEME_PRESETS[DEFAULT_THEME_NAME];

	const overrides = config?.colors ?? {};
	const colors: ThemeColors = {
		background: overrides.background ?? preset.colors.background,
		surface: overrides.surface ?? preset.colors.surface,
		text: overrides.text ?? preset.colors.text,
		heading: overrides.heading ?? preset.colors.heading,
		border: overrides.border ?? preset.colors.border,
		accent: overrides.accent ?? preset.colors.accent,
		hover: overrides.hover ?? preset.colors.hover,
	};

	const accentBorder = hexToRgba(colors.accent, 0.5) ?? colors.accent;

	return {
		name: preset.name,
		scheme: preset.scheme,
		colors,
		accentBorder,
	};
}
