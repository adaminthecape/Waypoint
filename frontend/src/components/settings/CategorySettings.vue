<script setup lang="ts">
import { computed, ref, watch, type DeepReadonly } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { StageAgent } from '@core/llm/types.js';
import { DEFAULT_STAGES } from '@core/pipeline/utils.js';
import type { CategoryAgentEntry } from '@/state/categorySettingsState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCategorizedNav from '@/components/ui/UiCategorizedNav.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import { canOpenLocalFolder } from '@/services/platform.js';
import { type AvailableToolInfo } from '@/components/settings/CategoryAgentsEditor.vue';
import {
	CATEGORY_SETTINGS_CATEGORIES,
	CATEGORY_SETTINGS_SEARCH_ITEMS,
	type CategorySettingsCategoryId,
} from '@/components/settings/categorySettingsRegistry.js';
import CategoryMetadataSection from '@/components/settings/sections/CategoryMetadataSection.vue';
import CategoryStagesSection from '@/components/settings/sections/CategoryStagesSection.vue';
import CategoryTemplateSection from '@/components/settings/sections/CategoryTemplateSection.vue';
import CategoryAgentsSection from '@/components/settings/sections/CategoryAgentsSection.vue';
import CategoryDataSection from '@/components/settings/sections/CategoryDataSection.vue';
import CategoryDangerSection from '@/components/settings/sections/CategoryDangerSection.vue';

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

const activeCategory = ref<CategorySettingsCategoryId>('general');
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
	() => [props.workspaceId, props.categoryId] as const,
	() => {
		activeCategory.value = 'general';
	},
);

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
const showOpenFolder = computed(() => canOpenLocalFolder());

const headerActions = computed<PageHeaderAction[]>(() => {
	if (!showOpenFolder.value) {
		return [];
	}
	return [
		{
			id: 'open-folder',
			label: 'Open Folder',
			icon: 'external-link',
			variant: 'secondary',
			disabled: props.loading || isBusy.value,
			onClick: () => emit('openFolder'),
		},
	];
});

function handleSelectCategory(categoryId: string): void {
	activeCategory.value = categoryId as CategorySettingsCategoryId;
}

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
		<UiPageHeader
			:title="metadata?.title ?? categoryId"
			:code-badge="`${workspaceId} / ${categoryId}`"
			:actions="headerActions"
		/>

		<p v-if="loading && !metadata" class="status-note">Loading category settings...</p>

		<p v-else-if="!metadata" class="status-note">
			Category "{{ categoryId }}" could not be loaded.
		</p>

		<UiCategorizedNav
			v-else
			:model-value="activeCategory"
			:categories="CATEGORY_SETTINGS_CATEGORIES"
			:search-items="CATEGORY_SETTINGS_SEARCH_ITEMS"
			search-placeholder="Search category settings..."
			empty-search-text="No matching category settings found."
			nav-label="Category settings categories"
			@update:model-value="handleSelectCategory"
		>
			<form
				v-if="activeCategory === 'general' || activeCategory === 'stages'"
				class="metadata-form"
				@submit.prevent="handleSave"
			>
				<CategoryMetadataSection
					v-if="activeCategory === 'general'"
					:category-id="categoryId"
					:title="title"
					:frequency="frequency"
					:description="description"
					:starter-content="starterContent"
					:title-error="titleError"
					:disabled="isBusy"
					@update:title="title = $event"
					@update:frequency="frequency = $event"
					@update:description="description = $event"
					@update:starter-content="starterContent = $event"
				/>

				<CategoryStagesSection
					v-else
					:stages="stages"
					:transitions="transitions"
					:sidebar-stages="sidebarStages"
					:disabled="isBusy"
					@update:stages="handleStagesUpdate"
					@update:transitions="handleTransitionsUpdate"
					@update:sidebar-stages="handleSidebarStagesUpdate"
				/>

				<div class="save-bar">
					<div class="action-buttons">
						<UiButton
							type="submit"
							variant="primary"
							size="sm"
							icon="save"
							:label="saving ? 'Saving...' : 'Save Changes'"
							:disabled="isBusy || !isValid"
						/>
						<UiButton
							variant="secondary"
							size="sm"
							icon="reset"
							label="Reset"
							:disabled="isBusy"
							@click="handleReset"
						/>
					</div>

					<span v-if="saved" class="saved-indicator">
						<AppIcon name="check" />
						<span>Saved</span>
					</span>
				</div>
			</form>

			<CategoryTemplateSection
				v-else-if="activeCategory === 'template'"
				:template="template"
				:disabled="isBusy"
				:saving="savingTemplate"
				:saved="savedTemplate"
				@save="(next) => emit('saveTemplate', next)"
				@clear="emit('clearTemplate')"
			/>

			<CategoryAgentsSection
				v-else-if="activeCategory === 'agents'"
				:stages="stages"
				:agents="agents"
				:available-tools="availableTools"
				:disabled="isBusy"
				:saving="savingAgent"
				@save="(target, agent) => emit('saveAgent', target, agent)"
				@remove="(target) => emit('removeAgent', target)"
			/>

			<CategoryDataSection
				v-else-if="activeCategory === 'data'"
				:data="data"
				:disabled="isBusy"
				:saving="savingData"
				@set-entry="(k, v) => emit('setDataEntry', k, v)"
				@remove-key="(k) => emit('removeDataKey', k)"
				@clear="emit('clearData')"
			/>

			<CategoryDangerSection
				v-else-if="activeCategory === 'danger'"
				:reminder-count="reminderCount"
				:disabled="isBusy"
				:clearing-reminders="clearingReminders"
				:removing="removing"
				@clear-reminders="confirmClearRemindersOpen = true"
				@remove="confirmRemoveOpen = true"
			/>
		</UiCategorizedNav>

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
	gap: var(--space-lg);
	text-align: left;
}

.metadata-form {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.save-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	flex-wrap: wrap;
}

.action-buttons {
	display: flex;
	gap: var(--space-xs);
}

.saved-indicator {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.85rem;
	color: var(--accent);
	font-weight: 500;
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
}
</style>
