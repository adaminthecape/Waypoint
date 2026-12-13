import {
	AppCelebrationSettings,
	AppConfigStore,
	AppNotificationSettings,
	AppSettings,
	AppVoiceSettings,
	type AppConfig,
	type CelebrationSettings,
	type NotificationSettings,
	type VoiceSettings,
	type WorkspaceConfig,
} from '../config/app-config.js';
import type { WorkspaceRegistry } from '../config/workspace-config.js';
import type {
	CompletedTodayReport,
	DailyBucketsState,
	SparkEntry,
} from '../domain/CadenceService.js';
import { todayDateString } from '../domain/CadenceService.js';
import type { EnergyBucket, SparksFile } from '../file-api/WorkspaceFileApi.js';
import { transitionInstance, type TransitionResult } from '../pipeline/transitions.js';
import { REPEATABLE_STAGE } from '../pipeline/utils.js';
import { AgentOrchestrator } from '../llm/orchestrator.js';
import { AiQueue, type AiQueueFailure } from '../llm/ai-queue.js';
import type { AiQueueEntry, AiQueueJob } from '../llm/ai-queue-schema.js';
import type { StageAgent } from '../llm/agent-document.js';
import {
	type AgentRuntime,
	type ReasoningSummary,
	type ToolEvent,
} from '../llm/runner.js';
import { assertThinkingLevel, type ThinkingLevel } from '../llm/thinking.js';
import type { ChatHistoryToolCall, ChatHistoryTurn } from '../pipeline/chat-history.js';
import {
	exportWorkspaceBundle,
	importWorkspaceBundle,
	type WorkspaceBundle,
	type WorkspaceImportResult,
} from './workspace-bundle.js';
import type { ChatTurn } from '../llm/chat.js';
import {
	FocusAgent,
	type FocusAttachedTask,
	type FocusSummaryResult,
	type FocusTurnResult,
	type FocusUtteranceRecord,
} from '../llm/focus.js';
import { openAiLlmClient, type LlmClient } from '../llm/openai.js';
import { RoutingLlmClient } from '../llm/router.js';
import type { CredentialStore, SttClient, SttModelInfo, SttTranscribeOptions } from '../ports.js';
import { choiceList, DEFAULT_PROVIDERS, FALLBACK_MODELS } from './catalog.js';
import { PipelineError, formatZodIssues } from '../utils/errors.js';
import { assertCategoryName, DEFAULT_STAGES, resolveCategoryStages, Stage } from '../pipeline/utils.js';
import type { CategoryDocuments } from '../pipeline/types.js';
import { InstanceFile, InstanceListing, InstanceSummary } from '../pipeline/instances/types.js';
import type { ChecklistEntry, InstanceMeta, NoteEntry } from '../pipeline/instances/document-helpers.js';
import type { InstanceDocument } from '../pipeline/instances/instance-document.js';
import { App } from '../domain/AppService.js';
import type { Reminder } from '../domain/ReminderService.js';
import { CategoryMetadata, categoryMetadataSchema } from '../file-api/CategoryFileApi.js';
import type { CategoryOverviewData, WorkspaceDashboardData } from '../../types.js';
import { buildCategoryOverview, buildWorkspaceDashboard } from './dashboard-queries.js';

export interface PipelineServiceDeps {
	config: AppConfigStore;
	workspaces: WorkspaceRegistry;
	loadAgents: () => Promise<AgentRuntime>;
	app: App;
	credentials?: CredentialStore;
	llm?: LlmClient;
	stt?: SttClient;
}

export interface ListOptions {
	workspaceId?: string;
	category?: string;
	stage?: string;
}

export interface CategoryAgentEntry {
	/** Stage name or 'chat' (matches the agent's filename without .md). */
	target: string;
	agent: StageAgent;
}

export interface InstanceDetail {
	id: string;
	stage: Stage;
	title: string;
	text: string;
	checklist: ChecklistEntry[];
	notes: NoteEntry[];
	metadata: InstanceMeta | null;
}

export type ChecklistAction =
	| { type: 'set'; itemText: string; done: boolean }
	| { type: 'add'; itemText: string }
	| { type: 'remove'; itemText: string }
	| { type: 'reset' };

export interface WorkspaceList {
	selected?: string;
	workspaces: WorkspaceConfig[];
}

export interface SettingsSummary {
	workspace?: string;
	provider: string;
	model: string;
	speechEnabled: boolean;
	sttModel?: string;
	thinking: ThinkingLevel;
	voice: VoiceSettings;
}

export interface ProviderChoices {
	current: string;
	/** The saved integrations, or the default providers when none are saved. Always includes `current`. */
	providers: string[];
}

export interface ModelChoices {
	current: string;
	/** The provider's models, or the fallback models when they cannot be loaded. Always includes `current`. */
	models: string[];
	/** Set when the fallback models are shown instead, with the reason. */
	reason?: string;
}

