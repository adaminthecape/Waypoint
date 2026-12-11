import { z } from 'zod';
import type { App } from '../domain/AppService.js';
import type { StageAgent } from '../llm/agent-document.js';
import { categoryMetadataSchema } from '../file-api/CategoryFileApi.js';
import { chatFileSchema } from '../pipeline/chat-history.js';
import { remindersFileSchema } from '../domain/ReminderService.js';
import { formatZodIssues, PipelineError } from '../utils/errors.js';
import { localTimestamp } from '../utils/time.js';

const stageAgentSchema = z.object({
	name: z.string().min(1),
	description: z.string().min(1),
	tools: z.array(z.string()).default([]),
	systemPrompt: z.string().min(1),
});

const exportedInstanceSchema = z.object({
	id: z.string().min(1),
	stage: z.string().min(1),
	content: z.string(),
	chatHistory: chatFileSchema.shape.turns.default([]),
});

const exportedCategorySchema = z.object({
	id: z.string().min(1),
	metadata: categoryMetadataSchema,
	template: z.string().default(''),
	data: z.record(z.string(), z.unknown()).default({}),
	agents: z.record(z.string(), stageAgentSchema).default({}),
	reminders: remindersFileSchema.shape.reminders.default([]),
	instances: z.array(exportedInstanceSchema).default([]),
});

export const workspaceBundleSchema = z.object({
	version: z.literal(1),
	exportedAt: z.string(),
	workspace: z.object({
		name: z.string().trim().min(1),
		description: z.string().optional(),
	}),
	categories: z.array(exportedCategorySchema).default([]),
});

export type WorkspaceBundle = z.infer<typeof workspaceBundleSchema>;

export interface WorkspaceImportResult {
	categoriesImported: number;
	instancesImported: number;
}

/**
 * Exports a workspace's categories, templates, data, stage agents, reminders,
 * task instances, and chat histories into a portable JSON bundle.
 */
export async function exportWorkspaceBundle(
	app: App,
	wid: string,
	workspaceMeta: { name: string; description?: string },
): Promise<WorkspaceBundle> {
	const categoryIds = await app.listCategoryNames(wid);
	const categories: WorkspaceBundle['categories'] = [];

	for (const cid of categoryIds) {
		const metadata = await app.categories().loadCategoryMetadata(wid, cid);
		const template = await app.categories().loadCategoryTemplate(wid, cid);
		const data = await app.categories().loadCategoryData(wid, cid);
		const reminders = await app.reminders().listCategoryReminders(wid, cid);

		const agentNames = await app.agents().listAgents(wid, cid);
		const agents: Record<string, StageAgent> = {};
		for (const target of agentNames) {
			const agent = await app.agents().loadAgent(wid, cid, target);
			if (agent) {
				agents[target] = agent;
			}
		}

		const refs = await app.instances().listInstances(wid, cid);
		const instances: WorkspaceBundle['categories'][number]['instances'] = [];
		for (const ref of refs) {
			const doc = await app.instances().getInstanceDocument(wid, cid, ref.stage, ref.id);
			const chatHistory = await app.instances().loadChatHistory(wid, cid, ref.id);
			instances.push({
				id: ref.id,
				stage: ref.stage,
				content: doc.getText(),
				chatHistory,
			});
		}

		categories.push({
			id: cid,
			metadata,
			template,
			data,
			agents,
			reminders,
			instances,
		});
	}

	return {
		version: 1,
		exportedAt: localTimestamp(),
		workspace: {
			name: workspaceMeta.name,
			...(workspaceMeta.description ? { description: workspaceMeta.description } : {}),
		},
		categories,
	};
}

/**
 * Validates and imports a portable workspace bundle into a provisioned workspace ID.
 */
export async function importWorkspaceBundle(
	app: App,
	wid: string,
	rawBundle: unknown,
): Promise<WorkspaceImportResult> {
	const parsed = workspaceBundleSchema.safeParse(rawBundle);
	if (!parsed.success) {
		throw new PipelineError(
			`Invalid workspace bundle: ${formatZodIssues(parsed.error)}`,
			'invalid',
		);
	}

	const bundle = parsed.data;
	await app.provisionWorkspace(wid);

	let categoriesImported = 0;
	let instancesImported = 0;

	for (const cat of bundle.categories) {
		const metadata = {
			...cat.metadata,
			name: cat.id,
		};
		await app.addCategory(wid, cat.id, {
			metadata,
			data: cat.data,
			reminders: { reminders: cat.reminders },
			template: cat.template,
		});
		categoriesImported += 1;

		for (const [target, agent] of Object.entries(cat.agents)) {
			await app.agents().updateAgent(wid, cat.id, agent, target);
		}

		for (const inst of cat.instances) {
			const targetId = await app
				.instances()
				.createRawInstance(wid, cat.id, inst.stage, inst.id, inst.content);
			if (inst.chatHistory.length > 0) {
				await app.instances().appendChatHistory(
					wid,
					cat.id,
					targetId,
					inst.chatHistory.map((turn) => ({
						role: turn.role,
						text: turn.text,
						tools: turn.tools,
					})),
				);
			}
			instancesImported += 1;
		}
	}

	return { categoriesImported, instancesImported };
}
