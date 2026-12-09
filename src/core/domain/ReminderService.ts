import { z } from "zod";
import { AppDataManager } from "../files/AppDataManager.js";
import { formatZodIssues, PipelineError } from "../utils/errors.js";
import { localTimestamp } from "../utils/time.js";

const reminderSchema = z.object({
	id: z.string(),
	instance_id: z.string(),
	text: z.string(),
	due_at: z.string(),
	status: z.enum(['active', 'snoozed', 'dismissed']),
	snoozed_until: z.string().nullable(),
	created_at: z.string(),
});

export const remindersFileSchema = z.object({ reminders: z.array(reminderSchema) });

export type Reminder = z.infer<typeof reminderSchema>;

export interface NewReminder {
	text: string;
	due_at: string;
	snoozed_until?: string | null;
}

export interface SnoozeRequest {
	reminder_id: string;
	until: string;
}

export class ReminderService {
	private adm: AppDataManager;

	constructor(adm: AppDataManager) {
		this.adm = adm;
	}

	async listCategoryReminders(wid: string, cid: string, instanceId?: string): Promise<Reminder[]> {
		const document = await this.adm.category(wid, cid).loadReminders();
		if (document === null) {
			return [];
		}
		if (
			typeof document === 'object' &&
			!Array.isArray(document) &&
			Object.keys(document).length === 0
		) {
			return [];
		}
		const parsed = remindersFileSchema.safeParse(document);
		if (!parsed.success) {
			throw new PipelineError(
				`Invalid reminders of category "${cid}": ${formatZodIssues(parsed.error)}`,
			);
		}
		return instanceId ? parsed.data.reminders.filter((reminder) => reminder.instance_id === instanceId) : parsed.data.reminders;
	}
	async addCategoryReminder(wid: string, cid: string, id: string, input: NewReminder): Promise<Reminder> {
		const reminders = await this.listCategoryReminders(wid, cid);
		const highest = reminders.reduce(
			(max, reminder) => Math.max(max, Number(/^rem_(\d+)$/.exec(reminder.id)?.[1] ?? 0)),
			0,
		);
		const reminder: Reminder = {
			id: `rem_${highest + 1}`,
			instance_id: id,
			text: input.text,
			due_at: input.due_at,
			status: 'active',
			snoozed_until: input.snoozed_until ?? null,
			created_at: localTimestamp(),
		};
		// Without overwriteExisting, saveReminders appends to the file.
		await this.adm.category(wid, cid).saveReminders([reminder]);
		return reminder;
	}
	async removeCategoryReminder(wid: string, cid: string, id: string, reminderId: string) {
		const reminders = await this.listCategoryReminders(wid, cid);
		const index = reminders.findIndex(
			(reminder) => reminder.id === reminderId && reminder.instance_id === id,
		);
		if (index === -1) {
			throw new PipelineError(
				`No reminder "${reminderId}" for instance ${id} in category "${cid}".`,
				'not_found',
			);
		}
		reminders.splice(index, 1);
		await this.adm.category(wid, cid).saveReminders(reminders, { overwriteExisting: true });
	}
	async removeCategoryReminders(wid: string, cid: string) {
		return this.adm.category(wid, cid).saveReminders([], { overwriteExisting: true });
	}
	/** Snoozes a reminder that belongs to instance `id`. Other instances' reminders are not found. */
	async snoozeCategoryReminder(wid: string, cid: string, id: string, input: SnoozeRequest): Promise<Reminder> {
		return this.updateInstanceReminder(wid, cid, id, input.reminder_id, (reminder) => ({
			...reminder,
			status: 'snoozed',
			snoozed_until: input.until,
		}));
	}
	/** Marks a reminder that belongs to instance `id` as dismissed. */
	async dismissCategoryReminder(wid: string, cid: string, id: string, reminderId: string): Promise<Reminder> {
		return this.updateInstanceReminder(wid, cid, id, reminderId, (reminder) => ({
			...reminder,
			status: 'dismissed',
		}));
	}
	private async updateInstanceReminder(
		wid: string,
		cid: string,
		id: string,
		reminderId: string,
		updater: (reminder: Reminder) => Reminder,
	): Promise<Reminder> {
		const reminders = await this.listCategoryReminders(wid, cid);
		const index = reminders.findIndex(
			(reminder) => reminder.id === reminderId && reminder.instance_id === id,
		);
		if (index === -1) {
			throw new PipelineError(
				`No reminder "${reminderId}" for instance ${id} in category "${cid}".`,
				'not_found',
			);
		}
		const updated = updater(reminders[index]);
		reminders[index] = updated;
		// Writes the whole list, since appending would duplicate every reminder.
		await this.adm.category(wid, cid).saveReminders(reminders, { overwriteExisting: true });
		return updated;
	}
}
