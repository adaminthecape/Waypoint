<script setup lang="ts">
import { computed, ref } from 'vue';
import { resolveTheme, type SavedTheme } from '@core/config/theme.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = defineProps<{
	savedThemes: Record<string, SavedTheme>;
	disabled: boolean;
}>();

const emit = defineEmits<{
	save: [label: string];
	apply: [id: string];
	remove: [id: string];
}>();

const newThemeName = ref('');

const entries = computed(() =>
	Object.entries(props.savedThemes).map(([id, entry]) => ({
		id,
		entry,
		resolved: resolveTheme(entry.theme),
	})),
);

function handleSave(): void {
	const trimmed = newThemeName.value.trim();
	if (!trimmed) {
		return;
	}
	emit('save', trimmed);
	newThemeName.value = '';
}
</script>

<template>
	<section class="saved-themes" aria-labelledby="saved-themes-heading">
		<UiHeading
			id="saved-themes-heading"
			:level="3"
			subtitle="Save your current colours, typography, and spacing as a reusable theme."
		>
			Saved Themes
		</UiHeading>

		<form class="save-theme-form" @submit.prevent="handleSave">
			<div class="save-theme-input">
				<UiInput
					id="new-saved-theme-name"
					v-model="newThemeName"
					placeholder="Theme name (e.g. Cozy Dark)"
					:disabled="disabled"
					aria-label="Custom theme name"
				/>
			</div>
			<UiButton
				type="submit"
				variant="primary"
				icon="save"
				:disabled="disabled || !newThemeName.trim()"
			>
				Save Current Theme
			</UiButton>
		</form>

		<p v-if="entries.length === 0" class="empty-saved">
			No saved custom themes yet. Customize your theme above and save it here to switch back anytime.
		</p>

		<div v-else class="saved-theme-grid">
			<div
				v-for="item in entries"
				:key="item.id"
				class="saved-theme-card"
			>
				<div class="saved-theme-top">
					<span class="saved-theme-label">{{ item.entry.label }}</span>
					<UiBadge>{{ item.resolved.scheme }}</UiBadge>
				</div>

				<div class="saved-theme-swatches" aria-hidden="true">
					<span
						class="swatch"
						:style="{ backgroundColor: item.resolved.colors.background }"
						title="Background"
					/>
					<span
						class="swatch"
						:style="{ backgroundColor: item.resolved.colors.surface }"
						title="Surface"
					/>
					<span
						class="swatch"
						:style="{ backgroundColor: item.resolved.colors.heading }"
						title="Heading"
					/>
					<span
						class="swatch"
						:style="{ backgroundColor: item.resolved.colors.accent }"
						title="Accent"
					/>
					<span
						class="swatch"
						:style="{ backgroundColor: item.resolved.colors.hover }"
						title="Hover"
					/>
				</div>

				<div class="saved-theme-actions">
					<UiButton
						variant="secondary"
						size="sm"
						icon="check"
						:disabled="disabled"
						@click="emit('apply', item.id)"
					>
						Apply
					</UiButton>
					<UiButton
						variant="ghost"
						size="sm"
						icon="trash"
						:disabled="disabled"
						:aria-label="`Delete ${item.entry.label}`"
						@click="emit('remove', item.id)"
					>
						Delete
					</UiButton>
				</div>
			</div>
		</div>
	</section>
</template>

<style scoped>
.saved-themes {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	padding-top: var(--space-md);
	border-top: 1px solid var(--border);
}

.save-theme-form {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-sm);
}

.save-theme-input {
	flex: 1;
	min-width: 200px;
}

.empty-saved {
	margin: 0;
	font-size: 0.875rem;
	color: var(--text);
}

.saved-theme-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	gap: var(--space-sm);
}

.saved-theme-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding: var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
}

.saved-theme-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
}

.saved-theme-label {
	font-size: 0.9rem;
	font-weight: 600;
	color: var(--text-h);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.saved-theme-swatches {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.swatch {
	width: 1.15rem;
	height: 1.15rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
}

.saved-theme-actions {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
	margin-top: auto;
}
</style>
