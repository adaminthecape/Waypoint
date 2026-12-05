<script setup lang="ts">
import type { WorkspaceConfig } from '@core/config/app-config.js';
import type { NewWorkspaceInput } from '@/state/appState.js';
import WorkspaceList from '@/components/settings/WorkspaceList.vue';
import AddWorkspaceForm from '@/components/settings/AddWorkspaceForm.vue';

defineProps<{
	workspaces: Record<string, WorkspaceConfig>;
	activeWorkspaceId: string | null;
	loading: boolean;
}>();

const emit = defineEmits<{
	select: [id: string];
	configure: [id: string];
	remove: [id: string];
	add: [payload: NewWorkspaceInput];
}>();
</script>

<template>
	<div class="settings-section-stack">
		<WorkspaceList
			:workspaces="workspaces"
			:active-workspace-id="activeWorkspaceId"
			:loading="loading"
			@select="emit('select', $event)"
			@configure="emit('configure', $event)"
			@remove="emit('remove', $event)"
		/>

		<AddWorkspaceForm :loading="loading" @submit="emit('add', $event)" />
	</div>
</template>

<style scoped>
.settings-section-stack {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}
</style>
