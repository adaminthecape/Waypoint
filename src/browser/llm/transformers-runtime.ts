import type {
	LogitsProcessor,
	LogitsProcessorList,
	ProgressInfo,
	Tensor,
	TextGenerationPipeline,
	TextStreamer,
} from '@huggingface/transformers';
import type { LocalGenerateRequest, LocalModelRuntime } from '../../core/llm/local/client.js';
import type { LocalMessage } from '../../core/llm/local/protocol.js';
import { ModelLoadTracker } from '../../core/llm/local/model-load.js';
import type { ToolValueGate } from '../../core/llm/local/tool-value-gate.js';
import type { ToolDefinition } from '../../core/llm/openai.js';
import { PipelineError } from '../../core/utils/errors.js';

type TransformersModule = typeof import('@huggingface/transformers');

interface LoadedModel {
	modelId: string;
	lib: TransformersModule;
	generator: TextGenerationPipeline;
	tokenStrings: string[];
}

const DTYPE = 'q4f16';
// A full-sequence forward pass computes logits for every prompt token, at vocab × tokens × 4 bytes.
// A 5K-token prompt needs about 3 GB in one buffer, which WebGPU cannot allocate, so prompts are
// prefilled in chunks of this many tokens.
const PREFILL_CHUNK_TOKENS = 128;
// Qwen3 skips its thinking block when the prompt ends with these. The prefix is part of the input only,
// so it never appears in the text the runtime returns.
const QWEN3_NO_THINK_SUFFIX = ' /no_think';
// The chat template emits this when thinking is disabled. Qwen3.5 is only controlled by it, not the suffix.
const NO_THINK_PREFIX = '<think>\n\n</think>\n\n';

function isQwen3(modelId: string): boolean {
	return /Qwen3-/.test(modelId);
}

function hasThinkingBlock(modelId: string): boolean {
	return /Qwen3(\.\d+)?-/.test(modelId);
}

function toOpenAiTools(tools: ToolDefinition[]) {
	return tools.map((tool) => ({
		type: 'function',
		function: { name: tool.name, description: tool.description, parameters: tool.parameters },
	}));
}

function withNoThinkSuffix(messages: LocalMessage[]): LocalMessage[] {
	let lastUser = -1;
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i]!.role === 'user') {
			lastUser = i;
			break;
		}
	}
	if (lastUser < 0) return messages;
	return messages.map((message, index) =>
		index === lastUser
			? { ...message, content: `${message.content}${QWEN3_NO_THINK_SUFFIX}` }
			: message,
	);
}

/**
 * Generates from `input`, first running all but its last token through the model in chunks to fill
 * the KV cache. `generate` then processes only the final token, so no pass holds logits for the whole
 * prompt. The cache is released afterwards because `generate` keeps any cache it was handed.
 */
export async function generateWithChunkedPrefill(
	generator: TextGenerationPipeline,
	lib: TransformersModule,
	input: string,
	options: {
		maxNewTokens: number;
		streamer?: TextStreamer;
		logitsProcessor?: LogitsProcessorList;
	},
): Promise<void> {
	const { model, tokenizer } = generator;
	const ids = tokenizer.encode(input, { add_special_tokens: false }).map(BigInt);
	const cache = new lib.DynamicCache();
	try {
		for (let start = 0; start < ids.length - 1; start += PREFILL_CHUNK_TOKENS) {
			const end = Math.min(start + PREFILL_CHUNK_TOKENS, ids.length - 1);
			const outputs = await model.forward({
				input_ids: new lib.Tensor('int64', ids.slice(start, end), [1, end - start]),
				attention_mask: new lib.Tensor('int64', new Array<bigint>(end).fill(1n), [1, end]),
				past_key_values: cache,
			});
			// Standard-cache models name their outputs `present.*`, and the cache holds them as `past_key_values.*`.
			const presents: Record<string, Tensor> = {};
			for (const name in outputs) {
				if (name.startsWith('present'))
					presents[name.replace('present', 'past_key_values')] = outputs[name];
			}
			cache.update(presents);
			const kept = new Set<unknown>(Object.values(presents));
			for (const tensor of Object.values(outputs) as Tensor[]) {
				if (tensor.location === 'gpu-buffer' && !kept.has(tensor)) tensor.dispose();
			}
		}

		await model.generate({
			input_ids: new lib.Tensor('int64', ids, [1, ids.length]),
			attention_mask: new lib.Tensor('int64', new Array<bigint>(ids.length).fill(1n), [
				1,
				ids.length,
			]),
			past_key_values: cache,
			max_new_tokens: options.maxNewTokens,
			do_sample: false,
			streamer: options.streamer,
			logits_processor: options.logitsProcessor,
		});
	} finally {
		await cache.dispose();
	}
}

/**
 * Masks every token that would take the tool value outside the gate's legal values. Written as a
 * subclass because Transformers.js only accepts `LogitsProcessor` instances. The class is built
 * inside this module so the library is never loaded eagerly.
 */
