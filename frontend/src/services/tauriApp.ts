import { inject, type App as VueApp, type InjectionKey } from 'vue';
import type { TauriApp } from '@tauri/composition.js';
import type { CloudService } from '@core/cloud/CloudConnectionManager.js';
import type { SyncService } from '@core/sync/SyncCoordinator.js';
import type { PipelineService } from '@core/service/pipeline-service.js';
import { getNativeSttRouter } from '@/services/nativeStt.js';
import { BrowserNotificationAdapter, getNotificationRouter } from '@/services/notifications.js';
import { isTauriRuntime } from '@/services/platform.js';

export type AppRuntime = TauriApp;

export interface AiRuntimeService {
	modelChoices: () => Promise<{ models: string[]; reason?: string }>;
	hasSecret: (keyRef: string) => Promise<boolean>;
	setSecret: (keyRef: string, value: string) => Promise<void>;
	deleteSecret: (keyRef: string) => Promise<void>;
}

/** Injection key for the singleton AppRuntime promise provided at app startup. */
export const TAURI_APP_KEY: InjectionKey<Promise<AppRuntime>> = Symbol('TauriApp');

let cachedInstancePromise: Promise<AppRuntime> | null = null;

/**
 * Returns the singleton AppRuntime container (Tauri or Browser), initializing it once on first call.
 * Resets the cached promise if initialization fails so callers can retry.
 */
export function getTauriApp(): Promise<AppRuntime> {
	if (!cachedInstancePromise) {
		cachedInstancePromise = (async (): Promise<AppRuntime> => {
			if (isTauriRuntime()) {
				const { createTauriApp } = await import('@tauri/composition.js');
				const app = await createTauriApp();
				getNativeSttRouter().useAdapter(app.nativeStt);
				await getNotificationRouter().useAdapter(app.notifications);
				return app;
			}
			const { createBrowserApp } = await import('@browser/composition.js');
			const app = await createBrowserApp();
			const notifications = new BrowserNotificationAdapter();
			await getNotificationRouter().useAdapter(notifications);
			return {
				...app,
				notifications,
				nativeStt: getNativeSttRouter(),
			};
		})().catch((err) => {
			cachedInstancePromise = null;
			throw err;
		});
	}
	return cachedInstancePromise;
}

/** Convenience accessor for the core `PipelineService`. */
export async function getPipelineService(): Promise<PipelineService> {
	const { service } = await getTauriApp();
	return service;
}

/** Convenience accessor for the AI runtime capabilities (model discovery & secret checks). */
export async function getAiRuntimeService(): Promise<AiRuntimeService> {
	const { service } = await getTauriApp();
	return service;
}

/** Alias for `getTauriApp()` emphasizing its Tauri/Browser runtime-agnostic role. */
export function getAppRuntime(): Promise<AppRuntime> {
	return getTauriApp();
}

/** Convenience accessor for the core `CloudService`. */
export async function getCloudService(): Promise<CloudService> {
	const { cloud } = await getTauriApp();
	return cloud;
}

/** Convenience accessor for the core `SyncService`. */
export async function getSyncService(): Promise<SyncService> {
	const { sync } = await getTauriApp();
	return sync;
}

/** Registers the TauriApp container on the Vue application instance. */
export function provideTauriApp(vueApp: VueApp): Promise<TauriApp> {
	const instancePromise = getTauriApp();
	vueApp.provide(TAURI_APP_KEY, instancePromise);
	return instancePromise;
}

/** Retrieves the injected TauriApp promise inside a Vue component setup context. */
export function useTauriApp(): Promise<TauriApp> {
	return inject(TAURI_APP_KEY) ?? getTauriApp();
}
