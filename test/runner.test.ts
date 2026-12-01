import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { NO_REMARK, type AgentRuntime } from '../src/core/llm/runner.js';
import { createRegistry, defineTool, type ToolRegistry } from '../src/core/llm/tools/index.js';
import { AiQueue } from '../src/core/llm/ai-queue.js';
import { transitionInstance } from '../src/core/pipeline/transitions.js';
import { startFakeOllama, type FakeOllama, type Script } from './fake-ollama.js';
import {
	getApp,
	addCategory,
	createTempWorkspace,
	logAuditNotes,
	removeWorkspace,
	workspaceRoot,
	writeAgentFile,
} from './helpers.js';
import { WorkspaceFileApi } from '../src/core/file-api/WorkspaceFileApi.js';
import { App } from '../src/core/domain/AppService.js';

const NOW = new Date(2026, 0, 2, 9, 30, 15);
const ID = '2026-01-02_093015';

let ws: WorkspaceFileApi;
let app: App;
let saved: string[];
let tools: ToolRegistry;
let servers: FakeOllama[];

const addNote = defineTool({
	name: 'add_note',
	description: 'Saves a note for the category.',
	schema: z.object({ text: z.string().min(1) }),
	run: async ({ text }) => {
		saved.push(text);
		return { saved: text };
	},
});

beforeEach(async () => {
	ws = await createTempWorkspace();
	app = getApp(workspaceRoot(ws));
	await addCategory(ws, 'garden', 'Garden');
	await app.categories().createInstance('main', 'garden', NOW);
	saved = [];
	tools = createRegistry([addNote]);
	servers = [];
});

afterEach(async () => {
	await Promise.all(servers.map((server) => server.close()));
	await removeWorkspace(ws);
});

async function serve(script: Script): Promise<FakeOllama> {
	const server = await startFakeOllama(script);
	servers.push(server);
	return server;
}

function runtime(host: string, overrides: Partial<AgentRuntime> = {}): AgentRuntime {
	return {
		provider: 'ollama',
		baseUrl: `${host}/v1`,
		apiKey: 'test-key',
		model: 'test-model',
		maxIterations: 6,
		timeoutMs: 5000,
		tools,
		...overrides,
	};
}

/** Moves the instance and runs its queued stage agent. Returns the queue and the jobs that failed. */
async function moveWithAgent(agent: AgentRuntime, target = 'active') {
	const queue = new AiQueue(app, async () => agent);
	await transitionInstance(app, 'main', ID, target, { queue });
	return { queue, failures: await queue.waitForIdle() };
}

function agentText(tools: string): string {
	return [
		'---',
		'name: garden-helper',
		'description: Helps with the garden',
		`tools: [${tools}]`,
		'---',
		'You help with the garden.',
		'',
	].join('\n');
}

