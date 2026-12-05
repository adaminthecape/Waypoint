<script setup lang="ts">
import { computed, ref, watch, type DeepReadonly } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { StageAgent } from '@core/llm/types.js';
import { DEFAULT_STAGES } from '@core/pipeline/utils.js';
import type { CategoryAgentEntry } from '@/state/categorySettingsState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import StageListEditor from '@/components/settings/StageListEditor.vue';
import StageTransitionsEditor from '@/components/settings/StageTransitionsEditor.vue';
import SidebarStagesEditor from '@/components/settings/SidebarStagesEditor.vue';
import CategoryTemplateEditor from '@/components/settings/CategoryTemplateEditor.vue';
import CategoryAgentsEditor, {
	type AvailableToolInfo,
} from '@/components/settings/CategoryAgentsEditor.vue';
import CategoryDataEditor from '@/components/settings/CategoryDataEditor.vue';

const props = defineProps<{
	workspaceId: string;
	categoryId: string;
	metadata: DeepReadonly<CategoryMetadata> | null;
	template: string;
	agents: readonly DeepReadonly<CategoryAgentEntry>[];
	availableTools: readonly AvailableToolInfo[];
	data: Record<string, unknown>;
	reminderCount: number;
	loading: boolean;
	saving: boolean;
	savingTemplate?: boolean;
	savedTemplate?: boolean;
	savingAgent?: boolean;
	savingData?: boolean;
	clearingReminders?: boolean;
	saved?: boolean;
	removing?: boolean;
}>();

const emit = defineEmits<{
	save: [metadata: CategoryMetadata];
	saveTemplate: [template: string];
	clearTemplate: [];
	saveAgent: [target: string, agent: StageAgent];
	removeAgent: [target: string];
	setDataEntry: [key: string, value: string];
	removeDataKey: [key: string];
	clearData: [];
	clearReminders: [];
	remove: [];
	openFolder: [];
	back: [];
}>();

const title = ref('');
const description = ref('');
const frequency = ref('');
const starterContent = ref('');
const stages = ref<string[]>([...DEFAULT_STAGES]);
const transitions = ref<Record<string, string[]> | undefined>(undefined);
const sidebarStages = ref<string[] | undefined>(undefined);
const confirmRemoveOpen = ref(false);
const confirmClearRemindersOpen = ref(false);

function syncFromMetadata(meta: DeepReadonly<CategoryMetadata> | null): void {
	title.value = meta?.title ?? '';
	description.value = meta?.description ?? '';
	frequency.value = meta?.frequency ?? '';
	starterContent.value = meta?.starterContent ?? '';
	stages.value = meta?.stages && meta.stages.length > 0 ? [...meta.stages] : [...DEFAULT_STAGES];
	transitions.value = meta?.transitions
		? Object.fromEntries(
				Object.entries(meta.transitions).map(([from, targets]) => [from, [...targets]]),
			)
		: undefined;
	sidebarStages.value = meta?.sidebarStages ? [...meta.sidebarStages] : undefined;
}

watch(
	() => [props.workspaceId, props.categoryId, props.metadata] as const,
	([, , meta]) => {
		syncFromMetadata(meta);
	},
	{ immediate: true },
);

const titleError = computed(() => {
	const trimmed = title.value.trim();
	if (!trimmed) {
		return 'Category title is required.';
	}
	if (/[\r\n]/.test(trimmed)) {
		return 'Category title must be a single line.';
	}
	return null;
});

const isValid = computed(() => !titleError.value && stages.value.length > 0);
const isBusy = computed(() => props.saving || Boolean(props.removing));

