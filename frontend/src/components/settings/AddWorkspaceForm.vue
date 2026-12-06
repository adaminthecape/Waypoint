<script setup lang="ts">
import { ref } from 'vue';
import type { NewWorkspaceInput } from '@/state/workspaceState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

defineProps<{
	loading: boolean;
}>();

const emit = defineEmits<{
	submit: [payload: NewWorkspaceInput];
}>();

const mode = ref<'local' | 'cloud'>('local');
const id = ref('');
const name = ref('');
const path = ref('');
const cloudUrl = ref('');
const remoteWorkspaceId = ref('');
const serverKey = ref('');
const description = ref('');
const selectAfterAdd = ref(true);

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
		serverKey.value = '';
	} else {
		emit('submit', {
			type: 'local',
			id: id.value,
			name: name.value,
			path: path.value,
			description: trimmedDescription,
			select: selectAfterAdd.value,
		});
	}
	id.value = '';
	name.value = '';
	path.value = '';
	cloudUrl.value = '';
	remoteWorkspaceId.value = '';
	description.value = '';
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
						Local Folder
					</UiButton>
					<UiButton
						size="sm"
						:variant="mode === 'cloud' ? 'primary' : 'secondary'"
						icon="cloud"
						:disabled="loading"
						@click="mode = 'cloud'"
					>
						Cloud Server
					</UiButton>
				</div>
			</div>

			<form class="form-grid" @submit.prevent="handleSubmit">
				<UiInput
					v-model="id"
					label="Workspace ID"
					placeholder="e.g. personal"
					required
					:disabled="loading"
				/>

				<UiInput
					v-model="name"
					label="Display Name"
					placeholder="e.g. Personal Notes"
					required
					:disabled="loading"
				/>

				<template v-if="mode === 'local'">
					<div class="full-width">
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
							placeholder="Shared LAN server key"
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

				<div class="actions full-width">
					<UiButton type="submit" variant="primary" :loading="loading" :disabled="loading">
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

.mode-toggle {
	display: flex;
	gap: var(--space-xs);
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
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
	justify-content: flex-end;
}
</style>
