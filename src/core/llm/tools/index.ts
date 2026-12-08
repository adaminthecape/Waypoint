import { z } from 'zod';
import { PipelineError, formatZodIssues } from '../../utils/errors.js';
import type { Stage } from '../../pipeline/utils.js';
import { transitionInstance } from '../../pipeline/transitions.js';
import type { ToolDefinition } from '../openai.js';
import {
	appendLinesToSection,
	markChecklistItemDone,
	formatTimelineEntry,
	unmarkChecklistItemDone,
	addNote as addNoteToText,
	updateNote as updateNoteInText,
} from '../../pipeline/instances/document-helpers.js';
import { InstanceDocument } from '../../pipeline/instances/instance-document.js';
import type { App } from '../../domain/AppService.js';

export interface ToolContext {
	app: App;
	wid: string;
	category?: string;
	id?: string;
	stage?: Stage;
}

export interface Tool {
	name: string;
	definition: ToolDefinition;
	/** Validates raw model arguments, then runs the tool. Throws PipelineError on invalid input. */
	invoke(rawArgs: unknown, ctx: ToolContext): Promise<unknown>;
}

export type ToolRegistry = Readonly<Record<string, Tool>>;

export function defineTool<S extends z.ZodType>(options: {
	name: string;
	description: string;
	schema: S;
	run: (args: z.output<S>, ctx: ToolContext) => Promise<unknown>;
}): Tool {
	const parameters = { ...z.toJSONSchema(options.schema) };
	delete parameters.$schema;
	return {
		name: options.name,
		definition: { name: options.name, description: options.description, parameters },
		async invoke(rawArgs, ctx) {
			const parsed = options.schema.safeParse(rawArgs);
			if (!parsed.success) {
				throw new PipelineError(`Invalid arguments: ${formatZodIssues(parsed.error)}`);
			}
			return options.run(parsed.data, ctx);
		},
	};
}

export function createRegistry(tools: Tool[]): ToolRegistry {
	return Object.fromEntries(tools.map((tool) => [tool.name, tool]));
}

const MAX_CHECKLIST_ITEMS = 20;
const MAX_LINE_LENGTH = 200;
const MAX_TEMPLATE_TEXT_LENGTH = 2000;

const singleLineText = z
	.string()
	.trim()
	.min(1)
	.max(MAX_LINE_LENGTH)
	.refine((value) => !/[\r\n]/.test(value), 'must be a single line');

const isoDateTime = z.iso.datetime({ offset: true });

/** Appends one Timeline line per note, so each change is recorded with the write that makes it. */
function withTimelineNotes(text: string, notes: string[]): string {
	return notes.reduce(
		(current, note) => appendLinesToSection(current, 'Timeline', [formatTimelineEntry(note)]),
		text,
	);
}

function requireTaskContext(ctx: ToolContext): { category: string; id: string; stage: Stage } {
	if (!ctx.category || !ctx.id || !ctx.stage) {
		throw new PipelineError('No task is currently attached to this session.');
	}
	return { category: ctx.category, id: ctx.id, stage: ctx.stage };
}

async function readCurrentText(ctx: ToolContext): Promise<string> {
	const task = requireTaskContext(ctx);
	return (await ctx.app.instances().getInstanceDocument(ctx.wid, task.category, task.stage, task.id)).getText();
}

async function writeCurrentText(ctx: ToolContext, text: string): Promise<void> {
	const task = requireTaskContext(ctx);
	await ctx.app.instances().updateInstance(
		ctx.wid,
		task.category,
		task.stage,
		task.id,
		new InstanceDocument({ id: task.id, category: task.category, stage: task.stage }, text),
	);
}

const addToChecklist = defineTool({
	name: 'add_to_checklist',
	description:
		'Adds unchecked items to the end of the Checklist section of the current task instance.',
	schema: z.object({
		items: z.array(singleLineText).min(1).max(MAX_CHECKLIST_ITEMS),
	}),
	run: async ({ items }, ctx) => {
		const text = await readCurrentText(ctx);
		const added = items.reduce(
			(current, item) => appendLinesToSection(current, 'Checklist', [`- [ ] ${item}`]),
			text,
		);
		const updated = withTimelineNotes(
			added,
			items.map((item) => `checklist: added "${item}"`),
		);
		await writeCurrentText(ctx, updated);
		return { added: items.length };
	},
});

const markChecklistItemDoneTool = defineTool({
	name: 'mark_checklist_item_done',
	description:
		'Marks one unchecked item of the Checklist section of the current task instance as done. The item text must match an existing item exactly, without the "- [ ]" prefix.',
	schema: z.object({
		item: singleLineText,
	}),
	run: async ({ item }, ctx) => {
		const text = await readCurrentText(ctx);
		const updated = withTimelineNotes(markChecklistItemDone(text, item), [
			`checklist: checked "${item}"`,
		]);
		await writeCurrentText(ctx, updated);
		return { done: item };
	},
});