function handleStagesUpdate(nextStages: string[]): void {
	stages.value = nextStages;
	const validSet = new Set(nextStages);
	if (transitions.value) {
		const cleaned: Record<string, string[]> = {};
		for (const stage of nextStages) {
			const existing = transitions.value[stage] ?? [];
			cleaned[stage] = existing.filter((target) => target !== stage && validSet.has(target));
		}
		transitions.value = cleaned;
	}
	if (sidebarStages.value !== undefined) {
		const cleaned = sidebarStages.value.filter((stage) => validSet.has(stage));
		sidebarStages.value =
			cleaned.length === nextStages.length && nextStages.every((s) => cleaned.includes(s))
				? undefined
				: cleaned;
	}
}

function handleTransitionsUpdate(nextTransitions: Record<string, string[]> | undefined): void {
	transitions.value = nextTransitions;
}

function handleSidebarStagesUpdate(nextSidebarStages: string[] | undefined): void {
	sidebarStages.value = nextSidebarStages;
}

function handleSave(): void {
	if (!isValid.value) {
		return;
	}
	const trimmedDesc = description.value.trim();
	const trimmedFreq = frequency.value.trim();
	const hasStarterContent = starterContent.value.trim().length > 0;
	emit('save', {
		name: props.categoryId,
		title: title.value.trim(),
		...(trimmedDesc ? { description: trimmedDesc } : { description: undefined }),
		...(trimmedFreq ? { frequency: trimmedFreq } : { frequency: undefined }),
		...(hasStarterContent ? { starterContent: starterContent.value } : { starterContent: undefined }),
		stages: [...stages.value],
		transitions: transitions.value
			? Object.fromEntries(
					Object.entries(transitions.value).map(([from, targets]) => [from, [...targets]]),
				)
			: undefined,
		sidebarStages: sidebarStages.value ? [...sidebarStages.value] : undefined,
	});
}

function handleReset(): void {
	syncFromMetadata(props.metadata);
}

function handleConfirmRemove(): void {
	confirmRemoveOpen.value = false;
	emit('remove');
}

function handleConfirmClearReminders(): void {
	confirmClearRemindersOpen.value = false;
	emit('clearReminders');
}
</script>

