import type { App } from '../domain/AppService.js';
import type { InstanceFile } from '../pipeline/instances/types.js';
import { PipelineError } from '../utils/errors.js';
import { localTimestamp } from '../utils/time.js';
import type { AiQueueEntry, AiQueueHistoryJob, AiQueueJob } from './ai-queue-schema.js';
import { StageRunner, type AgentRuntime } from './runner.js';

/** A job left in `running` by another process is requeued once it has run this long. */
const STALE_JOB_MS = 30 * 60 * 1000;

export interface AiQueueFailure {
	jobId: string;
	instanceId: string;
	stage: string;
	message: string;
}

function newId(): string {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function queueKey(wid: string, category: string): string {
	return JSON.stringify([wid, category]);
}

/**
 * Runs stage agents in series, one category at a time, from each category's `ai-queue.json`.
 * A finished job leaves the queue and is appended to the category's `ai-queue-history.json`.
 * A failed job is kept in the queue with its error until it is removed.
 * Queues are serialized within this process only. Two processes can still run jobs from the same category at once.
 */
export class AiQueue {
	private app: App;
	private loadRuntime: () => Promise<AgentRuntime>;
	private runnerId: string;
	/** Serializes reads and writes of each category's queue file. */
	private locks = new Map<string, Promise<void>>();
	/** The drain loop running each category's queue, if any. Present only while the category has jobs to run. */
	private drains = new Map<string, Promise<AiQueueFailure[]>>();

	constructor(app: App, loadRuntime: () => Promise<AgentRuntime>) {
		this.app = app;
		this.loadRuntime = loadRuntime;
		this.runnerId = newId();
	}

	/** Appends a stage agent job for an instance to its category's queue and starts running the queue. */
	async enqueueStageAgent(wid: string, ref: InstanceFile, label: string): Promise<AiQueueJob> {
		const job: AiQueueJob = {
			id: newId(),
			instanceId: ref.id,
			stage: ref.stage,
			label,
			status: 'queued',
			enqueuedAt: localTimestamp(),
		};
		await this.updateJobs(wid, ref.category, (jobs) => [...jobs, job]);
		this.startDrain(wid, ref.category);
		return job;
	}

	/** The jobs in a category's queue, in the order they were enqueued. */
	async listJobs(wid: string, category: string): Promise<AiQueueJob[]> {
		return (await this.app.categories().loadAiQueue(wid, category)).jobs;
	}

	/** The jobs in every category's queue, oldest first. */
	async listAllJobs(wid: string): Promise<AiQueueEntry[]> {
		const categories = await this.app.listCategoryNames(wid);
		const entries = await Promise.all(
			categories.map(async (category) =>
				(await this.listJobs(wid, category)).map((job): AiQueueEntry => ({ ...job, category })),
			),
		);
		return entries.flat().sort((a, b) => Date.parse(a.enqueuedAt) - Date.parse(b.enqueuedAt));
	}

	/** The ids of instances in a category that have a queued or running job. */
	async activeInstanceIds(wid: string, category: string): Promise<Set<string>> {
		const jobs = await this.listJobs(wid, category);
		return new Set(jobs.filter((job) => job.status !== 'failed').map((job) => job.instanceId));
	}

	/** Resolves once no category has queued jobs left to run. Returns the jobs that failed in the meantime. */
	async waitForIdle(): Promise<AiQueueFailure[]> {
		const failures: AiQueueFailure[] = [];
		while (this.drains.size > 0) {
			for (const drained of await Promise.all([...this.drains.values()])) {
				failures.push(...drained);
			}
		}
		return failures;
	}

	private startDrain(wid: string, category: string): void {
		const key = queueKey(wid, category);
		if (this.drains.has(key)) {
			return;
		}
		const drain: Promise<AiQueueFailure[]> = this.drainQueue(wid, category)
			.catch(() => [])
			.finally(() => {
				if (this.drains.get(key) === drain) {
					this.drains.delete(key);
				}
			});
		this.drains.set(key, drain);
	}

	private async drainQueue(wid: string, category: string): Promise<AiQueueFailure[]> {
		const failures: AiQueueFailure[] = [];
		let next = await this.claimNext(wid, category);
		while (next) {
			const job = next;
			try {
				const outcome = await this.runJob(wid, category, job);
				await this.completeJob(wid, category, job, outcome);
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				await this.updateJobs(wid, category, (jobs) =>
					jobs.map((current): AiQueueJob => (current.id === job.id ? { ...current, status: 'failed', error: message } : current)),
				);
				failures.push({ jobId: job.id, instanceId: job.instanceId, stage: job.stage, message });
			}
			next = await this.claimNext(wid, category);
		}
		return failures;
	}

	/**
	 * Marks the next queued job as running and returns it. Requeues jobs this process or a stalled runner left running.
	 * When nothing is queued, ends this category's drain. That happens under the lock, so a job enqueued
	 * meanwhile starts a new drain.
	 */
	private claimNext(wid: string, category: string): Promise<AiQueueJob | null> {
		return this.withLock(wid, category, async () => {
			const queue = await this.app.categories().loadAiQueue(wid, category);
			const now = Date.now();
			const recovered = queue.jobs.map((job) => (this.isAbandoned(job, now) ? requeue(job) : job));
			const changed = recovered.some((job, index) => job !== queue.jobs[index]);
			const next = recovered.find((job) => job.status === 'queued');
			if (!next) {
				this.drains.delete(queueKey(wid, category));
				if (changed) {
					await this.app.categories().saveAiQueue(wid, category, { jobs: recovered });
				}
				return null;
			}
			const claimed: AiQueueJob = { ...next, status: 'running', startedAt: localTimestamp(), runner: this.runnerId };
			const jobs = recovered.map((job) => (job.id === claimed.id ? claimed : job));
			await this.app.categories().saveAiQueue(wid, category, { jobs });
			return claimed;
		});
	}

	private isAbandoned(job: AiQueueJob, now: number): boolean {
		if (job.status !== 'running') {
			return false;
		}
		if (job.runner === this.runnerId) {
			return true;
		}
		const startedAt = job.startedAt === undefined ? NaN : Date.parse(job.startedAt);
		return Number.isNaN(startedAt) || now - startedAt > STALE_JOB_MS;
	}

	/** Runs a job's stage agent, unless its instance is gone or has moved on from the stage the job was queued for. */
	private async runJob(wid: string, category: string, job: AiQueueJob): Promise<AiQueueHistoryJob['status']> {
		const ref = await this.findCurrentRef(wid, category, job.instanceId);
		if (ref === null) {
			await this.skipJob(wid, category, job, 'the instance no longer exists');
			return 'skipped';
		}
		if (ref.stage !== job.stage) {
			await this.skipJob(wid, category, job, `the instance is now in ${ref.stage}`);
			return 'skipped';
		}
		const runtime = await this.loadRuntime();
		await new StageRunner(this.app, wid).runStageAgent(ref, runtime, job.label);
		return 'completed';
	}

	private async findCurrentRef(wid: string, category: string, id: string): Promise<InstanceFile | null> {
		try {
			const ref = await this.app.instances().findInstanceRef(wid, category, id);
			return ref.id === id ? ref : null;
		} catch (err) {
			if (err instanceof PipelineError && err.kind === 'not_found') {
				return null;
			}
			throw err;
		}
	}

	private async skipJob(wid: string, category: string, job: AiQueueJob, reason: string): Promise<void> {
		await this.app.appendToAuditLog(wid, {
			category,
			id: job.instanceId,
			notes: `skipped queued agent "${job.label}": ${reason}`,
		});
	}

	/**
	 * Removes a finished job from the queue and appends it to the history. Both writes happen under the lock.
	 * The queue is written first, so a crash between the two writes loses the history entry but never runs the job again.
	 */
	private completeJob(
		wid: string,
		category: string,
		job: AiQueueJob,
		status: AiQueueHistoryJob['status'],
	): Promise<void> {
		return this.withLock(wid, category, async () => {
			const queue = await this.app.categories().loadAiQueue(wid, category);
			await this.app.categories().saveAiQueue(wid, category, {
				jobs: queue.jobs.filter((current) => current.id !== job.id),
			});
			await this.app.categories().appendAiQueueHistory(wid, category, {
				...job,
				status,
				completedAt: localTimestamp(),
			});
		});
	}

	private updateJobs(
		wid: string,
		category: string,
		change: (jobs: AiQueueJob[]) => AiQueueJob[],
	): Promise<void> {
		return this.withLock(wid, category, async () => {
			const queue = await this.app.categories().loadAiQueue(wid, category);
			await this.app.categories().saveAiQueue(wid, category, { jobs: change(queue.jobs) });
		});
	}

	/** Runs `task` after every earlier task for the same category has finished. */
	private withLock<T>(wid: string, category: string, task: () => Promise<T>): Promise<T> {
		const key = queueKey(wid, category);
		const previous = this.locks.get(key) ?? Promise.resolve();
		const run = previous.then(task);
		this.locks.set(key, run.then(() => undefined, () => undefined));
		return run;
	}
}

function requeue(job: AiQueueJob): AiQueueJob {
	const { startedAt: _startedAt, runner: _runner, ...rest } = job;
	return { ...rest, status: 'queued' };
}
