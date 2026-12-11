import { hasWebGpuSupport } from '@/services/platform.js';

export type BrowserTtsDevice = 'wasm' | 'webgpu';

export interface BrowserTtsModelPreset {
	id: string;
	label: string;
	language: string;
	sizeLabel: string;
	sampleText: string;
}

export const BROWSER_TTS_PRESETS: readonly BrowserTtsModelPreset[] = [
	{
		id: 'Xenova/mms-tts-eng',
		label: 'MMS-TTS English',
		language: 'English',
		sizeLabel: '~145 MB',
		sampleText: 'Hello! Welcome to your voice language coaching session. How was your day?',
	},
	{
		id: 'Xenova/mms-tts-fra',
		label: 'MMS-TTS French',
		language: 'French',
		sizeLabel: '~145 MB',
		sampleText: 'Bonjour ! Je voudrais un café et un croissant, s’il vous plaît.',
	},
	{
		id: 'Xenova/mms-tts-spa',
		label: 'MMS-TTS Spanish',
		language: 'Spanish',
		sizeLabel: '~145 MB',
		sampleText: '¡Hola! ¿Cómo estás hoy? Me gustaría practicar español contigo.',
	},
	{
		id: 'Xenova/mms-tts-deu',
		label: 'MMS-TTS German',
		language: 'German',
		sizeLabel: '~145 MB',
		sampleText: 'Guten Tag! Wie geht es Ihnen? Ich möchte heute Deutsch üben.',
	},
	{
		id: 'Xenova/mms-tts-por',
		label: 'MMS-TTS Portuguese',
		language: 'Portuguese',
		sizeLabel: '~145 MB',
		sampleText: 'Olá! Tudo bem? Gostaria de praticar português com você hoje.',
	},
];

export interface TtsLoadProgress {
	status: string;
	file?: string;
	progress?: number;
}

export interface BrowserTtsSynthesisResult {
	audioBlob: Blob;
	audioUrl: string;
	samplingRate: number;
	durationSeconds: number;
	synthesisMs: number;
}

type TransformersModule = typeof import('@huggingface/transformers');
type TextToAudioRunner = (text: string) => Promise<{
	audio: Float32Array;
	sampling_rate: number;
}>;

let cachedModelId: string | null = null;
let cachedDevice: BrowserTtsDevice | null = null;
let cachedRunner: TextToAudioRunner | null = null;
let cachedLoadPromise: Promise<TextToAudioRunner> | null = null;

/** Encodes mono `Float32Array` PCM samples (-1..1) into a 16-bit WAV `Blob`. */
export function encodePcmToWavBlob(samples: Float32Array, sampleRate: number): Blob {
	const numSamples = samples.length;
	const dataByteLength = numSamples * 2;
	const buffer = new ArrayBuffer(44 + dataByteLength);
	const view = new DataView(buffer);

	const writeString = (offset: number, value: string) => {
		for (let i = 0; i < value.length; i += 1) {
			view.setUint8(offset + i, value.charCodeAt(i));
		}
	};

	writeString(0, 'RIFF');
	view.setUint32(4, 36 + dataByteLength, true);
	writeString(8, 'WAVE');
	writeString(12, 'fmt ');
	view.setUint32(16, 16, true); // PCM chunk size
	view.setUint16(20, 1, true); // PCM format
	view.setUint16(22, 1, true); // Mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true); // Byte rate
	view.setUint16(32, 2, true); // Block align
	view.setUint16(34, 16, true); // Bits per sample
	writeString(36, 'data');
	view.setUint32(40, dataByteLength, true);

	let offset = 44;
	for (let i = 0; i < numSamples; i += 1) {
		const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
		view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
		offset += 2;
	}

	return new Blob([buffer], { type: 'audio/wav' });
}

/** Loads (and caches) a browser neural TTS pipeline via `@huggingface/transformers`. */
export async function loadBrowserTtsModel(
	modelId: string,
	device: BrowserTtsDevice,
	onProgress?: (progress: TtsLoadProgress) => void,
): Promise<{ loadMs: number }> {
	const trimmedId = modelId.trim();
	if (!trimmedId) {
		throw new Error('Please provide a Hugging Face ONNX TTS model ID.');
	}
	if (device === 'webgpu' && !hasWebGpuSupport()) {
		throw new Error('WebGPU is not available in this browser; switch device to WASM.');
	}

	if (cachedRunner && cachedModelId === trimmedId && cachedDevice === device) {
		return { loadMs: 0 };
	}

	const start = performance.now();
	if (!cachedLoadPromise || cachedModelId !== trimmedId || cachedDevice !== device) {
		cachedRunner = null;
		cachedModelId = trimmedId;
		cachedDevice = device;
		cachedLoadPromise = (async () => {
			const lib: TransformersModule = await import('@huggingface/transformers');
			const pipe = await lib.pipeline('text-to-speech', trimmedId, {
				device,
				progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
					onProgress?.({
						status: info.status ?? 'loading',
						file: info.file,
						progress: typeof info.progress === 'number' ? info.progress : undefined,
					});
				},
			});
			const runner: TextToAudioRunner = async (text: string) => {
				const out = await (pipe as unknown as (input: string) => Promise<{
					audio: Float32Array;
					sampling_rate: number;
				}>)(text);
				return out;
			};
			cachedRunner = runner;
			return runner;
		})().catch((err) => {
			cachedRunner = null;
			cachedModelId = null;
			cachedDevice = null;
			cachedLoadPromise = null;
			throw err;
		});
	}

	await cachedLoadPromise;
	return { loadMs: Math.round(performance.now() - start) };
}

/** Synthesizes `text` into a playable WAV `Blob` + object URL using the loaded model. */
export async function synthesizeBrowserSpeech(
	modelId: string,
	device: BrowserTtsDevice,
	text: string,
	onProgress?: (progress: TtsLoadProgress) => void,
): Promise<BrowserTtsSynthesisResult> {
	const trimmedText = text.trim();
	if (!trimmedText) {
		throw new Error('Enter some text to synthesize.');
	}
	await loadBrowserTtsModel(modelId, device, onProgress);
	if (!cachedRunner) {
		throw new Error('TTS model failed to initialize.');
	}

	const start = performance.now();
	const result = await cachedRunner(trimmedText);
	const synthesisMs = Math.round(performance.now() - start);
	const audioBlob = encodePcmToWavBlob(result.audio, result.sampling_rate);
	const audioUrl = URL.createObjectURL(audioBlob);
	const durationSeconds =
		result.sampling_rate > 0 ? result.audio.length / result.sampling_rate : 0;

	return {
		audioBlob,
		audioUrl,
		samplingRate: result.sampling_rate,
		durationSeconds,
		synthesisMs,
	};
}

/** Returns available Web Speech API voices for side-by-side comparison. */
export function listWebSpeechVoices(): SpeechSynthesisVoice[] {
	if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
		return [];
	}
	return window.speechSynthesis.getVoices();
}
