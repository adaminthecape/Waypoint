<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Reminder } from '@core/domain/ReminderService.js';
import { localTimestamp } from '@core/utils/time.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = withDefaults(
	defineProps<{
		reminders: readonly Reminder[];
		busy?: boolean;
	}>(),
	{
		busy: false,
	},
);

const emit = defineEmits<{
	add: [text: string, dueAt: string];
	snooze: [reminderId: string, minutes: number];
	dismiss: [reminderId: string];
	remove: [reminderId: string];
}>();

function toLocalDateTimeInput(date: Date): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultDueInput(): string {
	return toLocalDateTimeInput(new Date(Date.now() + 60_000));
}

const newText = ref('');
const newDueInput = ref(defaultDueInput());

const canAdd = computed(() => {
	return newText.value.trim().length > 0 && newDueInput.value.trim().length > 0 && !props.busy;
});

function setQuickOffset(minutes: number): void {
	newDueInput.value = toLocalDateTimeInput(new Date(Date.now() + minutes * 60_000));
}

function handleAdd(): void {
	if (!canAdd.value) {
		return;
	}
	const parsed = new Date(newDueInput.value);
	if (Number.isNaN(parsed.getTime())) {
		return;
	}
	emit('add', newText.value.trim(), localTimestamp(parsed));
	newText.value = '';
	newDueInput.value = defaultDueInput();
}

function formatDue(reminder: Reminder): string {
	const target = reminder.status === 'snoozed' && reminder.snoozed_until ? reminder.snoozed_until : reminder.due_at;
	const parsed = new Date(target);
	return Number.isNaN(parsed.getTime()) ? target : parsed.toLocaleString();
}
</script>

<template>
	<div class="task-reminders">
		<div class="reminders-header">
			<UiHeading :level="3">Reminders</UiHeading>
		</div>

		<form class="reminder-form" @submit.prevent="handleAdd">
			<div class="reminder-inputs">
				<UiInput
					v-model="newText"
					label="Reminder"
					placeholder="What should we remind you about?"
					:disabled="props.busy"
				/>
				<UiInput
					v-model="newDueInput"
					label="Due at"
					type="datetime-local"
					:disabled="props.busy"
				/>
			</div>

			<div class="reminder-form-actions">
				<div class="quick-presets">
					<UiButton
						size="xs"
						variant="ghost"
						label="+1 min"
						:disabled="props.busy"
						@click="setQuickOffset(1)"
					/>
					<UiButton
						size="xs"
						variant="ghost"
						label="+15 min"
						:disabled="props.busy"
						@click="setQuickOffset(15)"
					/>
					<UiButton
						size="xs"
						variant="ghost"
						label="+1 hr"
						:disabled="props.busy"
						@click="setQuickOffset(60)"
					/>
				</div>
				<UiButton
					type="submit"
					size="sm"
					variant="primary"
					icon="plus"
					label="Add reminder"
					:disabled="!canAdd"
				/>
			</div>
		</form>

		<p v-if="props.reminders.length === 0" class="empty-note">
			No reminders for this task yet.
		</p>

		<ul v-else class="reminders-list">
			<li v-for="reminder in props.reminders" :key="reminder.id" class="reminder-item">
				<div class="reminder-info">
					<div class="reminder-title-row">
						<span class="reminder-text">{{ reminder.text }}</span>
						<UiBadge :variant="reminder.status === 'active' ? 'accent' : 'default'">
							{{ reminder.status }}
						</UiBadge>
					</div>
					<span class="reminder-due">{{ formatDue(reminder) }}</span>
				</div>

				<div class="reminder-actions">
					<UiButton
						v-if="reminder.status !== 'dismissed'"
						size="xs"
						variant="secondary"
						icon="clock"
						label="Snooze 10m"
						:disabled="props.busy"
						@click="emit('snooze', reminder.id, 10)"
					/>
					<UiButton
						v-if="reminder.status !== 'dismissed'"
						size="xs"
						variant="secondary"
						icon="check"
						label="Dismiss"
						:disabled="props.busy"
						@click="emit('dismiss', reminder.id)"
					/>
					<UiButton
						size="xs"
						variant="ghost"
						icon="trash"
						label="Delete"
						:disabled="props.busy"
						@click="emit('remove', reminder.id)"
					/>
				</div>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.task-reminders {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.reminders-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.reminder-form {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.reminder-inputs {
	display: grid;
	grid-template-columns: 1fr auto;
	gap: var(--space-sm);
}

@media (max-width: 640px) {
	.reminder-inputs {
		grid-template-columns: 1fr;
	}
}

.reminder-form-actions {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	flex-wrap: wrap;
}

.quick-presets {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.empty-note {
	margin: 0;
	color: var(--text);
	font-size: 0.9rem;
}

.reminders-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.reminder-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	padding: var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	flex-wrap: wrap;
}

.reminder-info {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.reminder-title-row {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.reminder-text {
	color: var(--text-h);
	font-weight: 500;
}

.reminder-due {
	font-size: 0.85rem;
	color: var(--text);
}

.reminder-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}
</style>
