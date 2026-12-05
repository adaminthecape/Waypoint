<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';

withDefaults(
	defineProps<{
		open: boolean;
		title: string;
		message: string;
		confirmLabel?: string;
		cancelLabel?: string;
		destructive?: boolean;
		loading?: boolean;
	}>(),
	{
		confirmLabel: 'Confirm',
		cancelLabel: 'Cancel',
		destructive: false,
		loading: false,
	},
);

const emit = defineEmits<{
	confirm: [];
	cancel: [];
}>();
</script>

<template>
	<UiModal
		:open="open"
		:title="title"
		max-width="420px"
		:loading="loading"
		@close="emit('cancel')"
	>
		<p class="dialog-message">{{ message }}</p>

		<template #footer>
			<UiButton variant="secondary" :disabled="loading" @click="emit('cancel')">
				{{ cancelLabel }}
			</UiButton>
			<UiButton
				:variant="destructive ? 'danger' : 'primary'"
				:loading="loading"
				@click="emit('confirm')"
			>
				{{ loading ? 'Working...' : confirmLabel }}
			</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.dialog-message {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.45;
	color: var(--text);
}
</style>
