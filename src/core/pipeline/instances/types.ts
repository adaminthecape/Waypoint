import { Stage } from "../utils.js";

export interface InstanceFile {
	id: string;
	category: string;
	stage: Stage;
}

/**
 * Combination of data from InstanceFile and InstanceDocument.
 */
export interface InstanceSummary {
	id: InstanceFile['id'];
	category: InstanceFile['category'];
	stage: InstanceFile['stage'];
	title: string;
	intent: string;
	content: string;
}
