<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

const emit = defineEmits<{
	openVoiceTest: [];
}>();
</script>

<template>
	<UiCard padding="md" class="advanced-section">
		<UiHeading
			:level="2"
			subtitle="Experimental and diagnostic tools that run locally in your browser."
		>
			Advanced Tools
		</UiHeading>

		<div class="tool-row">
			<div class="tool-copy">
				<span class="tool-title">Voice Model Test</span>
				<span class="tool-description">
					Download and test local neural text-to-speech models (Kokoro-82M, MMS-TTS) on
					WebGPU or WASM and compare against Web Speech voices.
				</span>
			</div>
			<UiButton
				variant="secondary"
				size="sm"
				icon="volume-high"
				@click="emit('openVoiceTest')"
			>
				Open Voice Test
			</UiButton>
		</div>
	</UiCard>
</template>

<style scoped>
.advanced-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.tool-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	text-align: left;
}

.tool-copy {
	flex: 1 1 240px;
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
}

.tool-title {
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--text-h);
}

.tool-description {
	font-size: 0.84rem;
	color: var(--text);
}
</style>
