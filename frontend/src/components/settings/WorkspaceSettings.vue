<script setup lang="ts">
import { computed, ref, watch, type DeepReadonly } from 'vue';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import { canOpenLocalFolder } from '@/services/platform.js';

const props = defineProps<{
	workspaceId: string;
	workspace: WorkspaceConfig | null;
	isActive: boolean;
	categories: readonly DeepReadonly<CategoryMetadata>[];
	loading: boolean;
	saving?: boolean;
	saved?: boolean;
}>();

const emit = defineEmits<{
	save: [payload: WorkspaceConfig];
	select: [];
	openFolder: [];
	exportWorkspace: [];
	configureCategory: [categoryId: string];
	back: [];
}>();

const name = ref('');
const path = ref('');
const cloudUrl = ref('');
const remoteWorkspaceId = ref('');
const description = ref('');

const isCloud = computed(() => Boolean(props.workspace && isCloudWorkspace(props.workspace)));
const showOpenFolder = computed(() => canOpenLocalFolder() && !isCloud.value);

const headerActions = computed<PageHeaderAction[]>(() => {
	const actions: PageHeaderAction[] = [];
	if (showOpenFolder.value) {
		actions.push({
			id: 'open-folder',
			label: 'Open Folder',
			icon: 'external-link',
			variant: 'secondary',
			disabled: props.loading || !props.workspace,
			onClick: () => emit('openFolder'),
		});
	}
	if (props.workspace && !isCloud.value) {
		actions.push({
			id: 'export-workspace',
			label: 'Export JSON',
			icon: 'save',
			variant: 'secondary',
			disabled: props.loading,
			onClick: () => emit('exportWorkspace'),
		});
	}
	if (!props.isActive && props.workspace) {
		actions.push({
			id: 'set-active',
			label: 'Set Active',
			variant: 'secondary',
			disabled: props.loading,
			onClick: () => emit('select'),
		});
	}
	return actions;
});

function syncForm(ws: WorkspaceConfig | null): void {
	name.value = ws?.name ?? '';
	if (ws && isCloudWorkspace(ws)) {
		path.value = '';
		cloudUrl.value = ws.cloudUrl;
		remoteWorkspaceId.value = ws.remoteWorkspaceId;
	} else {
		path.value = ws?.path ?? '';
		cloudUrl.value = '';
		remoteWorkspaceId.value = '';
	}
	description.value = ws?.description ?? '';
}

watch(
	() => [props.workspaceId, props.workspace] as const,
	([, ws]) => {
		syncForm(ws);
	},
	{ immediate: true },
);

const isDirty = computed(() => {
	if (!props.workspace) {
		return false;
	}
	const baseDirty =
		name.value.trim() !== props.workspace.name ||
		description.value.trim() !== (props.workspace.description ?? '');
	if (isCloudWorkspace(props.workspace)) {
		return (
			baseDirty ||
			cloudUrl.value.trim() !== props.workspace.cloudUrl ||
			remoteWorkspaceId.value.trim() !== props.workspace.remoteWorkspaceId
		);
	}
	return baseDirty || path.value.trim() !== props.workspace.path;
});

const isValid = computed(() => {
	if (!name.value.trim()) {
		return false;
	}
	if (isCloud.value) {
		return Boolean(cloudUrl.value.trim() && remoteWorkspaceId.value.trim());
	}
	return Boolean(path.value.trim());
});

function handleSubmit(): void {
	if (!isValid.value || !props.workspace) {
		return;
	}
	const trimmedDescription = description.value.trim();
	if (isCloudWorkspace(props.workspace)) {
		emit('save', {
			type: 'cloud',
			name: name.value.trim(),
			cloudUrl: cloudUrl.value.trim().replace(/\/+$/, ''),
			remoteWorkspaceId: remoteWorkspaceId.value.trim(),
			credential_ref: props.workspace.credential_ref,
			...(trimmedDescription ? { description: trimmedDescription } : {}),
		});
		return;
	}
	emit('save', {
		name: name.value.trim(),
		path: path.value.trim(),
		...(trimmedDescription ? { description: trimmedDescription } : {}),
	});
}

function handleReset(): void {
	syncForm(props.workspace);
}

function catId(category: DeepReadonly<CategoryMetadata>): string {
	return category.name ?? category.title;
}
</script>

