import { parseArgs } from 'node:util';
import { isCloudWorkspace } from './core/config/app-config.js';
import { PipelineError } from './core/utils/errors.js';
import { COMMAND_TARGETS, type Command } from './core/pipeline/transitions.js';
import type { PipelineService } from './core/service/pipeline-service.js';
import { createNodeApp } from './node/composition.js';

const USAGE = `Usage: agent-pipeline <command> [options]

Commands:
  create-category <name> --title <text> [--stages <s1,s2,...>]
                                     Create an empty category
  create <category>                  Create an instance in a category's initial stage
  list [--category <name>] [--stage <stage>]
                                     List instances (all stages by default)
  move <id> <stage> [--category <name>]
                                     Move an instance to a target stage
  start <id> [--category <name>]     Move an instance to active
  pause <id> [--category <name>]     Move an instance to paused
  complete <id> [--category <name>]  Move an instance to completed
  archive <id> [--category <name>]   Move an instance to archived
  set-provider <name>                Select an AI integration (created if new)
  set-model <model>                  Set the selected integration's model
  list-workspaces                    List workspaces; the selected one is marked with *
  add-workspace <name> --path <path> [--description <text>]
                                     Register a workspace (does not select it)
  select-workspace <name>            Set the selected workspace
  help                               Show this help text`;

const WORKSPACE_COMMANDS = new Set([
	'create-category',
	'create',
	'list',
	'move',
	...Object.keys(COMMAND_TARGETS),
]);

type Options = Record<string, string | boolean | undefined>;

function usageError(message: string): PipelineError {
	return new PipelineError(message, 'invalid');
}

function parseOptions(argv: string[]): { values: Options; positionals: string[] } {
	try {
		const { values, positionals } = parseArgs({
			args: argv,
			allowPositionals: true,
			strict: true,
			options: {
				category: { type: 'string' },
				stage: { type: 'string' },
				stages: { type: 'string' },
				title: { type: 'string' },
				path: { type: 'string' },
				description: { type: 'string' },
				help: { type: 'boolean', short: 'h' },
			},
		});
		return { values, positionals };
	} catch (err) {
		throw usageError(err instanceof Error ? err.message : String(err));
	}
}

/** Options each command accepts. Any other option given to a command is a usage error. */
const ALLOWED_OPTIONS: Record<string, readonly string[]> = {
	'create-category': ['title', 'stages'],
	create: [],
	list: ['category', 'stage'],
	move: ['category'],
	...Object.fromEntries(Object.keys(COMMAND_TARGETS).map((command) => [command, ['category']])),
	'set-provider': [],
	'set-model': [],
	'list-workspaces': [],
	'add-workspace': ['path', 'description'],
	'select-workspace': [],
};

function checkOptions(values: Options, command: string): void {
	const allowed = ALLOWED_OPTIONS[command];
	for (const [key, value] of Object.entries(values)) {
		if (key !== 'help' && value !== undefined && !allowed.includes(key)) {
			throw usageError(`--${key} is not valid for ${command}.`);
		}
	}
}

function requireSingleArgument(args: string[], usage: string): string {
	if (args.length !== 1) {
		throw usageError(`Usage: agent-pipeline ${usage}`);
	}
	return args[0];
}

