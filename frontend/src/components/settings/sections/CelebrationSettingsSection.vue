<script setup lang="ts">
import type { CelebrationSettings } from '@core/config/app-config.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

const props = defineProps<{
	settings: CelebrationSettings;
	loading?: boolean;
}>();

const emit = defineEmits<{
	update: [patch: Partial<CelebrationSettings>];
	test: [];
}>();

function toggle(key: keyof CelebrationSettings, event: Event): void {
	emit('update', { [key]: (event.target as HTMLInputElement).checked });
}
</script>

<template>
	<UiCard padding="lg" class="celebration-section">
		<div class="section-header-row">
			<UiHeading
				:level="2"
				subtitle="Choose how the app celebrates when you complete a Spark or log a repeat."
			>
				Completion Feedback
			</UiHeading>
			<UiButton variant="secondary" size="sm" icon="play" @click="emit('test')">
				Test Feedback
			</UiButton>
		</div>

		<div class="toggle-list">
			<label class="toggle-row">
				<div class="toggle-copy">
					<span class="toggle-title">Confetti animation</span>
					<span class="toggle-description">
						Show a brief confetti burst and encouraging toast on completion (enabled by default).
					</span>
				</div>
				<input
					type="checkbox"
					:checked="props.settings.confetti"
					:disabled="props.loading"
					@change="toggle('confetti', $event)"
				/>
			</label>

			<label class="toggle-row">
				<div class="toggle-copy">
					<span class="toggle-title">Sound chime</span>
					<span class="toggle-description">
						Play a gentle, crisp chime when completing a task or logging a repeat.
					</span>
				</div>
				<input
					type="checkbox"
					:checked="props.settings.chime"
					:disabled="props.loading"
					@change="toggle('chime', $event)"
				/>
			</label>

			<label class="toggle-row">
				<div class="toggle-copy">
					<span class="toggle-title">Voice encouragement</span>
					<span class="toggle-description">
						Speak a short encouraging phrase using text-to-speech on completion.
					</span>
				</div>
				<input
					type="checkbox"
					:checked="props.settings.voice"
					:disabled="props.loading"
					@change="toggle('voice', $event)"
				/>
			</label>
		</div>
	</UiCard>
</template>

<style scoped>
.celebration-section {
	margin-top: var(--space-md);
}

.section-header-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-md);
	flex-wrap: wrap;
}

.toggle-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	margin-top: var(--space-md);
}

.toggle-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	cursor: pointer;
}

.toggle-copy {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
}

.toggle-title {
	font-weight: 600;
	color: var(--text-h);
}

.toggle-description {
	font-size: 0.85rem;
	color: var(--text);
}
</style>
