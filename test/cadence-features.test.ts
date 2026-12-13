import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppCelebrationSettings, appConfigSchema } from '../src/core/config/app-config.js';
import {
	getChecklistEntries,
	getTimelineRepeats,
	logRepeatEntry,
} from '../src/core/pipeline/instances/document-helpers.js';
import {
	REPEATABLE_STAGE,
	resolveAllowedTransitions,
	resolveCategoryStagesWithRepeatable,
} from '../src/core/pipeline/utils.js';
import { createTempWorkspace, getApp, removeWorkspace, workspaceRoot } from './helpers.js';
import type { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';

const workspacesToCleanup: WorkspaceFileApi[] = [];

afterEach(async () => {
	while (workspacesToCleanup.length > 0) {
		const ws = workspacesToCleanup.pop();
		if (ws) await removeWorkspace(ws);
	}
});

describe('repeatable stage and repeat timeline helpers', () => {
	it('enumerates repeat entries, preserves completed checklist items, and resets checklist', () => {
		const doc = [
			'# Morning Reset',
			'',
			'## Checklist',
			'- [x] Drink water',
			'- [ ] Stretch 5 minutes',
			'- [x] Clear desk',
			'',
			'## Timeline',
			'- 2026-12-13 08:00:00 created',
		].join('\n');

		const first = logRepeatEntry(doc, new Date(2026, 11, 13, 9, 15, 0));
		expect(first.repeatNumber).toBe(1);
		expect(first.completedItems).toEqual(['Drink water', 'Clear desk']);
		expect(getChecklistEntries(first.text)).toEqual([
			{ done: false, text: 'Drink water' },
			{ done: false, text: 'Stretch 5 minutes' },
			{ done: false, text: 'Clear desk' },
		]);

		const repeatsAfterFirst = getTimelineRepeats(first.text);
		expect(repeatsAfterFirst).toHaveLength(1);
		expect(repeatsAfterFirst[0]).toMatchObject({
			id: 1,
			date: '2026-12-13',
			summary: 'completed',
			completedItems: ['Drink water', 'Clear desk'],
		});

		const second = logRepeatEntry(first.text, new Date(2026, 11, 13, 14, 0, 0));
		expect(second.repeatNumber).toBe(2);
		expect(second.completedItems).toEqual([]);
		expect(getTimelineRepeats(second.text).map((r) => r.id)).toEqual([1, 2]);
	});

	it('appends repeatable as a permanent far-right stage and allows transitions to/from it', () => {
		const stages = resolveCategoryStagesWithRepeatable(null);
		expect(stages[stages.length - 1]).toBe(REPEATABLE_STAGE);
		expect(resolveAllowedTransitions(stages, 'pending')).toContain(REPEATABLE_STAGE);
		expect(resolveAllowedTransitions(stages, REPEATABLE_STAGE)).toContain('archived');
	});

	it('does not create repeatable folder on disk until a task is moved into it', async () => {
		const ws = await createTempWorkspace();
		workspacesToCleanup.push(ws);
		const root = workspaceRoot(ws);
		const app = getApp(root);

		await app.categories().createCategory('main', 'habits', 'Habits');
		const repeatableDir = join(root, 'categories', 'habits', 'inbox', REPEATABLE_STAGE);
		await expect(access(repeatableDir)).rejects.toThrow();

		const created = await app.categories().createNote('main', 'habits', '# Drink water');
		const moved = await app.instances().moveInstance('main', created, REPEATABLE_STAGE);
		expect(moved.stage).toBe(REPEATABLE_STAGE);
		await expect(access(repeatableDir)).resolves.toBeUndefined();
	});
});

describe('CadenceService: Sparks, Daily Buckets, and Completed Today', () => {
	it('manages Sparks, Daily Buckets carry-over, and Completed Today wins', async () => {
		const ws = await createTempWorkspace();
		workspacesToCleanup.push(ws);
		const app = getApp(workspaceRoot(ws));

		await app.categories().createCategory('main', 'work', 'Work');
		const task1 = await app.categories().createNote('main', 'work', '# Quick Email');
		const task2 = await app.categories().createNote('main', 'work', '# Deep Spec');
		const repeatableTask = await app.categories().createNote('main', 'work', '# Stretch');
		const repMoved = await app.instances().moveInstance('main', repeatableTask, REPEATABLE_STAGE);

		// Sparks
		await app.cadence().addToSparks('main', 'work', task1.id);
		await app.cadence().addToSparks('main', 'work', repMoved.id);
		const sparks = await app.cadence().getSparks('main');
		expect(sparks.map((m) => m.id)).toEqual([task1.id, repMoved.id]);

		// Daily Buckets: populate yesterday, verify today starts empty, then carry over
		await app.cadence().addToDailyBucket('main', '2026-12-12', 'high', 'work', task2.id);
		await app.cadence().addToDailyBucket('main', '2026-12-12', 'low', 'work', task1.id);

		const todayEmpty = await app.cadence().getDailyBuckets('main', '2026-12-13');
		expect(todayEmpty.high).toHaveLength(0);
		expect(todayEmpty.low).toHaveLength(0);
		expect(todayEmpty.hasPreviousDay).toBe(true);

		const carried = await app.cadence().carryOverPreviousDayBuckets('main', '2026-12-13');
		expect(carried).toBe(2);

		const todayFilled = await app.cadence().getDailyBuckets('main', '2026-12-13');
		expect(todayFilled.high.map((t) => t.id)).toEqual([task2.id]);
		expect(todayFilled.low.map((t) => t.id)).toEqual([task1.id]);

		// Complete task1 and log a repeat on repeatableTask
		const active1 = await app.instances().moveInstance('main', task1, 'active');
		await app.instances().moveInstance('main', active1, 'completed');
		await app.instances().logInstanceRepeat('main', 'work', REPEATABLE_STAGE, repMoved.id);

		const todayDate = new Date();
		const yyyy = todayDate.getFullYear();
		const mm = String(todayDate.getMonth() + 1).padStart(2, '0');
		const dd = String(todayDate.getDate()).padStart(2, '0');
		const report = await app.cadence().getCompletedToday('main', `${yyyy}-${mm}-${dd}`);
		expect(report.totalWins).toBe(2);
		expect(report.repeatCount).toBe(1);
		expect(report.sparkWins).toBe(2);
	});
});

describe('AppCelebrationSettings', () => {
	it('defaults confetti to true and chime/voice to false', () => {
		const config = appConfigSchema.parse({ workspaces: {}, integrations: {} });
		expect(AppCelebrationSettings.settingsOf(config)).toEqual({
			confetti: true,
			chime: false,
			voice: false,
		});
		const updated = AppCelebrationSettings.update(config, { chime: true, voice: true });
		expect(AppCelebrationSettings.settingsOf(updated)).toEqual({
			confetti: true,
			chime: true,
			voice: true,
		});
	});
});
