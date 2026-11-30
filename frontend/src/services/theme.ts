import type { ResolvedTheme } from '@core/config/theme.js';

/**
 * Applies a resolved theme palette to the document root as CSS custom properties
 * so both Tailwind `@theme inline` tokens and legacy CSS variables update live.
 */
export function applyThemeToDocument(theme: ResolvedTheme): void {
	if (typeof document === 'undefined') {
		return;
	}
	const root = document.documentElement;
	root.style.setProperty('--bg', theme.colors.background);
	root.style.setProperty('--code-bg', theme.colors.surface);
	root.style.setProperty('--text', theme.colors.text);
	root.style.setProperty('--text-h', theme.colors.heading);
	root.style.setProperty('--border', theme.colors.border);
	root.style.setProperty('--accent', theme.colors.accent);
	root.style.setProperty('--accent-bg', theme.colors.hover);
	root.style.setProperty('--accent-border', theme.accentBorder);
	root.style.setProperty('color-scheme', theme.scheme);
}
