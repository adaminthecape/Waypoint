<script setup lang="ts">
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import type { WorkspaceConfig } from '@core/config/app-config.js';
import type { NewWorkspaceInput } from '@/state/workspaceState.js';
import WorkspaceList from '@/components/settings/WorkspaceList.vue';
import AddWorkspaceForm, { type CloudTestStatus } from '@/components/settings/AddWorkspaceForm.vue';

defineProps<{
	workspaces: Record<string, WorkspaceConfig>;
	activeWorkspaceId: string | null;
	cloudStates?: Record<string, CloudConnectionState>;
	loading: boolean;
	testingCloud?: boolean;
	cloudTestResult?: CloudTestStatus | null;
	addResetCount?: number;
}>();

const emit = defineEmits<{
	select: [id: string];
	configure: [id: string];
	remove: [id: string];
	reconnect: [id: string];
	importWorkspace: [];
	add: [payload: NewWorkspaceInput];
	testCloud: [payload: { cloudUrl: string; serverKey: string }];
}>();
</script>

<template>
	<div class="settings-section-stack">
		<WorkspaceList
			:workspaces="workspaces"
			:active-workspace-id="activeWorkspaceId"
			:cloud-states="cloudStates"
			:loading="loading"
			@select="emit('select', $event)"
			@configure="emit('configure', $event)"
			@remove="emit('remove', $event)"
			@reconnect="emit('reconnect', $event)"
			@import-workspace="emit('importWorkspace')"
		/>

		<AddWorkspaceForm
			:loading="loading"
			:testing="testingCloud"
			:test-result="cloudTestResult"
			:reset-count="addResetCount"
			@submit="emit('add', $event)"
			@test="emit('testCloud', $event)"
		/>
	</div>
</template>

<style scoped>
.settings-section-stack {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}
</style>
