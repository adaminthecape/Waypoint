import type { LogitsProcessor, Tensor, TextGenerationPipeline } from '@huggingface/transformers';
import type { LocalGenerateRequest, LocalModelRuntime } from '../../core/llm/local/client.js';
import type { LocalMessage } from '../../core/llm/local/protocol.js';
import type { ToolValueGate } from '../../core/llm/local/tool-value-gate.js';
import type { ToolDefinition } from '../../core/llm/openai.js';

type TransformersModule = typeof import('@huggingface/transformers');

interface LoadedModel {
	modelId: string;
	lib: TransformersModule;
	generator: TextGenerationPipeline;
	tokenStrings: string[];
}

const DTYPE = 'q4f16';
// Qwen3 skips its thinking block when the prompt ends with these. The prefix is part of the input only,
// so it never appears in the text the runtime returns.
const QWEN3_NO_THINK_SUFFIX = ' /no_think';
const QWEN3_NO_THINK_PREFIX = '<think>\n\n</think>\n\n';

function isQwen3(modelId: string): boolean {
	return /Qwen3-/.test(modelId);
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

	generate(request: LocalGenerateRequest): Promise<string> {
		return this.modelFor(request.modelId).then((loaded) => this.run(loaded, request));
	}

	private modelFor(modelId: string): Promise<LoadedModel> {
		if (this.current?.modelId === modelId) return this.current.ready;
		const ready = this.load(modelId);
		this.current = { modelId, ready };
		// A failed load must not be cached, so the next request retries it.
		ready.catch(() => {
			if (this.current?.ready === ready) this.current = null;
		});
		return ready;
	}

	private async load(modelId: string): Promise<LoadedModel> {
		const lib: TransformersModule = await import('@huggingface/transformers');
		const generator: TextGenerationPipeline = await lib.pipeline('text-generation', modelId, {
			device: 'webgpu',
			dtype: DTYPE,
		});
		const { tokenizer, model } = generator;
		const vocabSize = (model.config as { vocab_size?: number }).vocab_size;
		if (vocabSize === undefined)
			throw new Error(`Model ${modelId} has no vocab_size in its config.`);
		// Decoding every id once lets the processor test candidate tokens by their text.
		const decodeOptions = { clean_up_tokenization_spaces: false };
		const tokenStrings = Array.from({ length: vocabSize }, (_, id) =>
			tokenizer.decode([id], decodeOptions),
		);
		return { modelId, lib, generator, tokenStrings };
	}

	private async run(loaded: LoadedModel, request: LocalGenerateRequest): Promise<string> {
		const { lib, generator, tokenStrings } = loaded;
		const qwen3 = isQwen3(request.modelId);
		const messages = qwen3 ? withNoThinkSuffix(request.messages) : request.messages;
		const template = generator.tokenizer.apply_chat_template(messages, {
			tools: toOpenAiTools(request.tools),
			add_generation_prompt: true,
			tokenize: false,
		}) as string;
		const input = `${template}${qwen3 ? QWEN3_NO_THINK_PREFIX : ''}${request.prefill}`;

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

		await generator(input, {
			max_new_tokens: request.maxNewTokens,
			do_sample: false,
			return_full_text: false,
			streamer,
			logits_processor: processors,
		});
		return generated;
	}
}
