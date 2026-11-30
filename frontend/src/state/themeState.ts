import { computed, watch } from 'vue';
import type { AppConfig } from '@core/config/app-config.js';
import {
	DEFAULT_THEME_NAME,
	resolveTheme,
	THEME_PRESETS,
	type ThemeColorKey,
	type ThemeColors,
	type ThemeConfig,
} from '@core/config/theme.js';
import { applyThemeToDocument } from '@/services/theme.js';
import {
	emptyAppConfig,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';

let watcherStarted = false;

function ensureThemeWatcher(): void {
	if (watcherStarted) {
		return;
	}
	watcherStarted = true;
	const { settings } = useSettingsState();
	watch(
		() => settings.value?.theme,
		(themeConfig) => {
			applyThemeToDocument(resolveTheme(themeConfig));
		},
		{ immediate: true, deep: true },
	);
}

async function persistTheme(nextTheme: ThemeConfig): Promise<boolean> {
	const { settings } = useSettingsState();
	const current: AppConfig = settings.value ?? emptyAppConfig();
	return saveAppSettings({
		...current,
		theme: nextTheme,
	});
}

/** Selects a preset theme by name, clearing individual colour overrides, and saves immediately. */
export async function selectPreset(presetName: string): Promise<boolean> {
	const validName = THEME_PRESETS[presetName] ? presetName : DEFAULT_THEME_NAME;
	return persistTheme({ name: validName });
}

/** Sets a single colour override on top of the active preset and saves immediately. */
export async function setColorOverride(key: ThemeColorKey, hex: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const currentTheme = settings.value?.theme;
	const activeName = currentTheme?.name ?? DEFAULT_THEME_NAME;
	const nextColors: Partial<ThemeColors> = {
		...(currentTheme?.colors ?? {}),
		[key]: hex,
	};
	return persistTheme({
		name: activeName,
		colors: nextColors,
	});
}

/** Removes a single colour override so it falls back to the active preset and saves immediately. */
export async function clearColorOverride(key: ThemeColorKey): Promise<boolean> {
	const { settings } = useSettingsState();
	const currentTheme = settings.value?.theme;
	if (!currentTheme?.colors || !(key in currentTheme.colors)) {
		return true;
	}
	const { [key]: _removed, ...rest } = currentTheme.colors;
	const hasRemaining = Object.keys(rest).length > 0;
	return persistTheme(
		hasRemaining
			? { name: currentTheme.name, colors: rest }
			: { name: currentTheme.name },
	);
}

/** Resets theme configuration to the default preset with no overrides and saves immediately. */
export async function resetTheme(): Promise<boolean> {
	return persistTheme({ name: DEFAULT_THEME_NAME });
}

/** Exposes reactive theme state, presets, overrides, and immediate-save actions. */
export function useThemeState() {
	ensureThemeWatcher();
	const { settings, loading, error } = useSettingsState();

	const resolvedTheme = computed(() => resolveTheme(settings.value?.theme));
	const activePresetName = computed(() => resolvedTheme.value.name);
	const colorOverrides = computed<Partial<ThemeColors>>(
		() => settings.value?.theme?.colors ?? {},
	);

	return {
		presets: Object.values(THEME_PRESETS),
		resolvedTheme,
		activePresetName,
		colorOverrides,
		saving: loading,
		error,
		selectPreset,
		setColorOverride,
		clearColorOverride,
		resetTheme,
	};
}
