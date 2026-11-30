import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedMessage {
	role: string;
	content: string | null;
	tool_call_id?: string;
	tool_calls?: unknown[];
}

export interface RecordedRequest {
	model: string;
	stream: boolean;
	messages: RecordedMessage[];
	tools?: unknown[];
	reasoning_effort?: string;
}

export interface ScriptedReply {
	content?: string;
	tool_calls?: unknown[];
	/** Returned as `message.reasoning`, as Ollama does for thinking models. */
	reasoning?: string;
	/** Returned as `usage.completion_tokens_details.reasoning_tokens` when set. */
	reasoning_tokens?: number;
}

/** `'hang'` keeps the request open without replying, to exercise timeouts. */
export type Script = (ScriptedReply | 'hang')[];

export interface FakeOllama {
	host: string;
	requests: RecordedRequest[];
	close(): Promise<void>;
}

function readBody(request: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		let body = '';
		request.setEncoding('utf8');
		request.on('data', (chunk: string) => (body += chunk));
		request.on('end', () => resolve(body));
		request.on('error', reject);
	});
}

/**
 * Starts a local HTTP server that answers `POST /v1/chat/completions` (the OpenAI-compatible
 * endpoint) from a script, one reply per request.
 */
export async function startFakeOllama(script: Script): Promise<FakeOllama> {
	const requests: RecordedRequest[] = [];
	const replies = [...script];
	const server: Server = createServer(async (request, response) => {
		if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
			response.writeHead(404, { 'Content-Type': 'text/plain' });
			response.end('not found');
			return;
		}
		requests.push(JSON.parse(await readBody(request)) as RecordedRequest);
		const next = replies.shift();
		if (next === 'hang') {
			return;
		}
		if (next === undefined) {
			response.writeHead(500, { 'Content-Type': 'text/plain' });
			response.end('no scripted reply left');
			return;
		}
		const toolCalls = next.tool_calls;
		response.writeHead(200, { 'Content-Type': 'application/json' });
		response.end(
			JSON.stringify({
				id: 'chatcmpl-test',
				object: 'chat.completion',
				created: 0,
				model: 'fake',
				choices: [
					{
						index: 0,
						message: {
							role: 'assistant',
							content: next.content ?? null,
							...(toolCalls ? { tool_calls: toolCalls } : {}),
							...(next.reasoning === undefined ? {} : { reasoning: next.reasoning }),
						},
						finish_reason: toolCalls ? 'tool_calls' : 'stop',
					},
				],
				...(next.reasoning_tokens === undefined
					? {}
					: {
							usage: {
								prompt_tokens: 1,
								completion_tokens: 1,
								total_tokens: 2,
								completion_tokens_details: { reasoning_tokens: next.reasoning_tokens },
							},
						}),
			}),
		);
	});

	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;
	return {
		host: `http://127.0.0.1:${port}`,
		requests,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.closeAllConnections();
				server.close((err) => (err ? reject(err) : resolve()));
			}),
	};
}