export interface ChatReply {
	reply: string;
	toolEvents: ToolEvent[];
	/** Reasoning spent on this turn, or `null` when the model did not reason. Not saved to history. */
	reasoning: ReasoningSummary | null;
}

export interface PipelineService {
	/** Retrieves the selected workspace ID from the current app settings. Throws if no workspace is selected. */
	wid: () => Promise<string>;
	/** Throws if no workspace is selected or the selected one is missing from settings. */
	ensureWorkspace(): Promise<void>;
	getAppConfig(): Promise<AppConfig | null>;
	saveAppConfig(next: AppConfig): Promise<void>;
	provisionWorkspace(workspaceId: string): Promise<void>;
	deleteWorkspaceData(workspaceId: string): Promise<void>;
	listCategories(workspaceId?: string): Promise<CategoryMetadata[]>;
	addCategory(cid: string, documents?: Partial<CategoryDocuments>, workspaceId?: string): Promise<void>;
	createCategory(
		name: string,
		title: string,
		template?: string,
		options?: { stages?: Stage[]; transitions?: Record<string, Stage[]>; workspaceId?: string },
	): Promise<CategoryMetadata>;
	getCategoryMetadata(name: string, workspaceId?: string): Promise<CategoryMetadata | null>;
	updateCategoryMetadata(
		name: string,
		patch: Partial<CategoryMetadata>,
		workspaceId?: string,
	): Promise<CategoryMetadata>;
	removeCategory(name: string, workspaceId?: string): Promise<void>;
	/** The Markdown copied into each new instance of the category. */
	getCategoryTemplate(name: string, workspaceId?: string): Promise<string>;
	updateCategoryTemplate(name: string, template: string, workspaceId?: string): Promise<void>;
	removeCategoryTemplate(name: string, workspaceId?: string): Promise<void>;
	getCategoryData(name: string, workspaceId?: string): Promise<Record<string, unknown>>;
	setCategoryDataEntry(name: string, key: string, value: string, workspaceId?: string): Promise<void>;
	removeCategoryDataKey(name: string, key: string, workspaceId?: string): Promise<void>;
	clearCategoryData(name: string, workspaceId?: string): Promise<void>;
	listCategoryAgents(name: string, workspaceId?: string): Promise<CategoryAgentEntry[]>;
	saveCategoryAgent(
		name: string,
		target: string,
		agent: StageAgent,
		workspaceId?: string,
	): Promise<void>;
	removeCategoryAgent(name: string, agentName: string, workspaceId?: string): Promise<void>;
	listCategoryReminders(name: string, workspaceId?: string): Promise<Reminder[]>;
	clearCategoryReminders(name: string, workspaceId?: string): Promise<void>;
	addCategoryReminder(
		name: string,
		instanceId: string,
		input: { text: string; due_at: string },
		workspaceId?: string,
	): Promise<Reminder>;
	removeCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		workspaceId?: string,
	): Promise<void>;
	snoozeCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		until: string,
		workspaceId?: string,
	): Promise<Reminder>;
	dismissCategoryReminder(
		name: string,
		instanceId: string,
		reminderId: string,
		workspaceId?: string,
	): Promise<Reminder>;
	createInstance(category: string): Promise<InstanceFile>;
	createNote(input: { category: string; text: string }): Promise<InstanceFile>;
	appendToInstance(input: { category: string; id: string; text: string }): Promise<void>;
	addInstanceNote(input: {
		workspaceId?: string;
		category?: string;
		stage?: Stage;
		id: string;
		text: string;
	}): Promise<NoteEntry>;
	updateInstanceNote(input: {
		workspaceId?: string;
		category?: string;
		stage?: Stage;
		id: string;
		noteId: number;
		text: string;
	}): Promise<NoteEntry>;
	listInstances(options?: ListOptions): Promise<InstanceListing[]>;
	/** Fetches all categories and instance summaries for a workspace in one pass. */
	getWorkspaceDashboard(workspaceId?: string): Promise<WorkspaceDashboardData>;
	/** Fetches metadata and instance summaries for a single category in one pass. */
	getCategoryOverview(category: string, workspaceId?: string): Promise<CategoryOverviewData>;
	/** The stage agent jobs queued or running for a category, in the order they were enqueued. */
	listAiQueue(category: string): Promise<AiQueueJob[]>;
	/** The stage agent jobs queued or running in every category, oldest first. */
	listAllAiQueues(): Promise<AiQueueEntry[]>;
	/** Resolves once every queued stage agent has run. Returns the jobs that failed, which stay in the queue. */
	waitForAiQueue(): Promise<AiQueueFailure[]>;
	/** The full Markdown of one instance file, with its current stage. */
	getInstanceFile(input: {
		workspaceId?: string;
		category: string;
		stage?: Stage;
		id: string;
	}): Promise<{ stage: Stage; text: string }>;
	getInstanceDetail(input: {
		workspaceId?: string;
		category: string;
		stage?: Stage;
		id: string;
	}): Promise<InstanceDetail>;
	updateInstanceChecklist(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
		action: ChecklistAction;
	}): Promise<InstanceDetail>;
	removeInstance(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}): Promise<void>;
	transitionInstance(
		id: string,
		target: Stage,
		options?: { category?: string; skipStageAgent?: boolean },
	): Promise<TransitionResult>;
	/** Sends one message in a chat about an instance. The saved history is the context and is updated on success. */
	chatWithInstance(input: {
		workspaceId?: string;
		category: string;
		id: string;
		message: string;
		/** Overrides the saved default thinking level for this message only. */
		thinking?: ThinkingLevel;
		/** When true, runs chat without any tools (plain text Q&A). */
		disableTools?: boolean;
		/** Receives reply text as it streams. Only valid where the service runs in the same process as the caller. */
		onContentDelta?: (text: string) => void;
	}): Promise<ChatReply>;
	/** The saved chat history for an instance, oldest first. */
	getChatHistory(input: {
		workspaceId?: string;
		category: string;
		id: string;
	}): Promise<ChatHistoryTurn[]>;
	/** Deletes the saved chat history for an instance. */
	clearChatHistory(input: {
		workspaceId?: string;
		category: string;
		id: string;
	}): Promise<void>;
	/** Appends pre-formed turns to an instance's chat history without calling an LLM. */
	appendChatHistory(input: {
		workspaceId?: string;
		category: string;
		id: string;
		turns: Array<{ role: ChatHistoryTurn['role']; text: string; tools?: ChatHistoryToolCall[] }>;
	}): Promise<void>;
	/** Runs one Focus Mode turn (silent logging/tool capture or brief spoken reply). */
	runFocusTurn(input: {
		workspaceId?: string;
		utterance: string;
		addressed: boolean;
		elapsedSeconds: number;
		attachedTask?: FocusAttachedTask;
		history?: ChatTurn[];
		disableTools?: boolean;
	}): Promise<FocusTurnResult>;
	/** Generates a concrete Focus Mode summary grounded in session utterances and deterministic duration. */
	summarizeFocusSession(input: {
		workspaceId?: string;
		startedAt: string;
		endedAt: string;
		elapsedSeconds: number;
		utterances: FocusUtteranceRecord[];
		attachedTask?: FocusAttachedTask;
	}): Promise<FocusSummaryResult>;
	/** Persists a Focus Mode summary to the attached task or as a new completed Kanban item. */
	saveFocusSummary(input: {
		workspaceId?: string;
		summary: string;
		startedAt: string;
		endedAt: string;
		elapsedSeconds: number;
		attachedTask?: FocusAttachedTask;
		targetCategory?: string;
		title?: string;
	}): Promise<{ category: string; id: string; stage: Stage }>;
	/** Records a Focus Mode lifecycle event (e.g. entered/exited) on an attached task's Timeline. */
	recordFocusEvent(input: {
		workspaceId?: string;
		category: string;
		id: string;
		note: string;
	}): Promise<void>;
	getSettings(): Promise<SettingsSummary>;
	setProvider(name: string): Promise<void>;
	setModel(model: string): Promise<void>;
	setVoiceSpeaker(speaker: string): Promise<void>;
	setVoiceSpeed(speed: number): Promise<void>;
	setSpeechEnabled(enabled: boolean): Promise<void>;
	getNotificationSettings(): Promise<NotificationSettings>;
	setNotificationsEnabled(enabled: boolean): Promise<void>;
	setFireRemindersWhenClosed(fireWhenClosed: boolean): Promise<void>;
	getCelebrationSettings(): Promise<CelebrationSettings>;
	updateCelebrationSettings(patch: Partial<CelebrationSettings>): Promise<CelebrationSettings>;
	setSttModel(model: string): Promise<void>;
	listSttModels(): Promise<SttModelInfo[]>;
	transcribeAudio(samples: Float32Array, options?: SttTranscribeOptions): Promise<string>;
	setThinkingLevel(level: unknown): Promise<void>;
	/** Model ids offered by the configured provider. Throws if the provider cannot be reached. */
	listModels(): Promise<string[]>;
	/** Models to offer in the settings, with fallbacks when the provider cannot list them. Never throws. */
	modelChoices(): Promise<ModelChoices>;
	/** Providers to offer in the settings, built from the saved integrations. */
	listProviders(): Promise<ProviderChoices>;
	listWorkspaces(): Promise<WorkspaceList>;
	addWorkspace(input: { name: string; path: string; description?: string }): Promise<void>;
	selectWorkspace(name: string): Promise<void>;
	/** Exports a workspace's categories, agents, tasks, and chat histories as a portable bundle. */
	exportWorkspaceBundle(workspaceId?: string): Promise<WorkspaceBundle>;
	/** Imports a portable workspace bundle into the given or active workspace ID. */
	importWorkspaceBundle(bundle: unknown, workspaceId?: string): Promise<WorkspaceImportResult>;
	hasSecret(name: string): Promise<boolean>;
	setSecret(name: string, value: string): Promise<void>;
	deleteSecret(name: string): Promise<void>;

	// Cadence features (Repeatable, Sparks, Daily Buckets, Completed Today)
	logInstanceRepeat(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}): Promise<{ repeatNumber: number; completedItems: string[]; timestamp: string; detail: InstanceDetail }>;
	getSparks(workspaceId?: string): Promise<SparkEntry[]>;
	isSpark(input: { workspaceId?: string; category: string; id: string }): Promise<boolean>;
	addToSparks(input: { workspaceId?: string; category: string; id: string }): Promise<SparksFile>;
	removeFromSparks(input: { workspaceId?: string; category: string; id: string }): Promise<SparksFile>;
	completeSpark(input: {
		workspaceId?: string;
		category: string;
		stage: Stage;
		id: string;
	}): Promise<{ kind: 'repeat' | 'completed'; repeatNumber?: number }>;
	getDailyBuckets(input?: { workspaceId?: string; date?: string }): Promise<DailyBucketsState>;
	addToDailyBucket(input: {
		workspaceId?: string;
		date?: string;
		bucket: EnergyBucket;
		category: string;
		id: string;
	}): Promise<void>;
	removeFromDailyBucket(input: {
		workspaceId?: string;
		date?: string;
		category: string;
		id: string;
	}): Promise<void>;
	carryOverPreviousDayBuckets(input?: { workspaceId?: string; date?: string }): Promise<number>;
	getCompletedToday(input?: { workspaceId?: string; date?: string }): Promise<CompletedTodayReport>;
}