<template>
	<div class="workspace-settings">
		<UiPageHeader
			icon="cog"
			:title="workspace?.name ?? workspaceId"
			:code-badge="workspaceId"
			:badge="isActive ? 'Active' : undefined"
			:actions="headerActions"
		/>

		<p v-if="!workspace" class="empty-note">
			Workspace "{{ workspaceId }}" was not found in app settings.
		</p>

		<template v-else>
			<UiCard padding="md" accent-color="var(--accent)" class="settings-card" aria-labelledby="ws-general-heading">
				<h2 id="ws-general-heading">General</h2>

				<form class="form-grid" @submit.prevent="handleSubmit">
					<UiInput :model-value="workspaceId" label="Workspace ID" disabled />

					<UiInput
						v-model="name"
						label="Display Name"
						placeholder="Workspace display name"
						required
						:disabled="loading || saving"
					/>

					<template v-if="isCloud">
						<UiInput
							v-model="cloudUrl"
							label="Server URL"
							placeholder="https://cloud.example.com"
							required
							:disabled="loading || saving"
						/>
						<UiInput
							v-model="remoteWorkspaceId"
							label="Server Workspace ID"
							placeholder="Remote workspace id"
							required
							:disabled="loading || saving"
						/>
					</template>
					<UiInput
						v-else-if="showOpenFolder"
						v-model="path"
						class="full-width"
						label="Folder Path"
						placeholder="Path to workspace folder"
						required
						:disabled="loading || saving"
					/>

					<UiTextarea
						v-model="description"
						class="full-width"
						label="Description (optional)"
						:rows="2"
						placeholder="Short description of this workspace"
						:disabled="loading || saving"
					/>

					<div class="form-actions full-width">
						<div class="action-buttons">
							<UiButton
								type="submit"
								variant="primary"
								size="sm"
								icon="save"
								:label="saving ? 'Saving...' : 'Save Changes'"
								:disabled="loading || saving || !isValid || !isDirty"
							/>
							<UiButton
								variant="secondary"
								size="sm"
								icon="reset"
								label="Reset"
								:disabled="loading || saving || !isDirty"
								@click="handleReset"
							/>
						</div>

						<span v-if="saved && !isDirty" class="saved-indicator">
							<AppIcon name="check" />
							<span>Saved</span>
						</span>
					</div>
				</form>
			</UiCard>

			<UiCard padding="md" class="settings-card" aria-labelledby="ws-categories-heading">
				<h2 id="ws-categories-heading">Categories</h2>
				<p v-if="categories.length === 0" class="muted-note">
					No categories found in this workspace.
				</p>
				<ul v-else class="category-list">
					<li v-for="cat in categories" :key="catId(cat)" class="category-item">
						<div class="category-info">
							<div class="category-title-row">
								<strong>{{ cat.title }}</strong>
								<code>{{ catId(cat) }}</code>
							</div>
							<p v-if="cat.description" class="category-desc">{{ cat.description }}</p>
						</div>
						<UiButton
							variant="secondary"
							size="sm"
							icon="cog"
							label="Configure"
							@click="emit('configureCategory', catId(cat))"
						/>
					</li>
				</ul>
			</UiCard>
		</template>
	</div>
</template>

<style scoped>
.workspace-settings {
	display: flex;
	flex-direction: column;
	gap: 1.25rem;
	text-align: left;
}

.ws-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
}

.ws-heading {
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

.ws-header h1 {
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

.settings-card {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
}

.settings-card h2 {
	margin: 0;
	font-size: 1.1rem;
	padding-bottom: 0.55rem;
	border-bottom: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: 0.85rem;
}

.full-width {
	grid-column: 1 / -1;
}

.form-actions {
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

.category-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.55rem;
}

.category-item {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.75rem;
	padding: 0.65rem 0.8rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: color-mix(in srgb, var(--bg) 55%, transparent);
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.category-item:hover {
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent-bg) 45%, var(--bg));
}

.category-info {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	min-width: 0;
}

.category-title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.5rem;
	color: var(--text-h);
}

.category-desc {
	margin: 0;
	font-size: 0.84rem;
}

.empty-note,
.muted-note {
	margin: 0;
	font-size: 0.88rem;
	opacity: 0.8;
}
</style>
