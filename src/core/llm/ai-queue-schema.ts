import z from "zod";

export const aiQueueJobSchema = z.object({
	id: z.string().min(1),
	instanceId: z.string().min(1),
	stage: z.string().min(1),
	label: z.string(),
	status: z.enum(['queued', 'running', 'failed']),
	enqueuedAt: z.string(),
	startedAt: z.string().optional(),
	runner: z.string().optional(),
	error: z.string().optional(),
});

export const aiQueueSchema = z.object({
	jobs: z.array(aiQueueJobSchema),
});

/** A job that left the queue, kept in `ai-queue-history.json`. `skipped` jobs were not run because their instance had moved on. */
export const aiQueueHistoryJobSchema = aiQueueJobSchema.extend({
	status: z.enum(['completed', 'skipped']),
	completedAt: z.string(),
});

export const aiQueueHistorySchema = z.object({
	jobs: z.array(aiQueueHistoryJobSchema),
});

export type AiQueueJob = z.infer<typeof aiQueueJobSchema>;
export type AiQueueFile = z.infer<typeof aiQueueSchema>;
export type AiQueueHistoryJob = z.infer<typeof aiQueueHistoryJobSchema>;
export type AiQueueHistoryFile = z.infer<typeof aiQueueHistorySchema>;
/** A queued job together with the category whose queue holds it. */
export type AiQueueEntry = AiQueueJob & { category: string };