async function run(argv: string[], loadService: () => PipelineService): Promise<number> {
	const { values, positionals } = parseOptions(argv);
	const [command, ...args] = positionals;

	if (command === undefined || command === 'help' || values.help === true) {
		console.log(USAGE);
		return 0;
	}

	if (Object.hasOwn(ALLOWED_OPTIONS, command)) {
		checkOptions(values, command);
	}

	const service = loadService();

	if (WORKSPACE_COMMANDS.has(command)) {
		await service.ensureWorkspace();
	}

	if (command === 'create-category') {
		const usage = 'create-category <name> --title <text> [--stages <s1,s2,...>]';
		const name = requireSingleArgument(args, usage);
		if (typeof values.title !== 'string') {
			throw usageError(`Usage: agent-pipeline ${usage}`);
		}
		const stages =
			typeof values.stages === 'string'
				? values.stages.split(',').map((s) => s.trim())
				: undefined;
		const created = await service.createCategory(name, values.title, undefined, stages ? { stages } : undefined);
		console.log(`Created category ${created.name}: ${created.title}`);
		return 0;
	}

	if (command === 'create') {
		const category = requireSingleArgument(args, 'create <category>');
		const created = await service.createInstance(category);
		console.log(created.id);
		return 0;
	}

	if (command === 'list') {
		if (args.length > 0) {
			throw usageError('Usage: agent-pipeline list [--category <name>] [--stage <stage>]');
		}
		const stage = typeof values.stage === 'string' ? values.stage : undefined;
		const category = typeof values.category === 'string' ? values.category : undefined;
		const items = await service.listInstances({ category, stage });
		if (items.length === 0) {
			console.log('No instances found.');
			return 0;
		}
		for (const item of items) {
			const intent = item.intent === '' ? '' : `  - ${item.intent}`;
			console.log(`${item.id}  ${item.category}  ${item.stage}  ${item.title}${intent}`);
		}
		return 0;
	}

	if (command === 'move') {
		if (args.length !== 2) {
			throw usageError('Usage: agent-pipeline move <id> <stage> [--category <name>]');
		}
		const [id, target] = args;
		const category = typeof values.category === 'string' ? values.category : undefined;
		const result = await service.transitionInstance(id, target, { category });
		console.log(`${result.id}: ${result.from} -> ${result.to}`);
		return 0;
	}

	if (Object.hasOwn(COMMAND_TARGETS, command)) {
		const id = requireSingleArgument(args, `${command} <id> [--category <name>]`);
		const category = typeof values.category === 'string' ? values.category : undefined;
		const result = await service.transitionInstance(id, COMMAND_TARGETS[command as Command], {
			category,
		});
		console.log(`${result.id}: ${result.from} -> ${result.to}`);
		return 0;
	}

	if (command === 'set-provider') {
		const name = requireSingleArgument(args, 'set-provider <name>');
		await service.setProvider(name);
		console.log(`AI provider set to ${name}.`);
		return 0;
	}

	if (command === 'set-model') {
		const model = requireSingleArgument(args, 'set-model <model>');
		await service.setModel(model);
		console.log(`AI model set to ${model}.`);
		return 0;
	}

	if (command === 'list-workspaces') {
		if (args.length > 0) {
			throw usageError('Usage: agent-pipeline list-workspaces');
		}
		const { selected, workspaces } = await service.listWorkspaces();
		if (workspaces.length === 0) {
			console.log('No workspaces. Add one with add-workspace.');
			return 0;
		}
		for (const workspace of workspaces) {
			const marker = workspace.name === selected ? '*' : ' ';
			const location = isCloudWorkspace(workspace)
				? `${workspace.cloudUrl} (${workspace.remoteWorkspaceId})`
				: workspace.path;
			const description = workspace.description ? `  - ${workspace.description}` : '';
			console.log(`${marker} ${workspace.name}  ${location}${description}`);
		}
		return 0;
	}

	if (command === 'add-workspace') {
		const usage = 'add-workspace <name> --path <path> [--description <text>]';
		const name = requireSingleArgument(args, usage);
		if (typeof values.path !== 'string') {
			throw usageError(`Usage: agent-pipeline ${usage}`);
		}
		const description = typeof values.description === 'string' ? values.description : undefined;
		await service.addWorkspace({ name, path: values.path, description });
		console.log(`Added workspace ${name}. Select it with select-workspace ${name}.`);
		return 0;
	}

	if (command === 'select-workspace') {
		const name = requireSingleArgument(args, 'select-workspace <name>');
		await service.selectWorkspace(name);
		console.log(`Selected workspace ${name}.`);
		return 0;
	}

	throw usageError(`Unknown command: ${command}\n\n${USAGE}`);
}

async function main(argv: string[]): Promise<number> {
	const loaded: { service?: PipelineService } = {};
	const loadService = () => (loaded.service ??= createNodeApp().service);
	let exitCode: number;
	try {
		exitCode = await run(argv, loadService);
	} catch (err) {
		if (err instanceof PipelineError) {
			console.error(err.message);
			exitCode = err.exitCode;
		} else {
			console.error(err instanceof Error ? err.message : String(err));
			exitCode = 1;
		}
	}
	if (loaded.service === undefined) {
		return exitCode;
	}
	const failures = await loaded.service.waitForAiQueue();
	for (const failure of failures) {
		console.error(`AI agent failed for ${failure.instanceId} (${failure.stage}): ${failure.message}`);
	}
	return failures.length > 0 ? 1 : exitCode;
}

process.exitCode = await main(process.argv.slice(2));
