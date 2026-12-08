/** Returns true when running inside an Android WebView. */
export function isAndroidPlatform(): boolean {
	return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** Returns true when running inside a Tauri desktop/mobile shell. */
export function isTauriRuntime(): boolean {
	return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Returns true when opening a local OS folder in File Explorer / Finder is supported. */
export function canOpenLocalFolder(): boolean {
	return isTauriRuntime() && !isAndroidPlatform();
}
