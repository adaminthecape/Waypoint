<script setup lang="ts">
defineProps<{
	message: string | null;
}>();
</script>

<template>
	<p v-if="message" class="error-banner" role="alert">
		{{ message }}
	</p>
</template>

<style scoped>
.error-banner {
	margin: 0;
	padding: 0.65rem 0.85rem;
	border: 1px solid var(--accent-border);
	border-radius: 6px;
	color: var(--text-h);
	text-align: left;
}
</style>
