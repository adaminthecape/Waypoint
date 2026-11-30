<script setup lang="ts">
import type { ThemePreset } from '@core/config/theme.js';

defineProps<{
	presets: readonly ThemePreset[];
	activePresetName: string;
	hasOverrides: boolean;
	disabled: boolean;
}>();

const emit = defineEmits<{
	select: [presetName: string];
}>();
</script>

<template>
	<section class="flex flex-col gap-3 text-left" aria-labelledby="theme-presets-heading">
		<div>
			<h2 id="theme-presets-heading" class="m-0 text-base font-semibold text-heading">
				Presets
			</h2>
			<p class="mt-0.5 text-sm text-text">
				Pick a preset to configure all theme colours at once.
			</p>
		</div>

		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
			<button
				v-for="preset in presets"
				:key="preset.name"
				type="button"
				:disabled="disabled"
				class="flex flex-col gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer disabled:cursor-default disabled:opacity-60"
				:class="
					preset.name === activePresetName
						? 'border-accent-border bg-accent-bg'
						: 'border-border bg-bg hover:border-accent-border hover:bg-accent-bg/40'
				"
				@click="emit('select', preset.name)"
			>
				<div class="flex items-center justify-between gap-2">
					<span class="font-medium text-heading text-sm">{{ preset.label }}</span>
					<span
						v-if="preset.name === activePresetName"
						class="rounded-full border border-accent-border bg-accent-bg px-2 py-0.5 text-[11px] font-medium text-heading"
					>
						{{ hasOverrides ? 'Customized' : 'Active' }}
					</span>
					<span
						v-else
						class="rounded-full border border-border px-2 py-0.5 text-[11px] text-text"
					>
						{{ preset.scheme }}
					</span>
				</div>

				<div class="flex items-center gap-1.5" aria-hidden="true">
					<span
						class="h-5 w-5 rounded-full border border-border"
						:style="{ backgroundColor: preset.colors.background }"
						title="Background"
					/>
					<span
						class="h-5 w-5 rounded-full border border-border"
						:style="{ backgroundColor: preset.colors.surface }"
						title="Surface"
					/>
					<span
						class="h-5 w-5 rounded-full border border-border"
						:style="{ backgroundColor: preset.colors.heading }"
						title="Heading"
					/>
					<span
						class="h-5 w-5 rounded-full border border-border"
						:style="{ backgroundColor: preset.colors.accent }"
						title="Accent"
					/>
					<span
						class="h-5 w-5 rounded-full border border-border"
						:style="{ backgroundColor: preset.colors.hover }"
						title="Hover"
					/>
				</div>
			</button>
		</div>
	</section>
</template>