function toolCall(name: string, args: unknown) {
	return { id: 'call-1', type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

/** A tool call whose arguments are sent verbatim, for testing malformed JSON. */
function rawToolCall(name: string, rawArguments: string) {
	return { id: 'call-1', type: 'function', function: { name, arguments: rawArguments } };
}

/** Lines of a section, without the blank lines around them. */
function sectionLines(text: string, heading: string): string[] {
	const lines = text.split(/\r?\n/);
	const start = lines.indexOf(`## ${heading}`);
	const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
	return lines.slice(start + 1, end === -1 ? undefined : end).filter((line) => line.trim() !== '');
}

describe('stage agents', () => {
	it('does nothing when the category has no agent for the stage', async () => {
		const server = await serve([]);

		const queue = new AiQueue(app, async () => runtime(server.host));
		const result = await transitionInstance(app, 'main', ID, 'active', { queue });

		expect(result.to).toBe('active');
		expect(await queue.waitForIdle()).toEqual([]);
		expect(server.requests).toHaveLength(0);
		expect(await logAuditNotes(ws)).toEqual(['created', 'moved from=pending to=active']);
	});

	it('runs a tool call and writes the final reply to Remarks', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: 'Water the beds' })] },
			{ content: 'Watering noted.' },
		]);

		await moveWithAgent(runtime(server.host));

		expect(saved).toEqual(['Water the beds']);
		expect(server.requests).toHaveLength(2);
		expect(server.requests[0].tools).toHaveLength(1);
		expect(server.requests[0].messages[0].content).toBe('You help with the garden.');
		expect(server.requests[0].messages[1].content).toContain(ID);
		expect(server.requests[1].messages.find((m) => m.role === 'tool')).toMatchObject({
			tool_call_id: 'call-1',
			content: JSON.stringify({ saved: 'Water the beds' }),
		});

		const instance = await app.instances().loadInstance('main', 'garden', 'active', ID);
		const text = (instance?.doc?.getText()) ?? '';
		const remarks = sectionLines(text, 'Remarks');
		expect(remarks).toHaveLength(1);
		expect(remarks[0]).toMatch(/^- .+ Watering noted\.$/);
		expect((await logAuditNotes(ws)).at(-1)).toBe('agent ok tool_calls=1 tool_errors=0');
	});

	it('moves a finished job out of the queue and into ai-queue-history.json', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: 'Water the beds' })] },
			{ content: 'Watering noted.' },
		]);

		const { queue, failures } = await moveWithAgent(runtime(server.host));

		expect(failures).toEqual([]);
		expect(await queue.listJobs('main', 'garden')).toEqual([]);
		expect(await app.categories().loadAiQueueHistory('main', 'garden')).toEqual({
			jobs: [
				expect.objectContaining({
					instanceId: ID,
					stage: 'active',
					status: 'completed',
					completedAt: expect.any(String),
				}),
			],
		});
	});

	it('skips the Remarks line when the reply contains NO_REMARK', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: 'Water the beds' })] },
			{ content: `This is an example reply ${NO_REMARK}` },
		]);

		await moveWithAgent(runtime(server.host));

		expect(saved).toEqual(['Water the beds']);
		expect((await app.instances().loadInstance('main', 'garden', 'active', ID))?.doc?.getText() ?? '').not.toContain('## Remarks');
		expect((await logAuditNotes(ws)).at(-1)).toBe('agent ok tool_calls=1 tool_errors=0');
	});

	it('reports a tool the agent did not declare, without running it', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText(''));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: 'sneaky' })] },
			{ content: 'Carrying on.' },
		]);

		await moveWithAgent(runtime(server.host));

		expect(saved).toEqual([]);
		expect(server.requests[1].messages.find((m) => m.role === 'tool')?.content).toContain(
			'not available to this agent',
		);
		expect((await logAuditNotes(ws)).at(-1)).toBe('agent ok tool_calls=1 tool_errors=1');
	});

	it('returns invalid tool arguments to the model without running the tool', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: '' })] },
			{ content: 'Fixed.' },
		]);

		await moveWithAgent(runtime(server.host));

		expect(saved).toEqual([]);
		expect(server.requests[1].messages.find((m) => m.role === 'tool')?.content).toContain(
			'Invalid arguments',
		);
		expect((await logAuditNotes(ws)).at(-1)).toBe('agent ok tool_calls=1 tool_errors=1');
	});

	it('returns arguments that are not valid JSON to the model without running the tool', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [rawToolCall('add_note', '{"text": ')] },
			{ content: 'Retrying later.' },
		]);

		await moveWithAgent(runtime(server.host));

		expect(saved).toEqual([]);
		expect(server.requests[1].messages.find((m) => m.role === 'tool')?.content).toContain(
			'arguments must be valid JSON',
		);
		expect((await logAuditNotes(ws)).at(-1)).toBe('agent ok tool_calls=1 tool_errors=1');
	});

	it('keeps the move when the AI provider is unreachable and audits the failure', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const closed = await startFakeOllama([]);
		await closed.close();

		const { queue, failures } = await moveWithAgent(runtime(closed.host));

		expect(failures).toHaveLength(1);
		expect(failures[0].message).toContain('but the active agent failed: Cannot reach the AI provider');
		expect(await app.instances().loadInstance('main', 'garden', 'active', ID)).toBeDefined();
		expect(await queue.listJobs('main', 'garden')).toEqual([
			expect.objectContaining({ instanceId: ID, stage: 'active', status: 'failed' }),
		]);
		expect((await logAuditNotes(ws)).at(-1)).toMatch(/^agent error: Cannot reach the AI provider/);
	});

	it('fails with a configuration error, without calling the model, when credentials are missing', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([]);

		const { failures } = await moveWithAgent(runtime(server.host, { apiKey: '' }));

		expect(failures[0]?.message).toContain('AI integration "ollama" is missing an API key');

		expect(await app.instances().loadInstance('main', 'garden', 'active', ID)).toBeDefined();
	});

	it('fails when the AI provider does not reply within the timeout', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve(['hang']);

		const { failures } = await moveWithAgent(runtime(server.host, { timeoutMs: 100 }));

		expect(failures[0]?.message).toContain('The AI provider did not respond within 100 ms');

		expect((await logAuditNotes(ws)).at(-1)).toBe(
			'agent error: The AI provider did not respond within 100 ms.',
		);
	});

	it('stops at the iteration limit and keeps the effects of the tool calls already run', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('add_note'));
		const server = await serve([
			{ tool_calls: [toolCall('add_note', { text: 'a' })] },
			{ tool_calls: [toolCall('add_note', { text: 'b' })] },
		]);

		const { failures } = await moveWithAgent(runtime(server.host, { maxIterations: 2 }));

		expect(failures[0]?.message).toContain('Stopped after 2 iterations without a final reply.');

		expect(server.requests).toHaveLength(2);
		expect(saved).toEqual(['a', 'b']);
	});

	it('rejects an agent that lists an unknown tool before calling the model', async () => {
		await writeAgentFile(ws, 'garden', 'active', agentText('missing_tool'));
		const server = await serve([]);

		const { failures } = await moveWithAgent(runtime(server.host));

		expect(failures[0]?.message).toContain('lists unknown tool "missing_tool"');

		expect(server.requests).toHaveLength(0);
		expect((await logAuditNotes(ws)).at(-1)).toMatch(/^agent error: /);
	});
});