function createToolValueProcessor(
	lib: TransformersModule,
	tokenStrings: readonly string[],
	gate: ToolValueGate,
): LogitsProcessor {
	class ToolValueProcessor extends lib.LogitsProcessor {
		private consumed: number | null = null;
		private valueText = '';

		_call(inputIds: bigint[][], logits: Tensor): Tensor {
			const ids = inputIds[0] ?? [];
			// The first call sees only the prompt, so generated tokens start from its length.
			if (this.consumed === null) this.consumed = ids.length;
			for (; this.consumed < ids.length; this.consumed++) {
				this.valueText += tokenStrings[Number(ids[this.consumed])] ?? '';
			}
			if (gate.isComplete(this.valueText)) return logits;

			const scores = logits.data as Float32Array;
			for (let id = 0; id < scores.length; id++) {
				const piece = tokenStrings[id];
				if (piece === undefined || !gate.isViable(this.valueText + piece)) scores[id] = -Infinity;
			}
			return logits;
		}
	}
	return new ToolValueProcessor();
}

/** Runs a Transformers.js text-generation pipeline in the browser, using WebGPU. */
export class TransformersLocalModelRuntime implements LocalModelRuntime {
	private current: { modelId: string; ready: Promise<LoadedModel> } | null = null;
	// Generations run one at a time, so a session never runs two forward passes at once.
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private readonly loadTracker = new ModelLoadTracker()) {}

	generate(request: LocalGenerateRequest): Promise<string> {
		const result = this.queue.then(() =>
			this.modelFor(request.modelId).then((loaded) => this.run(loaded, request)),
		);
		this.queue = result.catch(() => undefined);
		return result;
	}

	private modelFor(modelId: string): Promise<LoadedModel> {
		if (this.current?.modelId === modelId) return this.current.ready;
		const previous = this.current;
		// Releasing the old pipeline frees its GPU buffers before the new model is loaded.
		previous?.ready.then((loaded) => loaded.generator.dispose()).catch(() => undefined);
		const ready = this.load(modelId);
		this.current = { modelId, ready };
		// A failed load must not be cached, so the next request retries it.
		ready.catch(() => {
			if (this.current?.ready === ready) this.current = null;
		});
		return ready;
	}

	private async load(modelId: string): Promise<LoadedModel> {
		const tracker = this.loadTracker;
		tracker.update({ state: 'loading', modelId, file: null, progress: null });
		try {
			const lib: TransformersModule = await import('@huggingface/transformers');
			const generator: TextGenerationPipeline = await lib.pipeline('text-generation', modelId, {
				device: 'webgpu',
				dtype: DTYPE,
				progress_callback: (info: ProgressInfo) => {
					if (info.status === 'initiate' || info.status === 'download') {
						tracker.update({ state: 'loading', modelId, file: info.file, progress: 0 });
					} else if (info.status === 'progress') {
						tracker.update({
							state: 'loading',
							modelId,
							file: info.file,
							progress: Math.round(info.progress),
						});
					} else if (info.status === 'done') {
						tracker.update({ state: 'loading', modelId, file: info.file, progress: null });
					}
				},
			});
			const { tokenizer, model } = generator;
			// Multimodal configs such as Qwen3.5 nest the text vocabulary under `text_config`.
			const config = model.config as { vocab_size?: number; text_config?: { vocab_size?: number } };
			const vocabSize = config.vocab_size ?? config.text_config?.vocab_size;
			if (vocabSize === undefined)
				throw new Error(`Model ${modelId} has no vocab_size in its config.`);
			// Decoding every id once lets the processor test candidate tokens by their text.
			const decodeOptions = { clean_up_tokenization_spaces: false };
			const tokenStrings = Array.from({ length: vocabSize }, (_, id) =>
				tokenizer.decode([id], decodeOptions),
			);
			tracker.update({ state: 'ready', modelId });
			return { modelId, lib, generator, tokenStrings };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			tracker.update({ state: 'error', modelId, message });
			throw error;
		}
	}

	private async run(loaded: LoadedModel, request: LocalGenerateRequest): Promise<string> {
		const { lib, generator, tokenStrings } = loaded;
		const messages = isQwen3(request.modelId)
			? withNoThinkSuffix(request.messages)
			: request.messages;
		const template = generator.tokenizer.apply_chat_template(messages, {
			tools: toOpenAiTools(request.tools),
			add_generation_prompt: true,
			tokenize: false,
		}) as string;
		const noThink = hasThinkingBlock(request.modelId) ? NO_THINK_PREFIX : '';
		const input = `${template}${noThink}${request.prefill}`;
		const promptTokens = generator.tokenizer.encode(input).length;

		let generated = '';
		const streamer = new lib.TextStreamer(generator.tokenizer, {
			skip_prompt: true,
			skip_special_tokens: false,
			callback_function: (text: string) => {
				generated += text;
				request.onText(generated);
			},
		});

		const processors = new lib.LogitsProcessorList();
		processors.push(createToolValueProcessor(lib, tokenStrings, request.gate));

		try {
			await generateWithChunkedPrefill(generator, lib, input, {
				maxNewTokens: request.maxNewTokens,
				streamer,
				logitsProcessor: processors,
			});
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new PipelineError(
				`The in-browser model failed on a prompt of ${promptTokens} tokens: ${reason}`,
			);
		}
		return generated;
	}
}
