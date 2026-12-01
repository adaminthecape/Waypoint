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

/** An instance summary, with `running` set while its category's queue holds a stage agent job for it. */
export type InstanceListing = InstanceSummary & { running: boolean };
