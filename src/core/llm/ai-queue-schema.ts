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

export type AiQueueJob = z.infer<typeof aiQueueJobSchema>;
export type AiQueueFile = z.infer<typeof aiQueueSchema>;
