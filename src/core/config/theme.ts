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

export type ThemeRadiusPreset = 'none' | 'sm' | 'md' | 'lg' | 'xl';
export type ThemeFontFamily = 'system' | 'inter' | 'serif' | 'mono';
export type ThemeFontSize = 'sm' | 'md' | 'lg';
export type ThemeDensity = 'compact' | 'comfortable' | 'spacious';
export type ThemePaddingSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface ThemeRadiusScale {
	sm: string;
	md: string;
	lg: string;
	pill: string;
}

export interface ThemeSpacingScale {
	xs: string;
	sm: string;
	md: string;
	lg: string;
	xl: string;
}

export interface ThemeConfig {
	name: string;
	colors?: Partial<ThemeColors>;
	radius?: ThemeRadiusPreset;
	fontFamily?: ThemeFontFamily;
	fontSize?: ThemeFontSize;
	density?: ThemeDensity;
	padding?: ThemePaddingSize;
}

export interface SavedTheme {
	label: string;
	theme: ThemeConfig;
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
	radiusPreset: ThemeRadiusPreset;
	radius: ThemeRadiusScale;
	fontFamilyKey: ThemeFontFamily;
	fontFamily: string;
	fontSizeKey: ThemeFontSize;
	fontSize: string;
	densityKey: ThemeDensity;
	paddingKey: ThemePaddingSize;
	paddingBase: string;
	spacing: ThemeSpacingScale;
}

export const DEFAULT_THEME_NAME = 'dark';
export const DEFAULT_RADIUS_PRESET: ThemeRadiusPreset = 'md';
export const DEFAULT_FONT_FAMILY: ThemeFontFamily = 'system';
export const DEFAULT_FONT_SIZE: ThemeFontSize = 'md';
export const DEFAULT_DENSITY: ThemeDensity = 'comfortable';
export const DEFAULT_PADDING_SIZE: ThemePaddingSize = 'md';

export const THEME_RADIUS_OPTIONS: Record<
	ThemeRadiusPreset,
	{ label: string; scale: ThemeRadiusScale }
> = {
	none: { label: 'Sharp (0px)', scale: { sm: '0px', md: '0px', lg: '0px', pill: '0px' } },
	sm: { label: 'Subtle', scale: { sm: '2px', md: '4px', lg: '6px', pill: '9999px' } },
	md: { label: 'Default', scale: { sm: '4px', md: '8px', lg: '12px', pill: '9999px' } },
	lg: { label: 'Rounded', scale: { sm: '6px', md: '12px', lg: '16px', pill: '9999px' } },
	xl: { label: 'Pill / Soft', scale: { sm: '10px', md: '16px', lg: '22px', pill: '9999px' } },
};

export const THEME_FONT_OPTIONS: Record<
	ThemeFontFamily,
	{ label: string; stack: string }
> = {
	system: { label: 'System Sans', stack: "system-ui, 'Segoe UI', Roboto, sans-serif" },
	inter: { label: 'Modern Sans', stack: "'Inter', 'Segoe UI', system-ui, sans-serif" },
	serif: { label: 'Editorial Serif', stack: "Georgia, 'Times New Roman', serif" },
	mono: { label: 'Monospace', stack: "ui-monospace, 'Cascadia Code', Consolas, monospace" },
};

export const THEME_FONT_SIZE_OPTIONS: Record<
	ThemeFontSize,
	{ label: string; size: string }
> = {
	sm: { label: 'Small (14px)', size: '14px' },
	md: { label: 'Medium (16px)', size: '16px' },
	lg: { label: 'Large (18px)', size: '18px' },
};

export const THEME_DENSITY_OPTIONS: Record<
	ThemeDensity,
	{ label: string; scale: ThemeSpacingScale }
> = {
	compact: {
		label: 'Compact',
		scale: { xs: '0.2rem', sm: '0.35rem', md: '0.6rem', lg: '0.85rem', xl: '1.15rem' },
	},
	comfortable: {
		label: 'Comfortable',
		scale: { xs: '0.25rem', sm: '0.5rem', md: '0.85rem', lg: '1.25rem', xl: '1.75rem' },
	},
	spacious: {
		label: 'Spacious',
		scale: { xs: '0.35rem', sm: '0.65rem', md: '1.1rem', lg: '1.6rem', xl: '2.25rem' },
	},
};

export const THEME_PADDING_OPTIONS: Record<
	ThemePaddingSize,
	{ label: string; base: string; scale: ThemeSpacingScale }
> = {
	xs: {
		label: 'XS',
		base: '0.45rem',
		scale: { xs: '0.125rem', sm: '0.25rem', md: '0.45rem', lg: '0.7rem', xl: '0.95rem' },
	},
	sm: {
		label: 'SM',
		base: '0.65rem',
		scale: { xs: '0.18rem', sm: '0.35rem', md: '0.65rem', lg: '0.95rem', xl: '1.3rem' },
	},
	md: {
		label: 'MD',
		base: '0.85rem',
		scale: { xs: '0.25rem', sm: '0.5rem', md: '0.85rem', lg: '1.25rem', xl: '1.75rem' },
	},
	lg: {
		label: 'LG',
		base: '1.1rem',
		scale: { xs: '0.32rem', sm: '0.65rem', md: '1.1rem', lg: '1.6rem', xl: '2.2rem' },
	},
	xl: {
		label: 'XL',
		base: '1.4rem',
		scale: { xs: '0.42rem', sm: '0.85rem', md: '1.4rem', lg: '2.05rem', xl: '2.8rem' },
	},
};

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

	const radiusPreset =
		config?.radius && THEME_RADIUS_OPTIONS[config.radius] ? config.radius : DEFAULT_RADIUS_PRESET;
	const fontFamilyKey =
		config?.fontFamily && THEME_FONT_OPTIONS[config.fontFamily]
			? config.fontFamily
			: DEFAULT_FONT_FAMILY;
	const fontSizeKey =
		config?.fontSize && THEME_FONT_SIZE_OPTIONS[config.fontSize]
			? config.fontSize
			: DEFAULT_FONT_SIZE;
	const densityKey =
		config?.density && THEME_DENSITY_OPTIONS[config.density] ? config.density : DEFAULT_DENSITY;
	const fallbackPadding: ThemePaddingSize =
		densityKey === 'compact' ? 'sm' : densityKey === 'spacious' ? 'lg' : DEFAULT_PADDING_SIZE;
	const paddingKey =
		config?.padding && THEME_PADDING_OPTIONS[config.padding] ? config.padding : fallbackPadding;
	const paddingOption = THEME_PADDING_OPTIONS[paddingKey];

	return {
		name: preset.name,
		scheme: preset.scheme,
		colors,
		accentBorder,
		radiusPreset,
		radius: THEME_RADIUS_OPTIONS[radiusPreset].scale,
		fontFamilyKey,
		fontFamily: THEME_FONT_OPTIONS[fontFamilyKey].stack,
		fontSizeKey,
		fontSize: THEME_FONT_SIZE_OPTIONS[fontSizeKey].size,
		densityKey,
		paddingKey,
		paddingBase: paddingOption.base,
		spacing: paddingOption.scale,
	};
}
