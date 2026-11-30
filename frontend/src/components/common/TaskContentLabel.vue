<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
	defineProps<{
		content?: string;
		fallback?: string;
		maxLines?: number;
		showTooltip?: boolean;
	}>(),
	{
		content: '',
		fallback: '',
		maxLines: 0,
		showTooltip: false,
	},
);

const displayText = computed(() => props.content.trim() || props.fallback);
</script>

<template>
	<span
		v-if="displayText"
		class="task-content-label"
		:class="{ clamped: maxLines > 0 }"
		:style="maxLines > 0 ? { '--label-max-lines': maxLines } : undefined"
		:title="showTooltip ? displayText : undefined"
	>
		{{ displayText }}
	</span>
</template>

<style scoped>
.task-content-label {
	word-break: break-word;
}

.task-content-label.clamped {
	display: -webkit-box;
	-webkit-line-clamp: var(--label-max-lines, 1);
	-webkit-box-orient: vertical;
	overflow: hidden;
}
</style>
