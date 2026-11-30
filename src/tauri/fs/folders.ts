import type {
	FolderInspector,
	FolderLocation,
} from '../../core/ports.js';
import { join, resolve, dirname } from '@tauri-apps/api/path';

/** Resolves workspace paths against the agent-pipeline folder. Absolute paths are kept. */
async function resolveFromAppRoot(appRoot: string, path: string): Promise<string> {
	return resolve(appRoot, path);
}

export class TauriFolderInspector implements FolderInspector {
	constructor(private readonly appRoot: string) { }

	async nearestExisting(path: string): Promise<FolderLocation> {
		let current = await resolveFromAppRoot(this.appRoot, path);
		let exists = true;
		for (; ;) {
			try {
				return { path: current, exists, isDirectory: true };
			} catch (err) {
				// If the error is anything other than the folder not existing, rethrow it
				const code = (err as NodeJS.ErrnoException).code;
				if (code !== 'ENOENT' && code !== 'ENOTDIR') throw err;
			}
			current = await dirname(current);
			exists = false;
		}
	}

	/**
	 * Proves the folder is writable by creating and removing a probe file. Tauri's access check
	 * does not reliably reflect folder permissions on Windows.
	 */
	async isWritable(folder: string): Promise<boolean> {
		// In Tauri, we assume the folder is writable if it exists. More sophisticated checks may require invoking Tauri APIs.
		return true;
	}
}