<template>
	<div class="category-settings">
		<header class="cat-header">
			<div class="cat-heading">
				<div class="title-row">
					<h1>{{ metadata?.title ?? categoryId }}</h1>
					<code>{{ workspaceId }} / {{ categoryId }}</code>
				</div>
				<p class="subtitle">
					Configure category metadata, stages, template, agents, and data.
				</p>
			</div>

			<div class="header-actions">
				<button
					type="button"
					class="btn-secondary"
					:disabled="loading || isBusy"
					@click="emit('openFolder')"
				>
					<AppIcon name="external-link" />
					<span>Open Folder</span>
				</button>
				<button type="button" class="btn-secondary" @click="emit('back')">
					<AppIcon name="arrow-left" />
					<span>Back</span>
				</button>
			</div>
		</header>

		<p v-if="loading && !metadata" class="status-note">Loading category settings...</p>

		<p v-else-if="!metadata" class="status-note">
			Category "{{ categoryId }}" could not be loaded.
		</p>

		<div v-else class="settings-sections">
			<form class="metadata-form" @submit.prevent="handleSave">
				<section class="settings-card" aria-labelledby="cat-meta-heading">
					<h2 id="cat-meta-heading">Metadata</h2>

					<div class="form-grid">
						<label class="field">
							<span>Category ID</span>
							<input :value="categoryId" type="text" disabled />
						</label>

						<label class="field">
							<span>Title</span>
							<input
								v-model="title"
								type="text"
								placeholder="Category title"
								required
								:disabled="isBusy"
							/>
							<span v-if="titleError" class="field-error">{{ titleError }}</span>
						</label>

						<label class="field">
							<span>Frequency (optional)</span>
							<input
								v-model="frequency"
								type="text"
								placeholder="e.g. daily, weekly, on-demand"
								:disabled="isBusy"
							/>
						</label>

						<label class="field full-width">
							<span>Description (optional)</span>
							<textarea
								v-model="description"
								rows="2"
								placeholder="Describe what tasks in this category represent"
								:disabled="isBusy"
							/>
						</label>

						<label class="field full-width">
							<span>Starter Content (optional)</span>
							<textarea
								v-model="starterContent"
								rows="4"
								placeholder="- **Company:** &#10;- **Role:** &#10;- **Link:** &#10;- **Notes:** "
								:disabled="isBusy"
							/>
							<small class="field-hint">
								Pre-fills the Content box when clicking Add Task in this category.
							</small>
						</label>
					</div>
				</section>

				<section class="settings-card" aria-labelledby="cat-stages-heading">
					<h2 id="cat-stages-heading">Stages</h2>
					<StageListEditor
						:stages="stages"
						:disabled="isBusy"
						@update:stages="handleStagesUpdate"
					/>
				</section>

				<section class="settings-card" aria-labelledby="cat-transitions-heading">
					<h2 id="cat-transitions-heading">Stage Transitions</h2>
					<StageTransitionsEditor
						:stages="stages"
						:transitions="transitions"
						:disabled="isBusy"
						@update:transitions="handleTransitionsUpdate"
					/>
				</section>

				<section class="settings-card" aria-labelledby="cat-sidebar-stages-heading">
					<h2 id="cat-sidebar-stages-heading">Sidebar Stages</h2>
					<SidebarStagesEditor
						:stages="stages"
						:sidebar-stages="sidebarStages"
						:disabled="isBusy"
						@update:sidebar-stages="handleSidebarStagesUpdate"
					/>
				</section>

				<div class="save-bar">
					<div class="action-buttons">
						<button type="submit" class="btn-primary" :disabled="isBusy || !isValid">
							<AppIcon name="save" />
							<span>{{ saving ? 'Saving...' : 'Save Changes' }}</span>
						</button>
						<button type="button" class="btn-secondary" :disabled="isBusy" @click="handleReset">
							<AppIcon name="reset" />
							<span>Reset</span>
						</button>
					</div>

					<span v-if="saved" class="saved-indicator">
						<AppIcon name="check" />
						<span>Saved</span>
					</span>
				</div>
			</form>

			<section class="settings-card" aria-labelledby="cat-template-heading">
				<h2 id="cat-template-heading">Template</h2>
				<CategoryTemplateEditor
					:template="template"
					:disabled="isBusy"
					:saving="savingTemplate"
					:saved="savedTemplate"
					@save="(next) => emit('saveTemplate', next)"
					@clear="emit('clearTemplate')"
				/>
			</section>

			<section class="settings-card" aria-labelledby="cat-agents-heading">
				<h2 id="cat-agents-heading">Agents</h2>
				<CategoryAgentsEditor
					:stages="stages"
					:agents="agents"
					:available-tools="availableTools"
					:disabled="isBusy"
					:saving="savingAgent"
					@save="(target, agent) => emit('saveAgent', target, agent)"
					@remove="(target) => emit('removeAgent', target)"
				/>
			</section>

			<section class="settings-card" aria-labelledby="cat-data-heading">
				<h2 id="cat-data-heading">Category Data</h2>
				<CategoryDataEditor
					:data="data"
					:disabled="isBusy"
					:saving="savingData"
					@set-entry="(k, v) => emit('setDataEntry', k, v)"
					@remove-key="(k) => emit('removeDataKey', k)"
					@clear="emit('clearData')"
				/>
			</section>

			<section class="settings-card danger-zone" aria-labelledby="cat-danger-heading">
				<h2 id="cat-danger-heading">Danger Zone</h2>

				<div class="danger-row">
					<div>
						<h3 class="danger-subtitle">Clear All Reminders</h3>
						<p class="danger-desc">
							Remove all {{ reminderCount }}
							{{ reminderCount === 1 ? 'reminder' : 'reminders' }} stored in
							<code>reminders.json</code> for this category.
						</p>
					</div>
					<button
						type="button"
						class="btn-danger"
						:disabled="isBusy || clearingReminders || reminderCount === 0"
						@click="confirmClearRemindersOpen = true"
					>
						<AppIcon name="trash" />
						<span>{{ clearingReminders ? 'Clearing...' : 'Clear All Reminders' }}</span>
					</button>
				</div>

				<div class="danger-divider" />

				<div class="danger-row">
					<div>
						<h3 class="danger-subtitle">Remove Category</h3>
						<p class="danger-desc">
							Removing this category permanently deletes its metadata, tasks, agents, and chat
							history from the workspace folder.
						</p>
					</div>
					<button
						type="button"
						class="btn-danger"
						:disabled="isBusy"
						@click="confirmRemoveOpen = true"
					>
						<AppIcon name="trash" />
						<span>{{ removing ? 'Removing...' : 'Remove Category' }}</span>
					</button>
				</div>
			</section>
		</div>

		<ConfirmDialog
			:open="confirmClearRemindersOpen"
			title="Clear All Reminders"
			:message="`Are you sure you want to clear all ${reminderCount} reminders in '${metadata?.title ?? categoryId}'?`"
			confirm-label="Clear Reminders"
			cancel-label="Cancel"
			destructive
			:loading="clearingReminders"
			@confirm="handleConfirmClearReminders"
			@cancel="confirmClearRemindersOpen = false"
		/>

		<ConfirmDialog
			:open="confirmRemoveOpen"
			title="Remove Category"
			:message="`Are you sure you want to remove '${metadata?.title ?? categoryId}'? This will permanently delete the category folder and all tasks inside it.`"
			confirm-label="Remove Category"
			cancel-label="Cancel"
			destructive
			:loading="removing"
			@confirm="handleConfirmRemove"
			@cancel="confirmRemoveOpen = false"
		/>
	</div>
