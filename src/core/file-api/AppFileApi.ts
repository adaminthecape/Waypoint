import { DataAccessLayer } from '../../types.js';
import { PathBuilder } from '../../paths.js';
import { AppConfig, appConfigSchema } from '../config/app-config.js';
import { JsonFileApi } from './FileTypeApis.js';

export class AppFileApi {
	private crudApi: DataAccessLayer;

	constructor(crudApi: DataAccessLayer) {
		this.crudApi = crudApi;
	}

	async loadSettings(): Promise<AppConfig | null> {
		const path = PathBuilder.app.settings();
		const jsonApi = new JsonFileApi<AppConfig>(this.crudApi, appConfigSchema);
		return jsonApi.read(path);
	}
	async saveSettings(config: AppConfig): Promise<void> {
		const path = PathBuilder.app.settings();
		const jsonApi = new JsonFileApi<AppConfig>(this.crudApi, appConfigSchema);
		await jsonApi.write(path, config);
	}
}
