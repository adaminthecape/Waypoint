<script setup lang="ts">
import { ref, watch } from 'vue';
import { canOpenLocalFolder } from '@/services/platform.js';
import { useSettingsState } from '@/state/settingsState.js';
import { slugifyWorkspaceId, type NewWorkspaceInput } from '@/state/workspaceState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

export interface CloudTestStatus {
	ok: boolean;
	message: string;
}

const props = defineProps<{
	loading: boolean;
	testing?: boolean;
	testResult?: CloudTestStatus | null;
	resetCount?: number;
}>();

const emit = defineEmits<{
	submit: [payload: NewWorkspaceInput];
	test: [payload: { cloudUrl: string; serverKey: string }];
}>();

const supportsLocalFolder = canOpenLocalFolder();
const { settings } = useSettingsState();

const mode = ref<'local' | 'cloud'>('local');
const id = ref('');
const name = ref('');
const path = ref('');
const cloudUrl = ref('');
const remoteWorkspaceId = ref('');
const serverKey = ref('');
const description = ref('');
const selectAfterAdd = ref(true);

watch(
	() => props.resetCount,
	() => {
		id.value = '';
		name.value = '';
		path.value = '';
		cloudUrl.value = '';
		remoteWorkspaceId.value = '';
		serverKey.value = '';
		description.value = '';
	},
);

function handleTest(): void {
	emit('test', {
		cloudUrl: cloudUrl.value,
		serverKey: serverKey.value,
	});
}

function handleSubmit(): void {
	const trimmedDescription = description.value.trim() || undefined;
	if (mode.value === 'cloud') {
		emit('submit', {
			type: 'cloud',
			id: id.value,
			name: name.value,
			cloudUrl: cloudUrl.value,
			remoteWorkspaceId: remoteWorkspaceId.value.trim() || id.value.trim(),
			serverKey: serverKey.value,
			description: trimmedDescription,
			select: selectAfterAdd.value,
		});
	} else {
		const useSimpleBrowserMode = !supportsLocalFolder;
		const existingIds = Object.keys(settings.value?.workspaces ?? {});
		const resolvedId = useSimpleBrowserMode
			? slugifyWorkspaceId(name.value, existingIds)
			: id.value;
		const resolvedPath = useSimpleBrowserMode ? `/${resolvedId}` : path.value;
		emit('submit', {
			type: 'local',
			id: resolvedId,
			name: name.value,
			path: resolvedPath,
			description: trimmedDescription,
			select: selectAfterAdd.value,
		});
	}
}
</script>

<template>
	<UiCard padding="md">
		<section class="add-workspace" aria-labelledby="add-workspace-heading">
			<div class="header-row">
				<UiHeading id="add-workspace-heading" :level="2">Add Workspace</UiHeading>
				<div class="mode-toggle" role="group" aria-label="Workspace source">
					<UiButton
						size="sm"
						:variant="mode === 'local' ? 'primary' : 'secondary'"
						icon="folder"
						:disabled="loading"
						@click="mode = 'local'"
					>
						{{ supportsLocalFolder ? 'Local Folder' : 'Browser Storage' }}
					</UiButton>
					<UiButton
						size="sm"
						:variant="mode === 'cloud' ? 'primary' : 'secondary'"
						icon="cloud"
						:disabled="loading"
						@click="mode = 'cloud'"
					>
						{{ supportsLocalFolder ? 'Cloud Server' : 'Self-Hosted (LAN)' }}
					</UiButton>
				</div>
			</div>

			<p v-if="mode === 'cloud' && !supportsLocalFolder" class="self-hosted-note">
				Advanced: connects to a self-hosted Waypoint LAN server you run yourself (not a hosted cloud service).
			</p>

			<form class="form-grid" @submit.prevent="handleSubmit">
				<UiInput
					v-if="supportsLocalFolder || mode === 'cloud'"
					v-model="id"
					label="Workspace ID"
					placeholder="e.g. personal"
					required
					:disabled="loading"
				/>

				<UiInput
					v-model="name"
					:label="supportsLocalFolder || mode === 'cloud' ? 'Display Name' : 'Workspace Name'"
					placeholder="e.g. Personal Notes"
					required
					:disabled="loading"
				/>

				<template v-if="mode === 'local'">
					<div v-if="supportsLocalFolder" class="full-width">
						<UiInput
							v-model="path"
							label="Folder Path"
							placeholder="e.g. D:\Notes\personal"
							required
							:disabled="loading"
						/>
					</div>
				</template>

				<template v-else>
					<UiInput
						v-model="cloudUrl"
						label="Server URL"
						placeholder="e.g. http://192.168.1.50:3200"
						required
						:disabled="loading"
					/>
					<UiInput
						v-model="remoteWorkspaceId"
						label="Server Workspace ID (optional)"
						placeholder="Defaults to Workspace ID"
						:disabled="loading"
					/>
					<div class="full-width">
						<UiInput
							v-model="serverKey"
							type="password"
							label="Server Key"
							placeholder="Server password"
							required
							:disabled="loading"
						/>
					</div>
				</template>

				<div class="full-width">
					<UiInput
						v-model="description"
						label="Description (optional)"
						placeholder="Short description of this workspace"
						:disabled="loading"
					/>
				</div>

				<label class="checkbox-field full-width">
					<input v-model="selectAfterAdd" type="checkbox" :disabled="loading" />
					<span>Select this workspace after adding</span>
				</label>

				<div v-if="mode === 'cloud' && testResult" class="full-width">
					<UiBanner
						:variant="testResult.ok ? 'success' : 'error'"
						:message="testResult.message"
					/>
				</div>

				<div class="actions full-width">
					<UiButton
						v-if="mode === 'cloud'"
						type="button"
						variant="secondary"
						icon="plug"
						:loading="testing"
						:disabled="loading || testing || !cloudUrl.trim() || !serverKey"
						@click="handleTest"
					>
						{{ testing ? 'Testing...' : 'Test Connection' }}
					</UiButton>
					<UiButton type="submit" variant="primary" :loading="loading" :disabled="loading || testing">
						<AppIcon v-if="mode === 'cloud'" name="cloud" />
						{{ mode === 'cloud' ? 'Connect & Add Cloud Workspace' : 'Add Workspace' }}
					</UiButton>
				</div>
			</form>
		</section>
	</UiCard>
</template>

<style scoped>
.add-workspace {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	text-align: left;
}

.header-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.self-hosted-note {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
	line-height: 1.4;
}

.mode-toggle {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
	gap: var(--space-sm);
}

.full-width {
	grid-column: 1 / -1;
}

.checkbox-field {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	font-size: 0.9rem;
	color: var(--text);
	cursor: pointer;
}

.actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: var(--space-xs);
}
</style>