function requireText(value: string, label: string): string {
	const trimmed = value.trim();
	if (trimmed === '') {
		throw new PipelineError(`${label} cannot be empty.`, 'invalid');
	}
	return trimmed;
}

function parseMetadataSafely(doc: InstanceDocument): InstanceMeta | null {
	try {
		return doc.parseMetadata();
	} catch {
		return null;
	}
}

function toInstanceDetail(id: string, stage: Stage, doc: InstanceDocument): InstanceDetail {
	return {
		id,
		stage,
		title: doc.extractHeadingTitle(),
		text: doc.getText(),
		checklist: doc.getChecklistEntries(),
		notes: doc.getNotes(),
		metadata: parseMetadataSafely(doc),
	};
}

/** Operations on the workspace and app settings. Invalid input throws `PipelineError` with exit code 2. */
export function createPipelineService({
	config,
	workspaces,
	loadAgents,
	app,
	credentials,
	llm = new RoutingLlmClient({ http: openAiLlmClient }),
	stt,
}: PipelineServiceDeps): PipelineService {
	// Resolved per operation so settings work without a selected workspace.
	const workspace = () => workspaces.getWorkspaceFileApi();
	const queue = new AiQueue(app, loadAgents);
	// The selected provider's model ids. Throws if an HTTP provider has no base URL or cannot be reached.
	const providerModels = async (): Promise<string[]> => {
		const settings = await config.getAgentSettings();
		if (settings.backend !== 'in-browser' && settings.baseUrl === '') {
			throw new PipelineError(
				`Base URL is not set for AI integration "${settings.provider}". Set it in Settings.`,
			);
		}
		return llm.listModels(settings);
	};
	return {
		/**
		 * Retrieves the name of the currently selected workspace from the workspace
		 * registry. Throws a `PipelineError` if no workspace is selected.
		 * The `PipelineService` is intended to work within a given workspace (for most
		 * operations), so this function ensures that anything that needs a workspace ID
		 * can retrieve it with type safety, or throw a PipelineError if none selected.
		 */
		async wid() {
			const wid = await workspaces.getSelectedId();
			if (!wid) {
				throw new PipelineError('No workspace selected.', 'invalid');
			}
			return wid;
		},

		async ensureWorkspace() {
			// TODO: Remove this if not needed
			await workspace();
		},

		async getAppConfig() {
			return app.getAppSettings();
		},

		async saveAppConfig(next) {
			await app.saveAppSettings(next);
		},

		async provisionWorkspace(workspaceId) {
			await app.provisionWorkspace(workspaceId);
		},

		async deleteWorkspaceData(workspaceId) {
			await app.deleteWorkspaceData(workspaceId);
		},

		async listCategories(workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.listCategories(wid);
		},

		async addCategory(cid, documents, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.addCategory(wid, cid, documents);
		},

		async createCategory(name, title, template, options) {
			const wid = options?.workspaceId ?? (await this.wid());
			const trimmedName = name.trim();
			const metadataInput: CategoryMetadata = {
				title: title.trim(),
				...(options?.stages !== undefined ? { stages: options.stages } : {}),
				...(options?.transitions !== undefined ? { transitions: options.transitions } : {}),
			};
			const parsed = categoryMetadataSchema.safeParse({ name: trimmedName, ...metadataInput });
			if (!parsed.success) {
				throw new PipelineError(`Invalid category metadata: ${formatZodIssues(parsed.error)}`, 'invalid');
			}
			await app.addCategory(wid, trimmedName, {
				metadata: {
					title: parsed.data.title,
					...(parsed.data.stages !== undefined ? { stages: parsed.data.stages } : {}),
					...(parsed.data.transitions !== undefined ? { transitions: parsed.data.transitions } : {}),
				},
				template: template?.trim(),
			});
			const category = await app.categories().loadCategory(wid, trimmedName);
			if (!category) {
				throw new PipelineError(`Failed to load new category "${trimmedName}".`, 'invalid');
			}
			return category;
		},

		async getCategoryMetadata(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.categories().loadCategoryMetadata(wid, name);
		},

		async updateCategoryMetadata(name, patch, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.categories().saveCategoryMetadata(wid, name, patch);
		},

		async removeCategory(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().removeCategory(wid, name);
		},

		async getCategoryTemplate(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return (await app.categories().loadCategoryTemplate(wid, name)) ?? '';
		},

		async updateCategoryTemplate(name, template, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().saveCategoryTemplate(wid, name, template);
		},

		async removeCategoryTemplate(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().removeCategoryTemplate(wid, name);
		},

		async getCategoryData(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.categories().loadCategoryData(wid, name);
		},

		async setCategoryDataEntry(name, key, value, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().saveCategoryData(wid, name, key, value);
		},

		async removeCategoryDataKey(name, key, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().removeCategoryDataKey(wid, name, key);
		},

		async clearCategoryData(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.categories().removeCategoryData(wid, name);
		},

		async listCategoryAgents(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			const names = await app.agents().listAgents(wid, name);
			const loaded = await Promise.all(
				names.map(async (target) => {
					const agent = await app.agents().loadAgent(wid, name, target);
					return agent ? { target, agent } : null;
				}),
			);
			return loaded.filter((entry): entry is CategoryAgentEntry => entry !== null);
		},

		async saveCategoryAgent(name, target, agent, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.agents().updateAgent(wid, name, agent, target);
		},

		async removeCategoryAgent(name, agentName, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.agents().removeAgent(wid, name, agentName);
		},

		async listCategoryReminders(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.reminders().listCategoryReminders(wid, name);
		},

		async clearCategoryReminders(name, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.reminders().removeCategoryReminders(wid, name);
		},

		async addCategoryReminder(name, instanceId, input, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.reminders().addCategoryReminder(wid, name, instanceId, input);
		},

		async removeCategoryReminder(name, instanceId, reminderId, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			await app.reminders().removeCategoryReminder(wid, name, instanceId, reminderId);
		},

		async snoozeCategoryReminder(name, instanceId, reminderId, until, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.reminders().snoozeCategoryReminder(wid, name, instanceId, {
				reminder_id: reminderId,
				until,
			});
		},

		async dismissCategoryReminder(name, instanceId, reminderId, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.reminders().dismissCategoryReminder(wid, name, instanceId, reminderId);
		},

		async createInstance(category) {
			assertCategoryName(category);
			const wid = await this.wid();
			const created = await app.categories().createInstance(wid, category);
			await queue.enqueueStageAgent(wid, created, `Created ${created.id}`);
			return created;
		},

		async createNote(input) {
			assertCategoryName(input.category);
			const text = requireText(input.text, 'Note');
			const wid = await this.wid();
			const created = await app.categories().createNote(wid, input.category, text);
			await queue.enqueueStageAgent(wid, created, `Created ${created.id}`);
			return created;
		},

		async appendToInstance(input) {
			assertCategoryName(input.category);
			const text = requireText(input.text, 'Text');
			const wid = await this.wid();
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			await app.instances().appendContent(wid, input.category, ref.stage, ref.id, text);
		},

		async addInstanceNote(input) {
			if (input.category !== undefined) {
				assertCategoryName(input.category);
			}
			const wid = input.workspaceId ?? (await this.wid());
			if (input.category !== undefined && input.stage !== undefined) {
				return app.instances().addNote(wid, input.category, input.stage, input.id, input.text);
			}
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			return app.instances().addNote(wid, ref.category, ref.stage, ref.id, input.text);
		},

		async updateInstanceNote(input) {
			if (input.category !== undefined) {
				assertCategoryName(input.category);
			}
			const wid = input.workspaceId ?? (await this.wid());
			if (input.category !== undefined && input.stage !== undefined) {
				return app
					.instances()
					.updateNote(wid, input.category, input.stage, input.id, input.noteId, input.text);
			}
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			return app.instances().updateNote(wid, ref.category, ref.stage, ref.id, input.noteId, input.text);
		},

		async listInstances(options = {}) {
			if (options.category !== undefined) {
				assertCategoryName(options.category);
			}
			const wid = options.workspaceId ?? (await this.wid());
			if (options.stage === undefined) {
				if (options.category !== undefined) {
					const remote = await app.data().getDal().getCategoryOverview?.(wid, options.category);
					if (remote) {
						return remote.instances;
					}
				} else {
					const remote = await app.data().getDal().getWorkspaceDashboard?.(wid);
					if (remote) {
						return remote.instances;
					}
				}
			}
			if (options.stage !== undefined) {
				let validStages: readonly Stage[];
				if (options.category !== undefined) {
					const meta = await app.categories().loadCategoryMetadata(wid, options.category);
					validStages = resolveCategoryStages(meta);
				} else {
					const categories = await app.listCategories(wid);
					const stageSet = new Set<Stage>();
					for (const cat of categories) {
						for (const s of resolveCategoryStages(cat)) {
							stageSet.add(s);
						}
					}
					validStages = stageSet.size > 0 ? Array.from(stageSet) : DEFAULT_STAGES;
				}
				if (!validStages.includes(options.stage)) {
					throw new PipelineError(
						`Invalid stage "${options.stage}". Use one of: ${validStages.join(', ')}.`,
						'invalid',
					);
				}
			}
			const instances = await app.instances().listInstances(wid, options.category, options.stage);
			const activeByCategory = new Map<string, Set<string>>();
			for (const category of new Set(instances.map((instance) => instance.category))) {
				activeByCategory.set(category, await queue.activeInstanceIds(wid, category));
			}
			return instances.map((instance) => ({
				...instance,
				running: activeByCategory.get(instance.category)?.has(instance.id) ?? false,
			}));
		},

		async getWorkspaceDashboard(workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			const remote = await app.data().getDal().getWorkspaceDashboard?.(wid);
			if (remote) {
				return remote;
			}
			return buildWorkspaceDashboard(app, wid);
		},

		async getCategoryOverview(category, workspaceId) {
			assertCategoryName(category);
			const wid = workspaceId ?? (await this.wid());
			const remote = await app.data().getDal().getCategoryOverview?.(wid, category);
			if (remote) {
				return remote;
			}
			return buildCategoryOverview(app, wid, category);
		},

		async listAiQueue(category) {
			assertCategoryName(category);
			const wid = await this.wid();
			return queue.listJobs(wid, category);
		},

		async listAllAiQueues() {
			const wid = await this.wid();
			return queue.listAllJobs(wid);
		},

		async waitForAiQueue() {
			return queue.waitForIdle();
		},

		async transitionInstance(id, target, options = {}) {
			const wid = await this.wid();
			return transitionInstance(app, wid, id, target, {
				category: options.category,
				queue: options.skipStageAgent ? undefined : queue,
			});
		},

		async getInstanceFile(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			if (input.stage !== undefined) {
				const doc = await app
					.instances()
					.getInstanceDocument(wid, input.category, input.stage, input.id);
				return { stage: input.stage, text: doc.getText() };
			}
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			const doc = await app.instances().getInstanceDocument(wid, input.category, ref.stage, ref.id);
			return { stage: ref.stage, text: doc.getText() };
		},

		async getInstanceDetail(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			if (input.stage !== undefined) {
				const { ref, doc } = await app.instances().loadInstance(wid, input.category, input.stage, input.id);
				return toInstanceDetail(ref.id, ref.stage, doc);
			}
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			const doc = await app.instances().getInstanceDocument(wid, input.category, ref.stage, ref.id);
			return toInstanceDetail(ref.id, ref.stage, doc);
		},

		async updateInstanceChecklist(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			const instances = app.instances();
			const doc = await instances.getInstanceDocument(wid, input.category, input.stage, input.id);
			switch (input.action.type) {
				case 'set':
					doc.setChecklistItemState(input.action.itemText, input.action.done);
					break;
				case 'add':
					doc.appendLinesToSection('Checklist', [`- [ ] ${input.action.itemText}`]);
					break;
				case 'remove':
					doc.removeChecklistItem(input.action.itemText);
					break;
				case 'reset':
					doc.resetChecklist();
					break;
			}
			await instances.updateInstance(wid, input.category, input.stage, input.id, doc);
			return toInstanceDetail(input.id, input.stage, doc);
		},

		async removeInstance(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			await app.instances().removeInstance(wid, input.category, input.stage, input.id);
		},

		async chatWithInstance(input) {
			assertCategoryName(input.category);
			assertThinkingLevel(input.thinking);
			const message = requireText(input.message, 'Message');
			const wid = input.workspaceId ?? (await this.wid());
			const runtime = { ...(await loadAgents()), onContentDelta: input.onContentDelta };
			const orchestrator = new AgentOrchestrator(app, wid);
			return orchestrator.chatWithInstance(
				{
					category: input.category,
					id: input.id,
					message,
					thinking: input.thinking ?? undefined,
					disableTools: input.disableTools,
				},
				runtime,
			);
		},

		async getChatHistory(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			return new AgentOrchestrator(app, wid).loadChatHistory(input.category, input.id);
		},

		async clearChatHistory(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			await new AgentOrchestrator(app, wid).clearChatHistory(input.category, input.id);
		},

		async appendChatHistory(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			await app.instances().appendChatHistory(wid, input.category, input.id, input.turns);
		},

		async runFocusTurn(input) {
			const utterance = requireText(input.utterance, 'Utterance');
			if (input.attachedTask) {
				assertCategoryName(input.attachedTask.category);
			}
			const wid = input.workspaceId ?? (await this.wid());
			const runtime = await loadAgents();
			const agent = new FocusAgent(app, wid, runtime);
			return agent.runTurn({
				utterance,
				addressed: input.addressed,
				elapsedSeconds: input.elapsedSeconds,
				...(input.attachedTask ? { attachedTask: input.attachedTask } : {}),
				...(input.history ? { history: input.history } : {}),
				...(input.disableTools !== undefined ? { disableTools: input.disableTools } : {}),
			});
		},

		async summarizeFocusSession(input) {
			if (input.attachedTask) {
				assertCategoryName(input.attachedTask.category);
			}
			const wid = input.workspaceId ?? (await this.wid());
			let runtime: AgentRuntime;
			try {
				runtime = await loadAgents();
			} catch {
				runtime = {
					provider: '',
					baseUrl: '',
					apiKey: '',
					model: '',
					maxIterations: 1,
					timeoutMs: 10000,
					tools: {},
				};
			}
			const agent = new FocusAgent(app, wid, runtime);
			return agent.summarizeSession({
				startedAt: input.startedAt,
				endedAt: input.endedAt,
				elapsedSeconds: input.elapsedSeconds,
				utterances: input.utterances,
				...(input.attachedTask ? { attachedTask: input.attachedTask } : {}),
			});
		},

		async saveFocusSummary(input) {
			const summary = requireText(input.summary, 'Summary');
			if (input.attachedTask) {
				assertCategoryName(input.attachedTask.category);
			}
			if (input.targetCategory) {
				assertCategoryName(input.targetCategory);
			}
			const wid = input.workspaceId ?? (await this.wid());
			const dummyRuntime: AgentRuntime = {
				provider: '',
				baseUrl: '',
				apiKey: '',
				model: '',
				maxIterations: 1,
				timeoutMs: 10000,
				tools: {},
			};
			const agent = new FocusAgent(app, wid, dummyRuntime);
			return agent.saveSummary({
				summary,
				startedAt: input.startedAt,
				endedAt: input.endedAt,
				elapsedSeconds: input.elapsedSeconds,
				...(input.attachedTask ? { attachedTask: input.attachedTask } : {}),
				...(input.targetCategory ? { targetCategory: input.targetCategory } : {}),
				...(input.title ? { title: input.title } : {}),
			});
		},

		async recordFocusEvent(input) {
			assertCategoryName(input.category);
			const note = requireText(input.note, 'Note');
			const wid = input.workspaceId ?? (await this.wid());
			const ref = await app.instances().findInstanceRef(wid, input.category, input.id);
			await app.instances().addTimelineEntryToInstance(wid, ref.category, ref.stage, ref.id, note);
		},

		async getSettings() {
			const app = await config.get();
			const agent = await config.getAgentSettings();
			return {
				workspace: app.selected_workspace || undefined,
				provider: agent.provider,
				model: agent.model,
				speechEnabled: app.speech_enabled ?? true,
				sttModel: AppVoiceSettings.sttModelOf(app),
				thinking: agent.thinking,
				voice: AppVoiceSettings.voiceSettingsOf(app),
			};
		},

		async setProvider(name) {
			await config.selectProvider(name);
		},

		async setThinkingLevel(level) {
			await config.update((app) => AppSettings.setThinkingLevel(app, level));
		},

		async setModel(model) {
			await config.update((app) => AppSettings.setModel(app, model));
		},

		async setVoiceSpeaker(speaker) {
			await config.update((app) => AppVoiceSettings.setVoiceSpeaker(app, speaker));
		},

		async setVoiceSpeed(speed) {
			await config.update((app) => AppVoiceSettings.setVoiceSpeed(app, speed));
		},

		async setSpeechEnabled(enabled) {
			await config.update((app) => AppVoiceSettings.setSpeechEnabled(app, enabled));
		},

		async getNotificationSettings() {
			return AppNotificationSettings.settingsOf(await config.get());
		},

		async setNotificationsEnabled(enabled) {
			await config.update((app) => AppNotificationSettings.setEnabled(app, enabled));
		},

		async setFireRemindersWhenClosed(fireWhenClosed) {
			await config.update((app) => AppNotificationSettings.setFireWhenClosed(app, fireWhenClosed));
		},

		async getCelebrationSettings() {
			return AppCelebrationSettings.settingsOf(await config.get());
		},

		async updateCelebrationSettings(patch) {
			const updated = await config.update((app) => AppCelebrationSettings.update(app, patch));
			return AppCelebrationSettings.settingsOf(updated);
		},

		async setSttModel(model) {
			await config.update((app) => AppVoiceSettings.setSttModel(app, model));
		},

		async listSttModels() {
			if (!stt) return [];
			return stt.listModels();
		},

		async transcribeAudio(samples, options) {
			if (!stt) {
				throw new PipelineError('Speech-to-text is not available on this platform.');
			}
			const current = await config.get();
			if (current.speech_enabled === false) {
				throw new PipelineError('Speech is disabled in settings.', 'invalid');
			}
			const model = options?.model ?? AppVoiceSettings.sttModelOf(current);
			return stt.transcribe(samples, { ...options, model });
		},

		async listModels() {
			return providerModels();
		},

		async modelChoices() {
			const current = (await config.getAgentSettings()).model;
			try {
				const models = await providerModels();
				if (models.length > 0) return { current, models: choiceList(models, current) };
				return {
					current,
					models: current ? [current] : [...FALLBACK_MODELS],
					reason: 'the provider returned no models.',
				};
			} catch (err) {
				return {
					current,
					models: current ? [current] : [...FALLBACK_MODELS],
					reason: err instanceof Error ? err.message : String(err),
				};
			}
		},

		async listProviders() {
			const app = await config.get();
			const current = app.selected_integration ?? '';
			const saved = Object.keys(app.integrations);
			return {
				current,
				providers: choiceList(saved.length > 0 ? saved : DEFAULT_PROVIDERS, current),
			};
		},

		async listWorkspaces() {
			const app = await config.get();
			return {
				selected: app.selected_workspace || undefined,
				workspaces: await workspaces.list(),
			};
		},

		async addWorkspace(input) {
			const name = requireText(input.name, 'Workspace name');
			const path = requireText(input.path, 'Workspace path');
			const description = input.description?.trim() || undefined;
			await workspaces.add({ name, path, description });
		},

		async selectWorkspace(name) {
			await workspaces.select(requireText(name, 'Workspace name'));
		},

		async exportWorkspaceBundle(workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			const appConfig = await config.get();
			const ws = appConfig.workspaces[wid];
			return exportWorkspaceBundle(app, wid, {
				name: ws?.name ?? wid,
				...(ws?.description ? { description: ws.description } : {}),
			});
		},

		async importWorkspaceBundle(bundle, workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return importWorkspaceBundle(app, wid, bundle);
		},

		async hasSecret(name) {
			if (!credentials) {
				return false;
			}
			if (credentials.has) {
				return credentials.has(name);
			}
			const value = await credentials.lookup(name);
			return typeof value === 'string' && value.trim().length > 0;
		},

		async setSecret(name, value) {
			await credentials?.set?.(name, value);
		},

		async deleteSecret(name) {
			await credentials?.delete?.(name);
		},

		async logInstanceRepeat(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			const result = await app.instances().logInstanceRepeat(wid, input.category, input.stage, input.id);
			const doc = await app.instances().getInstanceDocument(wid, input.category, input.stage, input.id);
			return {
				...result,
				detail: toInstanceDetail(input.id, input.stage, doc),
			};
		},

		async getSparks(workspaceId) {
			const wid = workspaceId ?? (await this.wid());
			return app.cadence().getSparks(wid);
		},

		async isSpark(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().isSpark(wid, input.category, input.id);
		},

		async addToSparks(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().addToSparks(wid, input.category, input.id);
		},

		async removeFromSparks(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().removeFromSparks(wid, input.category, input.id);
		},

		async completeSpark(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			if (input.stage === REPEATABLE_STAGE) {
				const res = await app.instances().logInstanceRepeat(wid, input.category, input.stage, input.id);
				return { kind: 'repeat', repeatNumber: res.repeatNumber };
			}
			await app.instances().moveInstance(
				wid,
				{ id: input.id, category: input.category, stage: input.stage },
				'completed',
			);
			await app.appendToAuditLog(wid, {
				category: input.category,
				stage: 'completed',
				id: input.id,
				notes: 'spark win',
			});
			await app.cadence().removeFromSparks(wid, input.category, input.id);
			return { kind: 'completed' };
		},

		async getDailyBuckets(input = {}) {
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().getDailyBuckets(wid, input.date ?? todayDateString());
		},

		async addToDailyBucket(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			await app.cadence().addToDailyBucket(wid, input.date ?? todayDateString(), input.bucket, input.category, input.id);
		},

		async removeFromDailyBucket(input) {
			assertCategoryName(input.category);
			const wid = input.workspaceId ?? (await this.wid());
			await app.cadence().removeFromDailyBucket(wid, input.date ?? todayDateString(), input.category, input.id);
		},

		async carryOverPreviousDayBuckets(input = {}) {
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().carryOverPreviousDayBuckets(wid, input.date ?? todayDateString());
		},

		async getCompletedToday(input = {}) {
			const wid = input.workspaceId ?? (await this.wid());
			return app.cadence().getCompletedToday(wid, input.date ?? todayDateString());
		},
	};
}