</template>

<style scoped>
.category-settings {
	display: flex;
	flex-direction: column;
	gap: 1.25rem;
	text-align: left;
}

.cat-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
}

.cat-heading {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.cat-header h1 {
	margin: 0;
	font-size: 1.5rem;
	letter-spacing: -0.02em;
}

.subtitle {
	margin: 0;
	font-size: 0.9rem;
}

.header-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.settings-sections,
.metadata-form {
	display: flex;
	flex-direction: column;
	gap: 1.15rem;
}

.settings-card {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	padding: 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.settings-card h2 {
	margin: 0;
	font-size: 1.1rem;
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: 0.85rem;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 0.3rem;
	font-size: 0.85rem;
}

.field span {
	color: var(--text-h);
	font-weight: 500;
}

.field-hint {
	font-size: 0.8rem;
	opacity: 0.8;
}

.field input,
.field textarea {
	padding: 0.45rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
}

.field input:disabled {
	opacity: 0.65;
}

.field input:focus,
.field textarea:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.field-error {
	color: #dc2626;
	font-size: 0.8rem;
}

.full-width {
	grid-column: 1 / -1;
}

.save-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.action-buttons {
	display: flex;
	gap: 0.5rem;
}

.saved-indicator {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.85rem;
	color: var(--accent);
	font-weight: 500;
}

.danger-zone {
	border-color: rgba(239, 68, 68, 0.45);
}

.danger-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 1rem;
	flex-wrap: wrap;
}

.danger-subtitle {
	margin: 0;
	font-size: 0.95rem;
	color: var(--text-h);
}

.danger-desc {
	margin: 0.25rem 0 0;
	font-size: 0.86rem;
}

.danger-divider {
	height: 1px;
	background: var(--border);
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.btn-danger {
	border-color: #ef4444;
	background: rgba(239, 68, 68, 0.12);
	color: #dc2626;
	font-weight: 500;
	flex-shrink: 0;
}

.btn-danger:hover:not(:disabled) {
	border-color: #dc2626;
	background: rgba(239, 68, 68, 0.2);
}
</style>
