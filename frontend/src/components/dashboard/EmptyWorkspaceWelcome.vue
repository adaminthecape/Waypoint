<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ThemeDropdown from '@/components/theme/ThemeDropdown.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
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

const workspaceName = ref('My Workspace');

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
					<img src="/favicon.svg" alt="" class="menu-btn-logo" />
				</div>
				<UiHeading
					:level="1"
					align="center"
					subtitle="Organize tasks, automate workflows with AI, and capture ideas by voice — saved privately in your browser."
				>
					Welcome to Waypoint
				</UiHeading>
			</div>

			<UiBanner v-if="error" variant="error" :message="error" />

			<UiBanner
				v-if="!supportsLocalFolder && !webGpuSupported"
				variant="warning"
				message="Built-in AI features aren't supported in this browser. Use Chrome or Edge for on-device AI, or continue managing tasks here."
			/>

			<div v-else-if="!supportsLocalFolder" class="ai-ready-note">
				<div class="ai-ready-header">
					<UiBadge variant="accent">Private &amp; Built-in</UiBadge>
				</div>
				<p class="ai-ready-copy">
					<AppIcon name="assistant" class="ai-ready-icon" />
					<span>Smart AI assistant and voice features run privately right in your browser — no account or setup required.</span>
				</p>
			</div>

			<form v-if="!supportsLocalFolder" class="flex flex-col sm:flex-row sm:items-end gap-3" @submit.prevent="handleCreate">
				<UiInput
					v-model="workspaceName"
					class="w-full sm:flex-1"
					label="Create a new workspace"
					placeholder="e.g. Personal, Work, Ideas"
					:disabled="loading"
				/>
				<UiButton
					type="submit"
					class="w-full sm:w-auto sm:shrink-0"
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
					variant="secondary"
					icon="cog"
					:disabled="loading"
					@click="emit('openSettings')"
				>
					Open App Settings
				</UiButton>
			</div>
			<ThemeDropdown class="theme-dropdown" :disabled="loading" />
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
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: var(--space-sm);
}

.welcome-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	width: 3.75rem;
	height: 3.75rem;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--accent);
	font-size: 1.25rem;
}

.ai-ready-note {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	margin: 0;
	padding: var(--space-md) var(--space-md);
	border-radius: var(--radius-md);
	border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
	background: color-mix(in srgb, var(--accent) 8%, var(--code-bg));
	color: var(--text-h);
	font-size: 0.85rem;
}

.ai-ready-header {
	display: flex;
	align-items: center;
}

.ai-ready-copy {
	display: flex;
	align-items: flex-start;
	gap: var(--space-xs);
	margin: 0;
	line-height: 1.45;
}

.ai-ready-icon {
	color: var(--accent);
	margin-top: 0.15rem;
	flex-shrink: 0;
}

.welcome-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: var(--space-xs);
	padding-top: var(--space-lg);
	border-top: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
}

.theme-dropdown {
	width: 80%;
	margin: 0 auto;
	margin-top: var(--space-md);
}
</style>
