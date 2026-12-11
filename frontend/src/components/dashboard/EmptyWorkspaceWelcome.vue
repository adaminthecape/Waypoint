<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { APP_META } from '@/config/appMeta';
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
	importWorkspace: [];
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
					<img :src="APP_META.logoSrc" alt="" class="menu-btn-logo" />
				</div>
				<UiHeading
					:level="1"
					align="center"
					subtitle="A structured task organizer with custom categories, stages, and AI helpers at every step — running privately in your browser."
				>
					Welcome to Waypoint
				</UiHeading>
			</div>

			<div class="pipeline-steps" aria-label="How Waypoint works">
				<div class="pipeline-step">
					<AppIcon name="category" class="step-icon" />
					<div>
						<strong>Organized Categories</strong>
						<span>Each category has its own stages, task templates, and shared notes.</span>
					</div>
				</div>
				<div class="pipeline-step">
					<AppIcon name="assistant" class="step-icon" />
					<div>
						<strong>AI Helpers at Every Step</strong>
						<span>Tasks move from pending to active and completed with helpful AI assistants and task chat.</span>
					</div>
				</div>
				<div class="pipeline-step">
					<AppIcon name="save" class="step-icon" />
					<div>
						<strong>Private Browser Storage</strong>
						<span>Saved right in your browser with no account needed. Export anytime to move to the Desktop app.</span>
					</div>
				</div>
			</div>

			<UiBanner v-if="error" variant="error" :message="error" />

			<UiBanner
				v-if="!supportsLocalFolder && !webGpuSupported"
				variant="warning"
				message="In-browser WebGPU AI preview isn't supported in this browser. You can still organize tasks and explore workflows, or use Chrome/Edge or the Desktop app for AI features."
			/>

			<div v-else-if="!supportsLocalFolder" class="ai-ready-note">
				<div class="ai-ready-header">
					<UiBadge variant="accent">Browser Demo</UiBadge>
				</div>
				<p class="ai-ready-copy">
					<AppIcon name="assistant" class="ai-ready-icon" />
					<span>Includes a lightweight offline AI preview (WebGPU) and local Whisper voice input. For full-power local or cloud AI models, export your workspace to the Desktop app.</span>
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
					Explore Sample Workspace
				</UiButton>

				<UiButton
					variant="secondary"
					icon="folder-open"
					:disabled="loading"
					@click="emit('importWorkspace')"
				>
					Import Workspace
				</UiButton>

				<UiButton
					variant="secondary"
					icon="cog"
					:disabled="loading"
					@click="emit('openSettings')"
				>
					App Settings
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

.pipeline-steps {
	display: grid;
	gap: var(--space-xs);
}

.pipeline-step {
	display: flex;
	align-items: flex-start;
	gap: var(--space-sm);
	padding: var(--space-sm) var(--space-md);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	font-size: 0.85rem;
	line-height: 1.4;
}

.pipeline-step strong {
	display: block;
	color: var(--text-h);
	font-size: 0.875rem;
}

.pipeline-step span {
	color: var(--text);
}

.step-icon {
	color: var(--accent);
	margin-top: 0.2rem;
	flex-shrink: 0;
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
