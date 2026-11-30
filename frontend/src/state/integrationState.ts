import { computed, readonly, ref } from 'vue';
import type { AppConfig, Integration } from '@core/config/app-config.js';
import { deleteSecret, hasSecret, setSecret } from '@tauri/env/env.js';
import {
	emptyAppConfig,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import { createAsyncRunner } from '@/state/asyncState.js';

export interface IntegrationPayload extends Integration {
	apiKey?: string;
}

export interface NewIntegrationInput extends IntegrationPayload {
	id: string;
	select?: boolean;
}

const runner = createAsyncRunner();
const configuredSecrets = ref<Record<string, boolean>>({});

/** Refreshes whether each integration's `api_key_ref` has a stored secret. */
export async function refreshIntegrationSecrets(): Promise<void> {
	const { settings } = useSettingsState();
	const integrations = settings.value?.integrations ?? {};
	const refs = [...new Set(Object.values(integrations).map((item) => item.api_key_ref).filter(Boolean))];
	const entries = await Promise.all(
		refs.map(async (refName) => [refName, await hasSecret(refName)] as const),
	);
	configuredSecrets.value = Object.fromEntries(entries);
}

function normalizeRunner(
	input: Integration['runner'],
): { value?: Integration['runner']; error?: string } {
	if (!input) {
		return {};
	}
	const next: NonNullable<Integration['runner']> = {};
	if (input.max_iterations !== undefined) {
		if (!Number.isInteger(input.max_iterations) || input.max_iterations <= 0) {
			return { error: 'Runner max iterations must be a positive integer.' };
		}
		next.max_iterations = input.max_iterations;
	}
	if (input.timeout_ms !== undefined) {
		if (!Number.isInteger(input.timeout_ms) || input.timeout_ms <= 0) {
			return { error: 'Runner timeout (ms) must be a positive integer.' };
		}
		next.timeout_ms = input.timeout_ms;
	}
	return Object.keys(next).length > 0 ? { value: next } : {};
}

function normalizeIntegration(
	input: Integration,
): { value?: Integration; error?: string } {
	const base_url = input.base_url.trim();
	const api_key_ref = input.api_key_ref.trim();
	const model = input.model.trim();

	if (!api_key_ref || !model) {
		return { error: 'API key reference and model are required.' };
	}

	const normalizedRunner = normalizeRunner(input.runner);
	if (normalizedRunner.error) {
		return { error: normalizedRunner.error };
	}

	return {
		value: {
			base_url,
			api_key_ref,
			model,
			...(normalizedRunner.value ? { runner: normalizedRunner.value } : {}),
		},
	};
}

/** Selects an existing AI integration and persists the selection in app settings. */
export async function selectIntegration(id: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		const current = settings.value;
		if (!current || !current.integrations[id]) {
			throw new Error(`Integration "${id}" not found.`);
		}
		if (current.selected_integration === id) {
			return true;
		}
		return saveAppSettings({
			...current,
			selected_integration: id,
		});
	});
	return ok ?? false;
}

/** Adds a new AI integration to app settings and optionally selects it. */
export async function addIntegration(input: NewIntegrationInput): Promise<boolean> {
	const id = input.id.trim();
	if (!id) {
		runner.setError('Integration ID is required.');
		return false;
	}

	const normalized = normalizeIntegration(input);
	if (normalized.error || !normalized.value) {
		runner.setError(normalized.error ?? 'Invalid integration settings.');
		return false;
	}

	const { settings } = useSettingsState();
	const current: AppConfig = settings.value ?? emptyAppConfig();
	if (current.integrations[id]) {
		runner.setError(`Integration "${id}" already exists.`);
		return false;
	}

	const shouldSelect = input.select ?? !current.selected_integration;
	const updated: AppConfig = {
		...current,
		integrations: {
			...current.integrations,
			[id]: normalized.value,
		},
		selected_integration: shouldSelect ? id : current.selected_integration,
	};

	const ok = await runner.run(async () => {
		const trimmedKey = input.apiKey?.trim();
		if (trimmedKey) {
			await setSecret(normalized.value!.api_key_ref, trimmedKey);
		}
		const saved = await saveAppSettings(updated);
		if (saved) {
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Updates an existing AI integration in app settings. */
export async function updateIntegration(
	id: string,
	next: IntegrationPayload,
): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.integrations[id]) {
		runner.setError(`Integration "${id}" not found.`);
		return false;
	}

	const normalized = normalizeIntegration(next);
	if (normalized.error || !normalized.value) {
		runner.setError(normalized.error ?? 'Invalid integration settings.');
		return false;
	}

	const ok = await runner.run(async () => {
		const trimmedKey = next.apiKey?.trim();
		if (trimmedKey) {
			await setSecret(normalized.value!.api_key_ref, trimmedKey);
		}
		const saved = await saveAppSettings({
			...current,
			integrations: {
				...current.integrations,
				[id]: normalized.value!,
			},
		});
		if (saved) {
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Removes an AI integration from app settings and updates selection if needed. */
export async function removeIntegration(id: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.integrations[id]) {
		return false;
	}

	const { [id]: removed, ...remaining } = current.integrations;
	const nextSelected =
		current.selected_integration === id
			? Object.keys(remaining)[0] ?? undefined
			: current.selected_integration;

	const ok = await runner.run(async () => {
		const saved = await saveAppSettings({
			...current,
			integrations: remaining,
			selected_integration: nextSelected,
		});
		if (saved) {
			const stillReferenced = Object.values(remaining).some(
				(item) => item.api_key_ref === removed.api_key_ref,
			);
			if (!stillReferenced && removed.api_key_ref) {
				await deleteSecret(removed.api_key_ref).catch(() => undefined);
			}
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Exposes reactive AI integration state and management actions. */
export function useIntegrationState() {
	const { settings } = useSettingsState();

	return {
		integrations: computed(() => settings.value?.integrations ?? {}),
		selectedIntegrationId: computed(() => settings.value?.selected_integration ?? null),
		configuredSecrets: readonly(configuredSecrets),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		selectIntegration,
		addIntegration,
		updateIntegration,
		removeIntegration,
		refreshIntegrationSecrets,
	};
}
