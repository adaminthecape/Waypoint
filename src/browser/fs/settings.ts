import type { SettingsStore } from '../../core/ports.js';
import {
	DEFAULT_BROWSER_DB_NAME,
	SETTINGS_STORE,
	idbRequest,
	idbTransactionDone,
	openBrowserDb,
} from './db.js';

interface SettingsRecord<T = unknown> {
	id: string;
	data: T;
	updatedAt: number;
}

const APP_SETTINGS_KEY = 'app-settings';

/**
 * IndexedDB-backed implementation of `SettingsStore` for browser runtimes.
 */
export class IndexedDbSettingsStore implements SettingsStore {
	private dbPromise: Promise<IDBDatabase> | null = null;

	constructor(
		private readonly dbName = DEFAULT_BROWSER_DB_NAME,
		private readonly idbFactory: IDBFactory = globalThis.indexedDB,
	) {}

	private getDb(): Promise<IDBDatabase> {
		if (!this.dbPromise) {
			this.dbPromise = openBrowserDb(this.dbName, this.idbFactory);
		}
		return this.dbPromise;
	}

	async read<T = unknown>(): Promise<T | null> {
		const db = await this.getDb();
		const tx = db.transaction(SETTINGS_STORE, 'readonly');
		const store = tx.objectStore(SETTINGS_STORE);
		const record = await idbRequest<SettingsRecord<T> | undefined>(store.get(APP_SETTINGS_KEY));
		return record ? record.data : null;
	}

	async write<T = unknown>(value: T): Promise<void> {
		const db = await this.getDb();
		const tx = db.transaction(SETTINGS_STORE, 'readwrite');
		const store = tx.objectStore(SETTINGS_STORE);
		store.put({
			id: APP_SETTINGS_KEY,
			data: structuredClone(value),
			updatedAt: Date.now(),
		} satisfies SettingsRecord<T>);
		await idbTransactionDone(tx);
	}
}
