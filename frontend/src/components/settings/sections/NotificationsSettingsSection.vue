<script setup lang="ts">
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import { canOpenLocalFolder } from '@/services/platform.js';

const supportsLocalFolder = canOpenLocalFolder();

const props = defineProps<{
	enabled: boolean;
	fireWhenClosed: boolean;
	loading: boolean;
	error: string | null;
}>();

const emit = defineEmits<{
	toggleEnabled: [enabled: boolean];
	toggleFireWhenClosed: [fireWhenClosed: boolean];
}>();

function handleToggleEnabled(event: Event): void {
	emit('toggleEnabled', (event.target as HTMLInputElement).checked);
}

function handleToggleFireWhenClosed(event: Event): void {
	emit('toggleFireWhenClosed', (event.target as HTMLInputElement).checked);
}
</script>

<template>
	<UiCard padding="lg" class="notifications-section">
		<UiHeading
			:level="2"
			:subtitle="
				supportsLocalFolder
					? 'Configure global reminder notifications and background behaviour when closing the app window.'
					: 'Configure global reminder notifications across all workspaces.'
			"
		>
			Notifications
		</UiHeading>

		<ErrorBanner :message="props.error" />

		<div class="toggle-list">
			<label class="toggle-row">
				<div class="toggle-copy">
					<span class="toggle-title">Enable notifications</span>
					<span class="toggle-description">
						Turn reminder notifications on or off globally across all workspaces.
					</span>
				</div>
				<input
					type="checkbox"
					:checked="props.enabled"
					:disabled="props.loading"
					@change="handleToggleEnabled"
				/>
			</label>

			<label v-if="supportsLocalFolder" class="toggle-row">
				<div class="toggle-copy">
					<span class="toggle-title">Fire reminders when app is closed</span>
					<span class="toggle-description">
						Keep the app running in the system tray when you close the window so due reminders still fire.
					</span>
				</div>
				<input
					type="checkbox"
					:checked="props.fireWhenClosed"
					:disabled="props.loading || !props.enabled"
					@change="handleToggleFireWhenClosed"
				/>
			</label>
		</div>
	</UiCard>
</template>

<style scoped>
.notifications-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.toggle-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.toggle-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	cursor: pointer;
}

.toggle-copy {
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.toggle-title {
	font-weight: 600;
	color: var(--text-h);
}

.toggle-description {
	font-size: 0.9rem;
	color: var(--text);
}
</style>
