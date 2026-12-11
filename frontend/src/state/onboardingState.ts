import { reactive } from 'vue';
import type { AppConfig } from '@core/config/app-config.js';
import {
	emptyAppConfig,
	ensureSettingsLoaded,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';

const optimisticDismissed = reactive<Record<string, boolean>>({});

/**
 * Returns whether an onboarding banner with the given `storageKey` should be shown.
 * Stays hidden until app settings have finished loading so dismissed banners do not flash.
 */
export function isOnboardingVisible(storageKey: string): boolean {
	if (!storageKey) {
		return false;
	}
	const { settings, initialized } = useSettingsState();
	if (!initialized.value) {
		return false;
	}
	if (optimisticDismissed[storageKey]) {
		return false;
	}
	return !settings.value?.dismissed_onboarding?.[storageKey];
}

/**
 * Marks an onboarding banner as dismissed in app settings so it stays hidden across sessions.
 */
export async function dismissOnboarding(storageKey: string): Promise<boolean> {
	if (!storageKey) {
		return false;
	}
	optimisticDismissed[storageKey] = true;
	await ensureSettingsLoaded();
	const { settings } = useSettingsState();
	const current: AppConfig = settings.value ?? emptyAppConfig();
	const ok = await saveAppSettings({
		...current,
		dismissed_onboarding: {
			...(current.dismissed_onboarding ?? {}),
			[storageKey]: true,
		},
	});
	if (!ok) {
		delete optimisticDismissed[storageKey];
	}
	return ok;
}

/**
 * Clears dismissed state for one onboarding banner key or all keys.
 */
export async function resetOnboarding(storageKey?: string): Promise<boolean> {
	await ensureSettingsLoaded();
	const { settings } = useSettingsState();
	const current: AppConfig = settings.value ?? emptyAppConfig();
	if (!storageKey) {
		for (const key of Object.keys(optimisticDismissed)) {
			delete optimisticDismissed[key];
		}
		const { dismissed_onboarding: _removed, ...rest } = current;
		return saveAppSettings(rest);
	}
	delete optimisticDismissed[storageKey];
	const nextMap = { ...(current.dismissed_onboarding ?? {}) };
	delete nextMap[storageKey];
	return saveAppSettings({
		...current,
		dismissed_onboarding: nextMap,
	});
}

/** Exposes onboarding banner visibility state and actions. */
export function useOnboardingState() {
	return {
		isOnboardingVisible,
		dismissOnboarding,
		resetOnboarding,
	};
}
