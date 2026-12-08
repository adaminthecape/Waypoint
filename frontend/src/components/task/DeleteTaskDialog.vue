<script setup lang="ts">
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';

withDefaults(
	defineProps<{
		open: boolean;
		taskTitle?: string;
		loading?: boolean;
	}>(),
	{
		taskTitle: '',
		loading: false,
	},
);

const emit = defineEmits<{
	confirm: [];
	cancel: [];
}>();
</script>

<template>
	<ConfirmDialog
		:open="open"
		title="Delete task"
		:message="`Delete &quot;${taskTitle}&quot;? This cannot be undone.`"
		confirm-label="Delete"
		:destructive="true"
		:loading="loading"
		@confirm="emit('confirm')"
		@cancel="emit('cancel')"
	/>
</template>
