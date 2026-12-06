<script setup lang="ts">
import { computed, ref, watch, type DeepReadonly } from 'vue';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import AppIcon from '@/components/common/AppIcon.vue';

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
	configureCategory: [categoryId: string];
	back: [];
}>();

const name = ref('');
const path = ref('');
const cloudUrl = ref('');
const remoteWorkspaceId = ref('');
const description = ref('');

const isCloud = computed(() => Boolean(props.workspace && isCloudWorkspace(props.workspace)));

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
		<header class="ws-header">
			<div class="ws-heading">
				<div class="title-row">
					<h1>{{ workspace?.name ?? workspaceId }}</h1>
					<code>{{ workspaceId }}</code>
					<span v-if="isActive" class="active-badge">Active</span>
				</div>
				<p class="subtitle">Configure workspace-level settings and categories.</p>
			</div>

			<div class="header-actions">
				<button
					type="button"
					class="btn-secondary"
					:disabled="loading || !workspace"
					@click="emit('openFolder')"
				>
					<AppIcon name="external-link" />
					<span>Open Folder</span>
				</button>
				<button
					v-if="!isActive && workspace"
					type="button"
					class="btn-secondary"
					:disabled="loading"
					@click="emit('select')"
				>
					Set Active
				</button>
				<button type="button" class="btn-secondary" @click="emit('back')">
					<AppIcon name="arrow-left" />
					<span>Back</span>
				</button>
			</div>
		</header>

		<p v-if="!workspace" class="empty-note">
			Workspace "{{ workspaceId }}" was not found in app settings.
		</p>

		<template v-else>
			<section class="settings-card" aria-labelledby="ws-general-heading">
				<h2 id="ws-general-heading">General</h2>

				<form class="form-grid" @submit.prevent="handleSubmit">
					<label class="field">
						<span>Workspace ID</span>
						<input :value="workspaceId" type="text" disabled />
					</label>

					<label class="field">
						<span>Display Name</span>
						<input
							v-model="name"
							type="text"
							placeholder="Workspace display name"
							required
							:disabled="loading || saving"
						/>
					</label>

					<template v-if="isCloud">
						<label class="field">
							<span>Server URL</span>
							<input
								v-model="cloudUrl"
								type="text"
								placeholder="http://192.168.1.50:3200"
								required
								:disabled="loading || saving"
							/>
						</label>
						<label class="field">
							<span>Server Workspace ID</span>
							<input
								v-model="remoteWorkspaceId"
								type="text"
								placeholder="Remote workspace id"
								required
								:disabled="loading || saving"
							/>
						</label>
					</template>
					<label v-else class="field full-width">
						<span>Folder Path</span>
						<input
							v-model="path"
							type="text"
							placeholder="Path to workspace folder"
							required
							:disabled="loading || saving"
						/>
					</label>

					<label class="field full-width">
						<span>Description (optional)</span>
						<textarea
							v-model="description"
							rows="2"
							placeholder="Short description of this workspace"
							:disabled="loading || saving"
						/>
					</label>

					<div class="form-actions full-width">
						<div class="action-buttons">
							<button
								type="submit"
								class="btn-primary"
								:disabled="loading || saving || !isValid || !isDirty"
							>
								<AppIcon name="save" />
								<span>{{ saving ? 'Saving...' : 'Save Changes' }}</span>
							</button>
							<button
								type="button"
								class="btn-secondary"
								:disabled="loading || saving || !isDirty"
								@click="handleReset"
							>
								<AppIcon name="reset" />
								<span>Reset</span>
							</button>
						</div>

						<span v-if="saved && !isDirty" class="saved-indicator">
							<AppIcon name="check" />
							<span>Saved</span>
						</span>
					</div>
				</form>
			</section>

			<section class="settings-card" aria-labelledby="ws-categories-heading">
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
						<button
							type="button"
							class="btn-secondary"
							@click="emit('configureCategory', catId(cat))"
						>
							<AppIcon name="cog" />
							<span>Configure</span>
						</button>
					</li>
				</ul>
			</section>

			<section class="settings-card" aria-labelledby="ws-advanced-heading">
				<h2 id="ws-advanced-heading">Workspace Options</h2>
				<p class="muted-note">
					Additional workspace-level defaults and runner options will appear here as they are
					added.
				</p>
			</section>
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

.active-badge {
	font-size: 0.75rem;
	font-weight: 600;
	padding: 0.1rem 0.5rem;
	border-radius: var(--radius-pill);
	background: var(--accent);
	color: var(--bg);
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
</style>
