<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = defineProps<{
	loading: boolean;
	error?: string | null;
	supportsLocalFolder: boolean;
	webGpuSupported: boolean;
}>();

const emit = defineEmits<{
	createWorkspace: [name: string];
	createSampleWorkspace: [];
	openSettings: [];
}>();

const workspaceName = ref('');

function handleCreate(): void {
	const trimmed = workspaceName.value.trim();
	if (!trimmed) return;
	emit('createWorkspace', trimmed);
}
</script>

<template>
	<div class="welcome-wrap">
		<UiCard padding="lg" class="welcome-card">
			<div class="welcome-header">
				<div class="welcome-icon" aria-hidden="true">
					<AppIcon name="workspace" />
				</div>
				<UiHeading
					:level="1"
					subtitle="Organize tasks into categories, run AI agent pipelines, and use voice input — stored locally in your browser."
				>
					Welcome to Waypoint
				</UiHeading>
			</div>

			<UiBanner v-if="error" variant="error" :message="error" />

			<UiBanner
				v-if="!supportsLocalFolder && !webGpuSupported"
				variant="warning"
				message="WebGPU is not available in this browser. In-browser AI models require Chrome or Edge, though you can still manage tasks or connect a LAN cloud server."
			/>

			<p v-else-if="!supportsLocalFolder" class="ai-ready-note">
				<AppIcon name="assistant" />
				<span>In-browser AI (WebGPU), speech-to-text, and text-to-speech are ready — no API key required.</span>
			</p>

			<form v-if="!supportsLocalFolder" class="create-form" @submit.prevent="handleCreate">
				<UiInput
					v-model="workspaceName"
					label="Create a new workspace"
					placeholder="e.g. Personal, Work, Ideas"
					:disabled="loading"
				/>
				<UiButton
					type="submit"
					variant="primary"
					icon="plus"
					:loading="loading"
					:disabled="loading || !workspaceName.trim()"
				>
					Create Workspace
				</UiButton>
			</form>

			<div class="welcome-actions">
				<UiButton
					variant="secondary"
					icon="play"
					:loading="loading"
					:disabled="loading"
					@click="emit('createSampleWorkspace')"
				>
					Try Sample Workspace
				</UiButton>

				<UiButton
					variant="ghost"
					icon="cog"
					:disabled="loading"
					@click="emit('openSettings')"
				>
					Open App Settings
				</UiButton>
			</div>
		</UiCard>
	</div>
</template>

<style scoped>
.welcome-wrap {
	display: flex;
	justify-content: center;
	padding: var(--space-lg) 0;
}

.welcome-card {
	width: 100%;
	max-width: 36rem;
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.welcome-header {
	display: flex;
	align-items: flex-start;
	gap: var(--space-md);
}

.welcome-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 2.5rem;
	height: 2.5rem;
	border-radius: var(--radius-md);
	background: var(--accent-bg);
	color: var(--accent);
	font-size: 1.15rem;
}

.ai-ready-note {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	margin: 0;
	padding: var(--space-xs) var(--space-sm);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--code-bg);
	color: var(--text);
	font-size: 0.85rem;
}

.create-form {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: var(--space-sm);
}

.create-form > :first-child {
	flex: 1 1 14rem;
}

.welcome-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-xs);
	padding-top: var(--space-xs);
	border-top: 1px solid var(--border);
}
</style>
