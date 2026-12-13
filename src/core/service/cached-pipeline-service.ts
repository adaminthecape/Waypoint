import type { AppConfig, CelebrationSettings, NotificationSettings } from '../config/app-config.js';
import type { CategoryOverviewData, WorkspaceDashboardData } from '../../types.js';
import type { Reminder } from '../domain/ReminderService.js';
import type { CategoryMetadata } from '../file-api/CategoryFileApi.js';
import type { EnergyBucket } from '../file-api/WorkspaceFileApi.js';
import type { StageAgent } from '../llm/agent-document.js';
import type { AiQueueEntry, AiQueueJob } from '../llm/ai-queue-schema.js';
import type { AiQueueFailure } from '../llm/ai-queue.js';
import type { ChatHistoryTurn } from '../pipeline/chat-history.js';
import type { NoteEntry } from '../pipeline/instances/document-helpers.js';
import type { InstanceFile, InstanceListing } from '../pipeline/instances/types.js';
import type { TransitionResult } from '../pipeline/transitions.js';
import type { CategoryDocuments } from '../pipeline/types.js';
import type { Stage } from '../pipeline/utils.js';
import type { SttModelInfo, SttTranscribeOptions } from '../ports.js';
import type {
	CategoryAgentEntry,
	ChatReply,
	ChecklistAction,
	InstanceDetail,
	ListOptions,
	ModelChoices,
	PipelineService,
	ProviderChoices,
	SettingsSummary,
	WorkspaceList,
} from './pipeline-service.js';

export interface CachedPipelineServiceOptions {
	/** Time-to-live in milliseconds for cached reads. Defaults to 30_000 ms. */
	ttlMs?: number;
	/** Time-to-live in milliseconds for `listInstances` (which includes live queue `running` state). Defaults to 2_000 ms. */
	instancesTtlMs?: number;
	/** Optional clock for testing. Defaults to `Date.now`. */
	now?: () => number;
}

interface CacheEntry {
	value: unknown;
	expiresAt: number;
}

/**
 * Decorator around {@link PipelineService} that deduplicates concurrent identical reads
 * and caches read responses with targeted invalidation on writes.
 */
export class CachedPipelineService implements PipelineService {
	private readonly inner: PipelineService;
	private readonly ttlMs: number;
	private readonly instancesTtlMs: number;
	private readonly now: () => number;
	private readonly cache = new Map<string, CacheEntry>();
	private readonly inflight = new Map<string, Promise<unknown>>();
	private invalidationEpoch = 0;

	constructor(inner: PipelineService, options: CachedPipelineServiceOptions = {}) {
		this.inner = inner;
		this.ttlMs = options.ttlMs ?? 30_000;
		this.instancesTtlMs = options.instancesTtlMs ?? 2_000;
		this.now = options.now ?? (() => Date.now());
	}

	/** Clears cached entries for a specific workspace, or all cached entries if omitted. */
	clearCache(workspaceId?: string): void {
		this.invalidationEpoch++;
		if (workspaceId === undefined) {
			this.cache.clear();
			return;
		}
		this.invalidatePrefix(`ws:${workspaceId}:`);
	}

	private invalidatePrefix(prefix: string): void {
		this.invalidationEpoch++;
		for (const key of this.cache.keys()) {
			if (key.startsWith(prefix)) {
				this.cache.delete(key);
			}
		}
		for (const key of this.inflight.keys()) {
			if (key.startsWith(prefix)) {
				this.inflight.delete(key);
			}
		}
	}

	private setCached(key: string, ttlMs: number, value: unknown): void {
		if (ttlMs > 0) {
			this.cache.set(key, { value, expiresAt: this.now() + ttlMs });
		}
	}

	private invalidateInstances(wid: string, category?: string): void {
		this.invalidatePrefix(`ws:${wid}:instances:`);
		this.invalidatePrefix(`ws:${wid}:dashboard`);
		if (category) {
			this.invalidatePrefix(`ws:${wid}:overview:${category}`);
		} else {
			this.invalidatePrefix(`ws:${wid}:overview:`);
		}
	}