describe('AI queue', () => {
	it('runs queued stage agents one at a time, in the order they were queued', async () => {
		await writeAgentFile(ws, 'garden', 'pending', agentText(''));
		const second = await app.categories().createInstance('main', 'garden', new Date(2026, 0, 2, 9, 31, 0));
		const server = await serve([{ content: 'First.' }, { content: 'Second.' }]);
		const queue = new AiQueue(app, async () => runtime(server.host));

		await queue.enqueueStageAgent('main', await app.instances().findInstanceRef('main', 'garden', ID), 'first');
		await queue.enqueueStageAgent('main', second, 'second');

		expect(await queue.waitForIdle()).toEqual([]);
		expect(server.requests).toHaveLength(2);
		expect(server.requests[0].messages[1].content).toContain(ID);
		expect(server.requests[1].messages[1].content).toContain(second.id);
		expect(await queue.listJobs('main', 'garden')).toEqual([]);
	});

	it('skips a queued agent whose instance has moved on from the stage it was queued for', async () => {
		await writeAgentFile(ws, 'garden', 'pending', agentText(''));
		const server = await serve([]);
		const queue = new AiQueue(app, async () => runtime(server.host));
		const queuedRef = await app.instances().findInstanceRef('main', 'garden', ID);
		await transitionInstance(app, 'main', ID, 'active');

		await queue.enqueueStageAgent('main', queuedRef, 'Stale');

		expect(await queue.waitForIdle()).toEqual([]);
		expect(server.requests).toHaveLength(0);
		expect(await queue.listJobs('main', 'garden')).toEqual([]);
		expect((await logAuditNotes(ws)).at(-1)).toBe(
			'skipped queued agent "Stale": the instance is now in active',
		);
	});
});

