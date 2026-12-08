<script setup lang="ts">
import type {
	SavedTheme,
	ThemeColorKey,
	ThemeColors,
	ThemeFontFamily,
	ThemeFontSize,
	ThemePaddingSize,
	ThemePreset,
	ThemeRadiusPreset,
} from '@core/config/theme.js';
import ThemePresetPicker from '@/components/theme/ThemePresetPicker.vue';
import ThemeColorEditor from '@/components/theme/ThemeColorEditor.vue';
import ThemeStyleEditor from '@/components/theme/ThemeStyleEditor.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

defineProps<{
	presets: readonly ThemePreset[];
	activePresetName: string;
	colors: ThemeColors;
	colorOverrides: Partial<ThemeColors>;
	hasOverrides: boolean;
	radius: ThemeRadiusPreset;
	fontFamily: ThemeFontFamily;
	fontSize: ThemeFontSize;
	padding: ThemePaddingSize;
	savedThemes: Record<string, SavedTheme>;
	persistentSidebar: boolean;
	disabled: boolean;
}>();

const emit = defineEmits<{
	selectPreset: [name: string];
	changeColor: [key: ThemeColorKey, value: string];
	clearColor: [key: ThemeColorKey];
	changeRadius: [value: ThemeRadiusPreset];
	changeFontFamily: [value: ThemeFontFamily];
	changeFontSize: [value: ThemeFontSize];
	changePadding: [value: ThemePaddingSize];
	changePersistentSidebar: [value: boolean];
	saveTheme: [label: string];
	applySavedTheme: [id: string];
	deleteSavedTheme: [id: string];
	reset: [];
}>();
</script>

<template>
	<UiCard padding="md">
		<section class="theme-section" aria-labelledby="theme-section-heading">
			<div class="theme-section-header">
				<UiHeading
					id="theme-section-heading"
					:level="2"
					subtitle="Choose a preset or customize individual colours, typography, and spacing. Changes save automatically."
				>
					Theme &amp; Appearance
				</UiHeading>
				<UiButton
					variant="secondary"
					size="sm"
					icon="reset"
					:disabled="disabled"
					@click="emit('reset')"
				>
					Reset to Default
				</UiButton>
			</div>

			<ThemePresetPicker
				:presets="presets"
				:active-preset-name="activePresetName"
				:has-overrides="hasOverrides"
				:saved-themes="savedThemes"
				:disabled="disabled"
				@select="emit('selectPreset', $event)"
				@save="emit('saveTheme', $event)"
				@apply-saved="emit('applySavedTheme', $event)"
				@delete-saved="emit('deleteSavedTheme', $event)"
			/>

			<ThemeColorEditor
				:colors="colors"
				:overrides="colorOverrides"
				:disabled="disabled"
				@change="(key, value) => emit('changeColor', key, value)"
				@clear="emit('clearColor', $event)"
			/>

			<ThemeStyleEditor
				:radius="radius"
				:font-family="fontFamily"
				:font-size="fontSize"
				:padding="padding"
				:disabled="disabled"
				@change-radius="emit('changeRadius', $event)"
				@change-font-family="emit('changeFontFamily', $event)"
				@change-font-size="emit('changeFontSize', $event)"
				@change-padding="emit('changePadding', $event)"
			/>

			<section class="layout-setting" aria-labelledby="theme-sidebar-heading">
				<div class="layout-setting-info">
					<h3 id="theme-sidebar-heading" class="layout-setting-title">
						Persistent Desktop Sidebar
					</h3>
					<p class="layout-setting-desc">
						Keep the navigation sidebar docked open on wide screens (&ge; 768px). Narrower screens
						always use the slide-over drawer. Not affected by theme resets.
					</p>
				</div>
				<UiButton
					:variant="persistentSidebar ? 'primary' : 'secondary'"
					size="sm"
					:disabled="disabled"
					:aria-pressed="persistentSidebar"
					@click="emit('changePersistentSidebar', !persistentSidebar)"
				>
					{{ persistentSidebar ? 'Persistent: On' : 'Persistent: Off' }}
				</UiButton>
			</section>
		</section>
	</UiCard>
</template>

<style scoped>
.theme-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-lg);
}

.theme-section-header {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-sm);
}

.layout-setting {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding-top: var(--space-md);
	border-top: 1px solid var(--border);
	text-align: left;
}

.layout-setting-info {
	flex: 1 1 240px;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.layout-setting-title {
	margin: 0;
	font-size: 0.95rem;
	font-weight: 600;
	color: var(--text-h);
}

.layout-setting-desc {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
}
</style>
