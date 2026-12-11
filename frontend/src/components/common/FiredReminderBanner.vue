<script setup lang="ts">
import type { ScheduledReminderPayload } from '@/services/notifications.js';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		reminder: ScheduledReminderPayload;
		busy?: boolean;
		title?: string;
		titlePrefix?: string;
	}>(),
	{
		busy: false,
		title: undefined,
		titlePrefix: 'Reminder',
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
		:title="props.title ?? `${props.titlePrefix} · ${props.reminder.categoryId}`"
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