const unmarkChecklistItemDoneTool = defineTool({
	name: 'unmark_checklist_item_done',
	description:
		'Marks one checked item of the Checklist section of the current task instance as not done again. The item text must match an existing item exactly, without the "- [x]" prefix.',
	schema: z.object({
		item: singleLineText,
	}),
	run: async ({ item }, ctx) => {
		const text = await readCurrentText(ctx);
		const updated = withTimelineNotes(unmarkChecklistItemDone(text, item), [
			`checklist: unchecked "${item}"`,
		]);
		await writeCurrentText(ctx, updated);
		return { undone: item };
	},
});

const recordEvent = defineTool({
	name: 'record_event',
	description:
		'Records a notable problem, achievement, or note about the current task instance in its Timeline, with a timestamp. Use it only for things worth keeping, not for every message.',
	schema: z.object({
		kind: z.enum(['problem', 'achievement', 'note']),
		text: singleLineText,
	}),
	run: async ({ kind, text }, ctx) => {
		const current = await readCurrentText(ctx);
		await writeCurrentText(ctx, withTimelineNotes(current, [`${kind}: ${text}`]));
		return { kind };
	},
});

const addNoteTool = defineTool({
	name: 'add_note',
	description:
		'Adds a numbered note to the Notes section of the current task instance and records its creation in the Timeline.',
	schema: z.object({
		text: singleLineText,
	}),
	run: async ({ text }, ctx) => {
		const current = await readCurrentText(ctx);
		const result = addNoteToText(current, text);
		await writeCurrentText(ctx, result.text);
		return result.note;
	},
});

const updateNoteTool = defineTool({
	name: 'update_note',
	description:
		'Updates an existing numbered note in the Notes section of the current task instance and records the update in the Timeline.',
	schema: z.object({
		id: z.number().int().min(1),
		text: singleLineText,
	}),
	run: async ({ id, text }, ctx) => {
		const current = await readCurrentText(ctx);
		const result = updateNoteInText(current, id, text);
		await writeCurrentText(ctx, result.text);
		return result.note;
	},
});

const addToTemplateChecklist = defineTool({
	name: 'add_to_template_checklist',
	description:
		'Adds unchecked items to the end of the Checklist section of the category template. Only new instances of this category get them; existing instances are not changed.',
	schema: z.object({
		items: z.array(singleLineText).min(1).max(MAX_CHECKLIST_ITEMS),
	}),
	run: async ({ items }, ctx) => {
		const task = requireTaskContext(ctx);
		const template = await ctx.app.categories().loadCategoryTemplate(ctx.wid, task.category);
		const updated = items.reduce(
			(current, item) => appendLinesToSection(current, 'Checklist', [`- [ ] ${item}`]),
			template,
		);
		await ctx.app.categories().saveCategoryTemplate(ctx.wid, task.category, updated);
		return { added: items.length };
	},
});

const sectionName = singleLineText
	.refine((value) => !value.startsWith('#'), 'must be a plain name without "#"')
	.refine(
		(value) => value.toLowerCase() !== 'checklist',
		'use add_to_template_checklist for checklist items',
	)
	.refine(
		(value) => value.toLowerCase() !== 'content',
		'the Content section holds the user\'s own text and cannot be written by a tool',
	);