	private async cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
		if (ttlMs > 0) {
			const hit = this.cache.get(key);
			if (hit && this.now() < hit.expiresAt) {
				return hit.value as T;
			}
		}
		const pending = this.inflight.get(key);
		if (pending) {
			return pending as Promise<T>;
		}
		const startEpoch = this.invalidationEpoch;
		const promise = loader()
			.then((value) => {
				if (ttlMs > 0 && this.invalidationEpoch === startEpoch) {
					this.cache.set(key, { value, expiresAt: this.now() + ttlMs });
				}
				return value;
			})
			.finally(() => {
				if (this.inflight.get(key) === promise) {
					this.inflight.delete(key);
				}
			});
		this.inflight.set(key, promise);
		return promise;
	}

	private async resolveWid(workspaceId?: string): Promise<string> {
		return workspaceId ?? (await this.wid());
	}

	async wid(): Promise<string> {
		return this.cached('app:wid', this.ttlMs, () => this.inner.wid());
	}

	async ensureWorkspace(): Promise<void> {
		return this.inner.ensureWorkspace();
	}

	async getAppConfig(): Promise<AppConfig | null> {
		return this.cached('app:config', this.ttlMs, () => this.inner.getAppConfig());
	}

	async saveAppConfig(next: AppConfig): Promise<void> {
		await this.inner.saveAppConfig(next);
		this.invalidatePrefix('app:');
	}

	async provisionWorkspace(workspaceId: string): Promise<void> {
		await this.inner.provisionWorkspace(workspaceId);
		this.invalidatePrefix(`ws:${workspaceId}:`);
	}

	async deleteWorkspaceData(workspaceId: string): Promise<void> {
		await this.inner.deleteWorkspaceData(workspaceId);
		this.invalidatePrefix(`ws:${workspaceId}:`);
	}

	async listCategories(workspaceId?: string): Promise<CategoryMetadata[]> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:categories`, this.ttlMs, () => this.inner.listCategories(wid));
	}

	async addCategory(
		cid: string,
		documents?: Partial<CategoryDocuments>,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.addCategory(cid, documents, wid);
		this.invalidatePrefix(`ws:${wid}:categories`);
		this.invalidatePrefix(`ws:${wid}:cat:${cid}:`);
		this.invalidatePrefix(`ws:${wid}:dashboard`);
		this.invalidatePrefix(`ws:${wid}:overview:${cid}`);
	}

	async createCategory(
		name: string,
		title: string,
		template?: string,
		options?: { stages?: Stage[]; transitions?: Record<string, Stage[]>; workspaceId?: string },
	): Promise<CategoryMetadata> {
		const wid = await this.resolveWid(options?.workspaceId);
		const created = await this.inner.createCategory(name, title, template, {
			...options,
			workspaceId: wid,
		});
		const cid = created.name ?? name.trim();
		this.invalidatePrefix(`ws:${wid}:categories`);
		this.invalidatePrefix(`ws:${wid}:cat:${cid}:`);
		this.invalidatePrefix(`ws:${wid}:dashboard`);
		this.invalidatePrefix(`ws:${wid}:overview:${cid}`);
		return created;
	}

	async getCategoryMetadata(name: string, workspaceId?: string): Promise<CategoryMetadata | null> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:cat:${name}:meta`, this.ttlMs, () =>
			this.inner.getCategoryMetadata(name, wid),
		);
	}

	async updateCategoryMetadata(
		name: string,
		patch: Partial<CategoryMetadata>,
		workspaceId?: string,
	): Promise<CategoryMetadata> {
		const wid = await this.resolveWid(workspaceId);
		const updated = await this.inner.updateCategoryMetadata(name, patch, wid);
		this.invalidatePrefix(`ws:${wid}:categories`);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:meta`);
		this.invalidatePrefix(`ws:${wid}:dashboard`);
		this.invalidatePrefix(`ws:${wid}:overview:${name}`);
		return updated;
	}

	async removeCategory(name: string, workspaceId?: string): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.removeCategory(name, wid);
		this.invalidatePrefix(`ws:${wid}:categories`);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:`);
		this.invalidateInstances(wid, name);
	}

	async getCategoryTemplate(name: string, workspaceId?: string): Promise<string> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:cat:${name}:template`, this.ttlMs, () =>
			this.inner.getCategoryTemplate(name, wid),
		);
	}

	async updateCategoryTemplate(
		name: string,
		template: string,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.updateCategoryTemplate(name, template, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:template`);
	}

	async removeCategoryTemplate(name: string, workspaceId?: string): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.removeCategoryTemplate(name, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:template`);
	}

	async getCategoryData(name: string, workspaceId?: string): Promise<Record<string, unknown>> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:cat:${name}:data`, this.ttlMs, () =>
			this.inner.getCategoryData(name, wid),
		);
	}

	async setCategoryDataEntry(
		name: string,
		key: string,
		value: string,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.setCategoryDataEntry(name, key, value, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:data`);
	}

	async removeCategoryDataKey(name: string, key: string, workspaceId?: string): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.removeCategoryDataKey(name, key, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:data`);
	}

	async clearCategoryData(name: string, workspaceId?: string): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.clearCategoryData(name, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:data`);
	}

	async listCategoryAgents(name: string, workspaceId?: string): Promise<CategoryAgentEntry[]> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:cat:${name}:agents`, this.ttlMs, () =>
			this.inner.listCategoryAgents(name, wid),
		);
	}

	async saveCategoryAgent(
		name: string,
		target: string,
		agent: StageAgent,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.saveCategoryAgent(name, target, agent, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:agents`);
	}

	async removeCategoryAgent(
		name: string,
		agentName: string,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.removeCategoryAgent(name, agentName, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:agents`);
	}

	async listCategoryReminders(name: string, workspaceId?: string): Promise<Reminder[]> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:cat:${name}:reminders`, this.ttlMs, () =>
			this.inner.listCategoryReminders(name, wid),
		);
	}

	async clearCategoryReminders(name: string, workspaceId?: string): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.clearCategoryReminders(name, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:reminders`);
	}

	async addCategoryReminder(
		name: string,
		instanceId: string,
		input: { text: string; due_at: string },
		workspaceId?: string,
	): Promise<Reminder> {
		const wid = await this.resolveWid(workspaceId);
		const created = await this.inner.addCategoryReminder(name, instanceId, input, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:reminders`);
		return created;
	}

	async removeCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		workspaceId?: string,
	): Promise<void> {
		const wid = await this.resolveWid(workspaceId);
		await this.inner.removeCategoryReminder(name, instanceId, reminderId, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:reminders`);
	}

	async snoozeCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		until: string,
		workspaceId?: string,
	): Promise<Reminder> {
		const wid = await this.resolveWid(workspaceId);
		const updated = await this.inner.snoozeCategoryReminder(name, instanceId, reminderId, until, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:reminders`);
		return updated;
	}

	async dismissCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		workspaceId?: string,
	): Promise<Reminder> {
		const wid = await this.resolveWid(workspaceId);
		const updated = await this.inner.dismissCategoryReminder(name, instanceId, reminderId, wid);
		this.invalidatePrefix(`ws:${wid}:cat:${name}:reminders`);
		return updated;
	}

	async createInstance(category: string): Promise<InstanceFile> {
		const wid = await this.wid();
		const created = await this.inner.createInstance(category);
		this.invalidateInstances(wid, category);
		return created;
	}

	async createNote(input: { category: string; text: string }): Promise<InstanceFile> {
		const wid = await this.wid();
		const created = await this.inner.createNote(input);
		this.invalidateInstances(wid, input.category);
		return created;
	}

	async appendToInstance(input: { category: string; id: string; text: string }): Promise<void> {
		const wid = await this.wid();
		await this.inner.appendToInstance(input);
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:`);
		this.invalidateInstances(wid, input.category);
	}

	async addInstanceNote(input: {
		workspaceId?: string;
		category?: string;
		stage?: Stage;
		id: string;
		text: string;
	}): Promise<NoteEntry> {
		const wid = await this.resolveWid(input.workspaceId);
		const note = await this.inner.addInstanceNote({ ...input, workspaceId: wid });
		this.invalidatePrefix(
			input.category
				? `ws:${wid}:inst:${input.category}:${input.id}:`
				: `ws:${wid}:inst:`,
		);
		this.invalidateInstances(wid, input.category);
		return note;
	}

	async updateInstanceNote(input: {
		workspaceId?: string;
		category?: string;
		stage?: Stage;
		id: string;
		noteId: number;
		text: string;
	}): Promise<NoteEntry> {
		const wid = await this.resolveWid(input.workspaceId);
		const note = await this.inner.updateInstanceNote({ ...input, workspaceId: wid });
		this.invalidatePrefix(
			input.category
				? `ws:${wid}:inst:${input.category}:${input.id}:`
				: `ws:${wid}:inst:`,
		);
		this.invalidateInstances(wid, input.category);
		return note;
	}

	async listInstances(options: ListOptions = {}): Promise<InstanceListing[]> {
		const wid = await this.resolveWid(options.workspaceId);
		const key = `ws:${wid}:instances:${options.category ?? '*'}:${options.stage ?? '*'}`;
		return this.cached(key, this.instancesTtlMs, () =>
			this.inner.listInstances({ ...options, workspaceId: wid }),
		);
	}

	async getWorkspaceDashboard(workspaceId?: string): Promise<WorkspaceDashboardData> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:dashboard`, this.instancesTtlMs, async () => {
			const data = await this.inner.getWorkspaceDashboard(wid);
			this.setCached(`ws:${wid}:categories`, this.ttlMs, data.categories);
			this.setCached(`ws:${wid}:instances:*:*`, this.instancesTtlMs, data.instances);
			for (const cat of data.categories) {
				if (cat.name) {
					this.setCached(`ws:${wid}:cat:${cat.name}:meta`, this.ttlMs, cat);
					this.setCached(
						`ws:${wid}:instances:${cat.name}:*`,
						this.instancesTtlMs,
						data.instances.filter((item) => item.category === cat.name),
					);
				}
			}
			return data;
		});
	}

	async getCategoryOverview(
		category: string,
		workspaceId?: string,
	): Promise<CategoryOverviewData> {
		const wid = await this.resolveWid(workspaceId);
		return this.cached(`ws:${wid}:overview:${category}`, this.instancesTtlMs, async () => {
			const data = await this.inner.getCategoryOverview(category, wid);
			this.setCached(`ws:${wid}:cat:${category}:meta`, this.ttlMs, data.metadata);
			this.setCached(`ws:${wid}:instances:${category}:*`, this.instancesTtlMs, data.instances);
			return data;
		});
	}

	async listAiQueue(category: string): Promise<AiQueueJob[]> {
		return this.inner.listAiQueue(category);
	}

	async listAllAiQueues(): Promise<AiQueueEntry[]> {
		return this.inner.listAllAiQueues();
	}

	async waitForAiQueue(): Promise<AiQueueFailure[]> {
		return this.inner.waitForAiQueue();
	}

	async getInstanceFile(input: {
		workspaceId?: string;
		category: string;
		stage?: Stage;
		id: string;
	}): Promise<{ stage: Stage; text: string }> {
		const wid = await this.resolveWid(input.workspaceId);
		const key = `ws:${wid}:inst:${input.category}:${input.id}:file:${input.stage ?? '*'}`;
		return this.cached(key, this.ttlMs, () =>
			this.inner.getInstanceFile({ ...input, workspaceId: wid }),
		);
	}

	async getInstanceDetail(input: {
		workspaceId?: string;
		category: string;
		stage?: Stage;
		id: string;
	}): Promise<InstanceDetail> {
		const wid = await this.resolveWid(input.workspaceId);
		const key = `ws:${wid}:inst:${input.category}:${input.id}:detail:${input.stage ?? '*'}`;
		return this.cached(key, this.ttlMs, () =>
			this.inner.getInstanceDetail({ ...input, workspaceId: wid }),
		);
	}

	async updateInstanceChecklist(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
		action: ChecklistAction;
	}): Promise<InstanceDetail> {
		const wid = await this.resolveWid(input.workspaceId);
		const detail = await this.inner.updateInstanceChecklist({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:`);
		this.invalidateInstances(wid, input.category);
		return detail;
	}

	async removeInstance(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}): Promise<void> {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.removeInstance({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:`);
		this.invalidateInstances(wid, input.category);
	}

	async transitionInstance(
		id: string,
		target: Stage,
		options?: { category?: string; skipStageAgent?: boolean },
	): Promise<TransitionResult> {
		const wid = await this.wid();
		const result = await this.inner.transitionInstance(id, target, options);
		this.invalidatePrefix(`ws:${wid}:inst:`);
		this.invalidateInstances(wid, options?.category);
		return result;
	}

	async chatWithInstance(input: {
		workspaceId?: string;
		category: string;
		id: string;
		message: string;
		thinking?: Parameters<PipelineService['chatWithInstance']>[0]['thinking'];
		disableTools?: boolean;
		onContentDelta?: Parameters<PipelineService['chatWithInstance']>[0]['onContentDelta'];
	}): Promise<ChatReply> {
		const wid = await this.resolveWid(input.workspaceId);
		const reply = await this.inner.chatWithInstance({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:`);
		this.invalidateInstances(wid, input.category);
		return reply;
	}

	async getChatHistory(input: {
		workspaceId?: string;
		category: string;
		id: string;
	}): Promise<ChatHistoryTurn[]> {
		const wid = await this.resolveWid(input.workspaceId);
		const key = `ws:${wid}:inst:${input.category}:${input.id}:chat`;
		return this.cached(key, this.ttlMs, () =>
			this.inner.getChatHistory({ ...input, workspaceId: wid }),
		);
	}

	async clearChatHistory(input: {
		workspaceId?: string;
		category: string;
		id: string;
	}): Promise<void> {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.clearChatHistory({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:chat`);
	}

	async appendChatHistory(input: Parameters<PipelineService['appendChatHistory']>[0]): Promise<void> {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.appendChatHistory({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:chat`);
	}

	async runFocusTurn(
		input: Parameters<PipelineService['runFocusTurn']>[0],
	): ReturnType<PipelineService['runFocusTurn']> {
		const wid = await this.resolveWid(input.workspaceId);
		const result = await this.inner.runFocusTurn({ ...input, workspaceId: wid });
		if (result.toolEvents.length > 0) {
			this.invalidatePrefix(`ws:${wid}:`);
		}
		return result;
	}

	async summarizeFocusSession(
		input: Parameters<PipelineService['summarizeFocusSession']>[0],
	): ReturnType<PipelineService['summarizeFocusSession']> {
		const wid = await this.resolveWid(input.workspaceId);
		return this.inner.summarizeFocusSession({ ...input, workspaceId: wid });
	}

	async saveFocusSummary(
		input: Parameters<PipelineService['saveFocusSummary']>[0],
	): ReturnType<PipelineService['saveFocusSummary']> {
		const wid = await this.resolveWid(input.workspaceId);
		const saved = await this.inner.saveFocusSummary({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:`);
		return saved;
	}

	async recordFocusEvent(
		input: Parameters<PipelineService['recordFocusEvent']>[0],
	): Promise<void> {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.recordFocusEvent({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:inst:${input.category}:${input.id}:`);
	}

	async getSettings(): Promise<SettingsSummary> {
		return this.cached('app:settings', this.ttlMs, () => this.inner.getSettings());
	}

	async setProvider(name: string): Promise<void> {
		await this.inner.setProvider(name);
		this.invalidatePrefix('app:');
	}

	async setModel(model: string): Promise<void> {
		await this.inner.setModel(model);
		this.invalidatePrefix('app:');
	}

	async setVoiceSpeaker(speaker: string): Promise<void> {
		await this.inner.setVoiceSpeaker(speaker);
		this.invalidatePrefix('app:');
	}

	async setVoiceSpeed(speed: number): Promise<void> {
		await this.inner.setVoiceSpeed(speed);
		this.invalidatePrefix('app:');
	}

	async setSpeechEnabled(enabled: boolean): Promise<void> {
		await this.inner.setSpeechEnabled(enabled);
		this.invalidatePrefix('app:');
	}

	async getNotificationSettings(): Promise<NotificationSettings> {
		return this.inner.getNotificationSettings();
	}

	async setNotificationsEnabled(enabled: boolean): Promise<void> {
		await this.inner.setNotificationsEnabled(enabled);
		this.invalidatePrefix('app:');
	}

	async setFireRemindersWhenClosed(fireWhenClosed: boolean): Promise<void> {
		await this.inner.setFireRemindersWhenClosed(fireWhenClosed);
		this.invalidatePrefix('app:');
	}

	async getCelebrationSettings(): Promise<CelebrationSettings> {
		return this.inner.getCelebrationSettings();
	}

	async updateCelebrationSettings(patch: Partial<CelebrationSettings>): Promise<CelebrationSettings> {
		const updated = await this.inner.updateCelebrationSettings(patch);
		this.invalidatePrefix('app:');
		return updated;
	}

	async setSttModel(model: string): Promise<void> {
		await this.inner.setSttModel(model);
		this.invalidatePrefix('app:');
	}

	async listSttModels(): Promise<SttModelInfo[]> {
		return this.inner.listSttModels();
	}

	async transcribeAudio(samples: Float32Array, options?: SttTranscribeOptions): Promise<string> {
		return this.inner.transcribeAudio(samples, options);
	}

	async setThinkingLevel(level: unknown): Promise<void> {
		await this.inner.setThinkingLevel(level);
		this.invalidatePrefix('app:');
	}

	async listModels(): Promise<string[]> {
		return this.inner.listModels();
	}

	async modelChoices(): Promise<ModelChoices> {
		return this.inner.modelChoices();
	}

	async listProviders(): Promise<ProviderChoices> {
		return this.cached('app:providers', this.ttlMs, () => this.inner.listProviders());
	}

	async listWorkspaces(): Promise<WorkspaceList> {
		return this.cached('app:workspaces', this.ttlMs, () => this.inner.listWorkspaces());
	}

	async addWorkspace(input: { name: string; path: string; description?: string }): Promise<void> {
		await this.inner.addWorkspace(input);
		this.invalidatePrefix('app:');
	}

	async selectWorkspace(name: string): Promise<void> {
		await this.inner.selectWorkspace(name);
		this.invalidatePrefix('app:');
	}

	async exportWorkspaceBundle(workspaceId?: string) {
		const wid = await this.resolveWid(workspaceId);
		return this.inner.exportWorkspaceBundle(wid);
	}

	async importWorkspaceBundle(bundle: unknown, workspaceId?: string) {
		const wid = await this.resolveWid(workspaceId);
		const result = await this.inner.importWorkspaceBundle(bundle, wid);
		this.invalidatePrefix(`ws:${wid}:`);
		return result;
	}

	async hasSecret(name: string): Promise<boolean> {
		return this.inner.hasSecret(name);
	}

	async setSecret(name: string, value: string): Promise<void> {
		await this.inner.setSecret(name, value);
	}

	async deleteSecret(name: string): Promise<void> {
		await this.inner.deleteSecret(name);
	}

	async logInstanceRepeat(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}) {
		const wid = await this.resolveWid(input.workspaceId);
		const result = await this.inner.logInstanceRepeat({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:`);
		return result;
	}

	async getSparks(workspaceId?: string) {
		const wid = await this.resolveWid(workspaceId);
		return this.inner.getSparks(wid);
	}

	async isSpark(input: { workspaceId?: string; category: string; id: string }) {
		const wid = await this.resolveWid(input.workspaceId);
		return this.inner.isSpark({ ...input, workspaceId: wid });
	}

	async addToSparks(input: { workspaceId?: string; category: string; id: string }) {
		const wid = await this.resolveWid(input.workspaceId);
		return this.inner.addToSparks({ ...input, workspaceId: wid });
	}

	async removeFromSparks(input: { workspaceId?: string; category: string; id: string }) {
		const wid = await this.resolveWid(input.workspaceId);
		return this.inner.removeFromSparks({ ...input, workspaceId: wid });
	}

	async completeSpark(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}) {
		const wid = await this.resolveWid(input.workspaceId);
		const result = await this.inner.completeSpark({ ...input, workspaceId: wid });
		this.invalidatePrefix(`ws:${wid}:`);
		return result;
	}

	async getDailyBuckets(input?: { workspaceId?: string; date?: string }) {
		const wid = await this.resolveWid(input?.workspaceId);
		return this.inner.getDailyBuckets({ ...input, workspaceId: wid });
	}

	async addToDailyBucket(input: {
		workspaceId?: string;
		date?: string;
		bucket: EnergyBucket;
		category: string;
		id: string;
	}) {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.addToDailyBucket({ ...input, workspaceId: wid });
	}

	async removeFromDailyBucket(input: {
		workspaceId?: string;
		date?: string;
		category: string;
		id: string;
	}) {
		const wid = await this.resolveWid(input.workspaceId);
		await this.inner.removeFromDailyBucket({ ...input, workspaceId: wid });
	}

	async carryOverPreviousDayBuckets(input?: { workspaceId?: string; date?: string }) {
		const wid = await this.resolveWid(input?.workspaceId);
		return this.inner.carryOverPreviousDayBuckets({ ...input, workspaceId: wid });
	}

	async getCompletedToday(input?: { workspaceId?: string; date?: string }) {
		const wid = await this.resolveWid(input?.workspaceId);
		return this.inner.getCompletedToday({ ...input, workspaceId: wid });
	}
}
