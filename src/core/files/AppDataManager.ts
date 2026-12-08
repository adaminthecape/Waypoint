import { DataAccessLayer } from "../../types.js";
import { AppFileApi } from "../file-api/AppFileApi.js";
import { CategoryFileApi } from "../file-api/CategoryFileApi.js";
import { InstanceFileApi } from "../file-api/InstanceFileApi.js";
import { WorkspaceFileApi } from "../file-api/WorkspaceFileApi.js";

/**
 * Manages access to application-level, workspace-level, cid-level, and instance-level file APIs.
 * Provides a unified interface for interacting with the underlying data access layer (DAL).
 */
export class AppDataManager {
	private dal: DataAccessLayer;

	constructor(dal: DataAccessLayer) {
		this.dal = dal;
	}

	getDal(): DataAccessLayer {
		return this.dal;
	}

	app() {
		return new AppFileApi(this.dal);
	}

	workspace(wid: string) {
		return new WorkspaceFileApi(this.dal, wid);
	}

	category(wid: string, cid: string) {
		return new CategoryFileApi(this.dal, wid, cid);
	}

	instance(wid: string, cid: string) {
		return new InstanceFileApi(this.dal, wid, cid);
	}
}