const addToTemplate = defineTool({
	name: 'add_to_template',
	description:
		'Adds Markdown text to the end of a named ## section of the category template, creating the section if it is missing. Use add_to_template_checklist for checklist items. Only new instances of this category get the text; existing instances are not changed.',
	schema: z.object({
		section: sectionName.describe('The section name, such as "Notes", without the "##".'),
		text: z
			.string()
			.trim()
			.min(1)
			.max(MAX_TEMPLATE_TEXT_LENGTH)
			.refine((value) => !/^##\s/m.test(value), 'must not contain "##" headings')
			.describe('Markdown to add. May span several lines.'),
	}),
	run: async ({ section, text }, ctx) => {
		const task = requireTaskContext(ctx);
		const template = await ctx.app.categories().loadCategoryTemplate(ctx.wid, task.category);
		const updated = appendLinesToSection(template, section, text.split(/\r?\n/));
		await ctx.app.categories().saveCategoryTemplate(ctx.wid, task.category, updated);
		return { section };
	},
});

const MAX_DATA_VALUE_LENGTH = 20000;

const setCategoryData = defineTool({
	name: 'set_category_data',
	description:
		"Saves permanent information for the whole category in its data.json, such as the user's CV. The value replaces any earlier value under the same key. Every instance of this category sees the data in its context. Use it only for information that applies to all instances, not for one task.",
	schema: z.object({
		key: z
			.string()
			.regex(
				/^[a-z][a-z0-9_]{0,63}$/,
				'must be lowercase letters, digits, or underscores, such as "cv"',
			)
			.describe('Lowercase name of the data item, such as "cv".'),
		value: z
			.string()
			.trim()
			.min(1)
			.max(MAX_DATA_VALUE_LENGTH)
			.describe(
				'Text to store, such as Markdown. The full text, not a change. May span several lines.',
			),
	}),
	run: async ({ key, value }, ctx) => {
		const task = requireTaskContext(ctx);
		await ctx.app.categories().saveCategoryData(ctx.wid, task.category, key, value);
		return { key };
	},
});

const setReminder = defineTool({
	name: 'set_reminder',
	description:
		'Records a reminder for the current task instance. The reminder is stored only; nothing is sent to the user.',
	schema: z.object({
		text: singleLineText,
		due_at: isoDateTime.describe(
			'ISO 8601 date and time with an offset, such as 2026-11-17T15:00:00+02:00.',
		),
	}),
	run: async (args, ctx) => {
		const task = requireTaskContext(ctx);
		const reminder = await ctx.app.reminders().addCategoryReminder(ctx.wid, task.category, task.id, args);
		return { reminder_id: reminder.id };
	},
});

const snoozeCategoryReminderTool = defineTool({
	name: 'snooze_reminder',
	description:
		'Snoozes a reminder recorded for the current task instance until a later date and time.',
	schema: z.object({
		reminder_id: z.string().min(1),
		until: isoDateTime.describe('ISO 8601 date and time with an offset.'),
	}),
	run: async (args, ctx) => {
		const task = requireTaskContext(ctx);
		const reminder = await ctx.app.reminders().snoozeCategoryReminder(ctx.wid, task.category, task.id, args);
		return { reminder_id: reminder.id, snoozed_until: reminder.snoozed_until };
	},
});

const MAX_TAGS_PER_CALL = 5;

const addTags = defineTool({
	name: 'add_tags',
	description:
		'Adds metadata tags to the current task instance. The tags are recorded as one timestamped Timeline line of [tag=...] markers. Use it to categorize the instance; it does not change its text.',
	schema: z.object({
		tags: z
			.array(
				z
					.string()
					.trim()
					.toLowerCase()
					.regex(
						/^[a-z0-9][a-z0-9_-]{0,31}$/,
						'each tag must be 1-32 lowercase letters, digits, "-" or "_", such as "gardening"',
					),
			)
			.min(1)
			.max(MAX_TAGS_PER_CALL)
			.describe(`Between 1 and ${MAX_TAGS_PER_CALL} tags, such as ["gardening", "ideas"].`),
	}),
	run: async ({ tags }, ctx) => {
		const unique = [...new Set(tags)];
		const line = unique.map((tag) => `[tag=${tag}]`).join(' ');
		const current = await readCurrentText(ctx);
		await writeCurrentText(ctx, appendLinesToSection(current, 'Timeline', [formatTimelineEntry(line)]));
		return { tags: unique };
	},
});

const listCategories = defineTool({
	name: 'list_categories',
	description:
		'Lists all existing categories in the current workspace with their IDs, titles, descriptions, and stages. Call this before creating a task so items are routed to an existing category.',
	schema: z.object({}),
	run: async (_args, ctx) => {
		const categories = await ctx.app.listCategories(ctx.wid);
		return {
			categories: categories.map((cat) => ({
				id: cat.name ?? cat.title,
				title: cat.title,
				description: cat.description,
				stages: cat.stages,
			})),
		};
	},
});

const createTask = defineTool({
	name: 'create_task',
	description:
		'Creates a new task instance in an existing category to capture a side-quest, follow-up, or standalone item. Call list_categories first if unsure which category ID to use.',
	schema: z.object({
		category: z.string().trim().min(1).describe('Existing category ID.'),
		title: singleLineText.describe('Short, clear task title.'),
		notes: z
			.string()
			.trim()
			.max(MAX_TEMPLATE_TEXT_LENGTH)
			.optional()
			.describe('Optional details or context for the task.'),
		stage: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe('Optional target stage (defaults to the category initial stage).'),
	}),
	run: async ({ category, title, notes, stage }, ctx) => {
		const body = notes ? `# ${title}\n\n${notes}` : `# ${title}`;
		const created = await ctx.app.categories().createNote(ctx.wid, category, body);
		if (stage && stage !== created.stage) {
			const moved = await transitionInstance(ctx.app, ctx.wid, created.id, stage, {
				category: created.category,
			});
			return { id: moved.id, category: moved.category, stage: moved.to, title };
		}
		return { id: created.id, category: created.category, stage: created.stage, title };
	},
});

const appendNotes = defineTool({
	name: 'append_notes',
	description:
		'Appends a progress note to the Notes section of the currently attached task (or a specified task) and records it in the Timeline.',
	schema: z.object({
		text: singleLineText,
		category: z.string().trim().min(1).optional(),
		id: z.string().trim().min(1).optional(),
	}),
	run: async ({ text, category, id }, ctx) => {
		const targetId = id ?? ctx.id;
		if (!targetId) {
			throw new PipelineError('No task is currently attached to append notes to.');
		}
		const ref = await ctx.app.instances().findInstanceRef(ctx.wid, category ?? ctx.category, targetId);
		const result = await ctx.app.instances().addNote(ctx.wid, ref.category, ref.stage, ref.id, text);
		return { id: ref.id, category: ref.category, note: result };
	},
});

const updateChecklist = defineTool({
	name: 'update_checklist',
	description:
		'Adds, checks off, or unchecks items in the Checklist section of the currently attached task.',
	schema: z.object({
		action: z.enum(['add', 'check', 'uncheck']),
		items: z.array(singleLineText).min(1).max(MAX_CHECKLIST_ITEMS),
	}),
	run: async ({ action, items }, ctx) => {
		let current = await readCurrentText(ctx);
		const timelineNotes: string[] = [];
		for (const item of items) {
			if (action === 'add') {
				current = appendLinesToSection(current, 'Checklist', [`- [ ] ${item}`]);
				timelineNotes.push(`checklist: added "${item}"`);
			} else if (action === 'check') {
				current = markChecklistItemDone(current, item);
				timelineNotes.push(`checklist: checked "${item}"`);
			} else {
				current = unmarkChecklistItemDone(current, item);
				timelineNotes.push(`checklist: unchecked "${item}"`);
			}
		}
		await writeCurrentText(ctx, withTimelineNotes(current, timelineNotes));
		return { action, count: items.length };
	},
});

const moveTaskStage = defineTool({
	name: 'move_task_stage',
	description:
		'Moves the currently attached task (or a specified task) to another lifecycle stage (e.g., active, paused, completed).',
	schema: z.object({
		stage: z.string().trim().min(1),
		category: z.string().trim().min(1).optional(),
		id: z.string().trim().min(1).optional(),
	}),
	run: async ({ stage, category, id }, ctx) => {
		const targetId = id ?? ctx.id;
		if (!targetId) {
			throw new PipelineError('No task is currently attached to move.');
		}
		const moved = await transitionInstance(ctx.app, ctx.wid, targetId, stage, {
			category: category ?? ctx.category,
		});
		return moved;
	},
});

const addReminder = defineTool({
	name: 'add_reminder',
	description:
		'Attaches a reminder to the currently attached task (or a specified task) from a spoken thought.',
	schema: z.object({
		text: singleLineText,
		due_at: isoDateTime.describe(
			'ISO 8601 date and time with an offset, such as 2026-11-17T15:00:00+02:00.',
		),
		category: z.string().trim().min(1).optional(),
		id: z.string().trim().min(1).optional(),
	}),
	run: async ({ text, due_at, category, id }, ctx) => {
		const targetId = id ?? ctx.id;
		if (!targetId) {
			throw new PipelineError('No task is currently attached to add a reminder to.');
		}
		const ref = await ctx.app.instances().findInstanceRef(ctx.wid, category ?? ctx.category, targetId);
		const reminder = await ctx.app.reminders().addCategoryReminder(ctx.wid, ref.category, ref.id, {
			text,
			due_at,
		});
		return { reminder_id: reminder.id, category: ref.category, id: ref.id };
	},
});

export const FOCUS_TOOL_NAMES: readonly string[] = [
	'list_categories',
	'create_task',
	'append_notes',
	'update_checklist',
	'move_task_stage',
	'add_reminder',
];

/** Tools available to stage agents. An agent may use only the tools it lists in its front matter. */
export const TOOL_REGISTRY: ToolRegistry = createRegistry([
	addToChecklist,
	markChecklistItemDoneTool,
	unmarkChecklistItemDoneTool,
	recordEvent,
	addNoteTool,
	updateNoteTool,
	addTags,
	addToTemplateChecklist,
	addToTemplate,
	setCategoryData,
	setReminder,
	snoozeCategoryReminderTool,
	listCategories,
	createTask,
	appendNotes,
	updateChecklist,
	moveTaskStage,
	addReminder,
]);
