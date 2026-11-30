import { z } from 'zod';
import { AppDataManager } from '../files/AppDataManager.js';
import { categoryMetadataSchema, type CategoryMetadata } from '../file-api/CategoryFileApi.js';
import { isValidCategoryName, isValidStageName, resolveCategoryStages } from '../pipeline/utils.js';
import type { ChatHistoryFile } from '../pipeline/chat-history.js';
import type { StageAgent } from '../llm/types.js';

const safeIdSchema = z
	.string()
	.trim()
	.min(1)
	.refine(
		(val) => !val.includes('/') && !val.includes('\\') && !val.includes('..'),
		'Invalid identifier',
	);

const stageNameSchema = z
	.string()
	.trim()
	.min(1)
	.refine(isValidStageName, 'Invalid stage name');

const instanceBundleSchema = z.strictObject({
	stage: stageNameSchema,
	id: safeIdSchema,
	content: z.string(),
	chatHistory: z.any().nullable().optional(),
});

const categoryBundleSchema = z.strictObject({
	metadata: categoryMetadataSchema,
	data: z.record(z.string(), z.unknown()),
	reminders: z.strictObject({
		reminders: z.array(z.unknown()),
	}),
	template: z.string(),
	agents: z.record(safeIdSchema, z.any()),
	instances: z.array(instanceBundleSchema),
});

export const workspaceBundleSchema = z.strictObject({
	version: z.literal(1),
	exportedAt: z.string().min(1),
	sourceWorkspaceId: safeIdSchema,
	categories: z.record(
		z.string().refine(isValidCategoryName, 'Invalid category name'),
		categoryBundleSchema,
	),
});

export type WorkspaceBundle = z.infer<typeof workspaceBundleSchema>;
export type ConflictStrategy = 'skip' | 'overwrite';

export interface ImportBundleResult {
	categoriesImported: number;
	categoriesSkipped: number;
	instancesImported: number;
	instancesSkipped: number;
	conflicts: string[];
}

/**
 * Exports all categories, metadata, templates, agents, instances, and chat histories
 * from a workspace into a validated JSON-serializable bundle.
 * App-level secrets/credentials are never included.
 */
export async function exportWorkspaceBundle(
	adm: AppDataManager,
	workspaceId: string,
): Promise<WorkspaceBundle> {
	const wsApi = adm.workspace(workspaceId);
	const rawCategoryNames = await wsApi.listCategories();
	const categoryNames = rawCategoryNames.filter(isValidCategoryName).sort();

	const categories: WorkspaceBundle['categories'] = {};

	for (const cid of categoryNames) {
		const catApi = adm.category(workspaceId, cid);
		const instApi = adm.instance(workspaceId, cid);

		const metadata: CategoryMetadata = (await catApi.loadMetadata()) ?? {
			name: cid,
			title: cid,
		};
		const data = (await catApi.loadData()) ?? {};
		const remindersDoc = (await catApi.loadReminders()) ?? { reminders: [] };
		const template = (await catApi.loadTemplate()) ?? '';

		const agentNames = await catApi.listAgents();
		const agents: Record<string, StageAgent> = {};
		for (const agentName of agentNames) {
			const agent = await catApi.loadAgent(agentName);
			if (agent) {
				agents[agentName] = agent;
			}
		}

		const stages = resolveCategoryStages(metadata);
		const instances: z.infer<typeof instanceBundleSchema>[] = [];
		for (const stage of stages) {
			const ids = await instApi.listInstances(stage);
			for (const id of ids) {
				const content = await instApi.readInstance({ stage, id });
				if (content !== undefined) {
					const chatHistory = await instApi.readChatHistory(id);
					instances.push({
						stage,
						id,
						content,
						chatHistory: chatHistory ?? null,
					});
				}
			}
		}

		categories[cid] = {
			metadata: {
				...metadata,
				title: metadata.title?.trim() || cid,
			},
			data,
			reminders: {
				reminders: Array.isArray(remindersDoc.reminders) ? remindersDoc.reminders : [],
			},
			template,
			agents,
			instances,
		};
	}

	return {
		version: 1,
		exportedAt: new Date().toISOString(),
		sourceWorkspaceId: workspaceId,
		categories,
	};
}

/**
 * Validates and imports a received workspace bundle into `targetWorkspaceId`
 * through `AppDataManager`, respecting the chosen conflict resolution strategy.
 */
export async function importWorkspaceBundle(
	adm: AppDataManager,
	targetWorkspaceId: string,
	rawBundle: unknown,
	strategy: ConflictStrategy = 'skip',
): Promise<ImportBundleResult> {
	const bundle = workspaceBundleSchema.parse(rawBundle);
	const wsApi = adm.workspace(targetWorkspaceId);
	const existingCategories = new Set(await wsApi.listCategories());

	const result: ImportBundleResult = {
		categoriesImported: 0,
		categoriesSkipped: 0,
		instancesImported: 0,
		instancesSkipped: 0,
		conflicts: [],
	};

	for (const [cid, catBundle] of Object.entries(bundle.categories)) {
		const catExists = existingCategories.has(cid);
		const stages = resolveCategoryStages(catBundle.metadata);

		if (!catExists) {
			await wsApi.provisionCategory(cid, {
				metadata: catBundle.metadata,
				data: catBundle.data,
				reminders: catBundle.reminders,
				template: catBundle.template,
			});
			result.categoriesImported++;
		} else if (strategy === 'overwrite') {
			const catApi = adm.category(targetWorkspaceId, cid);
			await wsApi.provisionCategoryStages(cid, stages);
			await catApi.saveMetadata(catBundle.metadata, { overwriteExisting: true });
			await catApi.saveData(catBundle.data, { overwriteExisting: true });
			await catApi.saveReminders(catBundle.reminders.reminders as never[], {
				overwriteExisting: true,
			});
			await catApi.saveTemplate(catBundle.template);
			result.categoriesImported++;
			result.conflicts.push(`Category "${cid}" overwritten`);
		} else {
			await wsApi.provisionCategoryStages(cid, stages);
			result.categoriesSkipped++;
		}

		const catApi = adm.category(targetWorkspaceId, cid);
		const existingAgents = new Set(await catApi.listAgents());
		for (const [agentName, agent] of Object.entries(catBundle.agents)) {
			if (!existingAgents.has(agentName) || strategy === 'overwrite') {
				await catApi.saveAgent(agent as StageAgent, agentName);
			}
		}

		const instApi = adm.instance(targetWorkspaceId, cid);
		const allowedStages = new Set(stages);
		for (const inst of catBundle.instances) {
			if (!allowedStages.has(inst.stage)) {
				continue;
			}
			const existingStage = await instApi.findInstanceAnyStage({ id: inst.id });
			if (existingStage !== null && strategy === 'skip') {
				result.instancesSkipped++;
				result.conflicts.push(`Skipped existing instance ${cid}/${inst.id}`);
				continue;
			}
			if (existingStage !== null && existingStage !== inst.stage && strategy === 'overwrite') {
				await instApi.removeInstance({ stage: existingStage, id: inst.id });
			}
			await instApi.updateInstance({ stage: inst.stage, id: inst.id }, inst.content);
			if (inst.chatHistory) {
				const history = inst.chatHistory as ChatHistoryFile;
				if (Array.isArray(history.turns) && history.turns.length > 0) {
					await instApi.removeChatHistory(inst.id);
					await instApi.appendChatHistory(inst.id, history.turns);
				}
			}
			result.instancesImported++;
			if (existingStage !== null) {
				result.conflicts.push(`Overwrote instance ${cid}/${inst.id}`);
			}
		}
	}

	return result;
}
