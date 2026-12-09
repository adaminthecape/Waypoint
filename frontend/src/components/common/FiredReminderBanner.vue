<script setup lang="ts">
import type { ScheduledReminderPayload } from '@/services/notifications.js';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';

withDefaults(
	defineProps<{
		reminder: ScheduledReminderPayload;
		busy?: boolean;
	}>(),
	{
		busy: false,
	},
);

const emit = defineEmits<{
	snooze: [minutes: number];
	dismiss: [];
}>();
</script>

<template>
	<UiBanner
		variant="accent"
		icon="bell"
		:title="`Reminder · ${reminder.categoryId}`"
		:message="reminder.text"
	>
		<UiButton
			size="xs"
			variant="secondary"
			icon="clock"
			:disabled="busy"
			@click="emit('snooze', 10)"
		>
			Snooze 10m
		</UiButton>
		<UiButton
			size="xs"
			variant="secondary"
			icon="clock"
			:disabled="busy"
			@click="emit('snooze', 60)"
		>
			Snooze 1h
		</UiButton>
		<UiButton
			size="xs"
			variant="primary"
			icon="check"
			:disabled="busy"
			@click="emit('dismiss')"
		>
			Dismiss
		</UiButton>
	</UiBanner>
</template>
