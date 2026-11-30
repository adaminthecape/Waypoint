import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/core/domain/AppService.js';
import type { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { addCategory, createTempWorkspace, getApp, logAuditNotes, removeWorkspace, workspaceRoot } from './helpers.js';

const WID = 'main';
const CID = 'garden';
const NOW = new Date(2026, 0, 2, 9, 30, 15);

let ws: WorkspaceFileApi;
let app: App;

beforeEach(async () => {
	ws = await createTempWorkspace();
	await addCategory(ws, CID, 'Garden');
	app = getApp(workspaceRoot(ws));
});

afterEach(async () => {
	await removeWorkspace(ws);
});

describe('App chat history', () => {
	it('keeps turns in order with their tool calls, and clears them', async () => {
		const note = await app.categories().createNote(WID, CID, 'Plant tomatoes', NOW);
		await app.instances().appendChatHistory(WID, CID, note.id, [{ role: 'user', text: 'hi' }]);
		await app.instances().appendChatHistory(WID, CID, note.id, [
			{ role: 'assistant', text: 'hello', tools: [{ name: 'lookup', ok: true, detail: 'found' }] },
		]);

		const turns = await app.instances().loadChatHistory(WID, CID, note.id);
		expect(turns.map((turn) => [turn.role, turn.text])).toEqual([
			['user', 'hi'],
			['assistant', 'hello'],
		]);
		expect(turns[1].tools).toEqual([{ name: 'lookup', ok: true, detail: 'found' }]);

		await app.instances().clearChatHistory(WID, CID, note.id);
		expect(await app.instances().loadChatHistory(WID, CID, note.id)).toEqual([]);
	});
});

describe('App instance reminders', () => {
	it('lists only the given instance reminders', async () => {
		const first = await app.categories().createNote(WID, CID, 'Water', NOW);
		const second = await app.categories().createNote(WID, CID, 'Prune', new Date(2026, 0, 2, 9, 31, 0));
		const reminder = await app.reminders().addCategoryReminder(WID, CID, first.id, {
			text: 'water',
			due_at: '2026-01-03T09:00:00',
		});
		await app.reminders().addCategoryReminder(WID, CID, second.id, { text: 'prune', due_at: '2026-01-03T10:00:00' });

		expect(await app.reminders().listCategoryReminders(WID, CID, first.id)).toEqual([reminder]);
	});

	it('snoozes one reminder without duplicating the others', async () => {
		const note = await app.categories().createNote(WID, CID, 'Water', NOW);
		const reminder = await app.reminders().addCategoryReminder(WID, CID, note.id, {
			text: 'water',
			due_at: '2026-01-03T09:00:00',
		});
		await app.reminders().addCategoryReminder(WID, CID, note.id, { text: 'feed', due_at: '2026-01-03T11:00:00' });

		const snoozed = await app.reminders().snoozeCategoryReminder(WID, CID, note.id, {
			reminder_id: reminder.id,
			until: '2026-01-04T09:00:00',
		});

		expect(snoozed).toMatchObject({ status: 'snoozed', snoozed_until: '2026-01-04T09:00:00' });
		const stored = await app.reminders().listCategoryReminders(WID, CID, note.id);
		expect(stored).toHaveLength(2);
		expect(stored.find((r) => r.id === reminder.id)?.status).toBe('snoozed');
	});

	it('does not snooze a reminder that belongs to another instance', async () => {
		const mine = await app.categories().createNote(WID, CID, 'Mine', NOW);
		const theirs = await app.categories().createNote(WID, CID, 'Theirs', new Date(2026, 0, 2, 9, 31, 0));
		const reminder = await app.reminders().addCategoryReminder(WID, CID, theirs.id, {
			text: 'theirs',
			due_at: '2026-01-03T09:00:00',
		});

		await expect(
			app.reminders().snoozeCategoryReminder(WID, CID, mine.id, { reminder_id: reminder.id, until: '2026-01-04T09:00:00' }),
		).rejects.toThrow(/No reminder/);
	});
});

describe('App.moveInstance', () => {
	it('moves the file, updates its header, and audits the move', async () => {
		const note = await app.categories().createNote(WID, CID, 'Plant tomatoes', NOW);

		const moved = await app.instances().moveInstance(WID, note, 'active');

		expect(moved).toEqual({ id: note.id, category: CID, stage: 'active' });
		expect(await ws.getInstanceApi(CID).instanceExists({ stage: 'pending', id: note.id })).toBe(false);
		const doc = await app.instances().getInstanceDocument(WID, CID, 'active', note.id);
		expect(doc.getText()).toContain('moved pending -> active');
		expect(await logAuditNotes(ws)).toContain('moved from=pending to=active');
	});

	it('rejects a move the stage rules do not allow, leaving the file in place', async () => {
		const note = await app.categories().createNote(WID, CID, 'Plant tomatoes', NOW);

		await expect(app.instances().moveInstance(WID, note, 'completed')).rejects.toThrow(/Cannot move .* from pending to completed/);

		expect(await ws.getInstanceApi(CID).instanceExists({ stage: 'pending', id: note.id })).toBe(true);
	});
});
