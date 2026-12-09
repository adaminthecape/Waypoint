import { inject, type App as VueApp, type InjectionKey } from 'vue';
import type { TauriApp } from '@tauri/composition.js';
import type { CloudService } from '@core/cloud/CloudConnectionManager.js';
import type { PipelineService } from '@core/service/pipeline-service.js';
import { getNativeSttRouter } from '@/services/nativeStt.js';
import { getNotificationRouter } from '@/services/notifications.js';
import { isTauriRuntime } from '@/services/platform.js';

/** Injection key for the singleton TauriApp promise provided at app startup. */
export const TAURI_APP_KEY: InjectionKey<Promise<TauriApp>> = Symbol('TauriApp');

let cachedInstancePromise: Promise<TauriApp> | null = null;

/**
 * Returns the singleton TauriApp container, initializing it once on first call.
 * Resets the cached promise if initialization fails so callers can retry.
 */
export function getTauriApp(): Promise<TauriApp> {
	if (!cachedInstancePromise) {
		cachedInstancePromise = (async () => {
			if (!isTauriRuntime()) {
				throw new Error('Browser runtime composition is not yet configured.');
			}
			const { createTauriApp } = await import('@tauri/composition.js');
			const app = await createTauriApp();
			getNativeSttRouter().useAdapter(app.nativeStt);
			await getNotificationRouter().useAdapter(app.notifications);
			return app;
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

/** Convenience accessor for the core `CloudService`. */
export async function getCloudService(): Promise<CloudService> {
	const { cloud } = await getTauriApp();
	return cloud;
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
