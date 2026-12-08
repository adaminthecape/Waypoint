import { resampleTo16k, TARGET_SAMPLE_RATE } from '@/services/audioRecorder.js';

export type ChimeKind = 'start' | 'logged' | 'wake' | 'end';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
	if (typeof window === 'undefined') return null;
	const AudioCtx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AudioCtx) return null;
	if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
		sharedAudioCtx = new AudioCtx();
	}
	if (sharedAudioCtx.state === 'suspended') {
		void sharedAudioCtx.resume().catch(() => {});
	}
	return sharedAudioCtx;
}

/**
 * Plays a gentle, non-intrusive sine chime for Focus Mode feedback.
 * Fails silently if Web Audio is unavailable.
 */
export function playChime(kind: ChimeKind): void {
	const ctx = getAudioContext();
	if (!ctx) return;

	try {
		const now = ctx.currentTime;
		const playTone = (freq: number, startOffset: number, duration: number, peak = 0.06) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(freq, now + startOffset);
			gain.gain.setValueAtTime(0.0001, now + startOffset);
			gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.015);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(now + startOffset);
			osc.stop(now + startOffset + duration + 0.02);
		};

		switch (kind) {
			case 'start':
				playTone(523.25, 0, 0.14); // C5
				playTone(659.25, 0.1, 0.18); // E5
				break;
			case 'logged':
				playTone(587.33, 0, 0.12, 0.045); // D5 soft single blip
				break;
			case 'wake':
				playTone(659.25, 0, 0.12); // E5
				playTone(783.99, 0.08, 0.16); // G5
				break;
			case 'end':
				playTone(659.25, 0, 0.14); // E5
				playTone(523.25, 0.11, 0.22); // C5
				break;
		}
	} catch {
		// Ignore audio playback errors
	}
}

export interface VadListenerOptions {
	onUtterance: (samples16k: Float32Array) => void;
	onLevel?: (level: number) => void;
	onSpeakingChange?: (speaking: boolean) => void;
	/** RMS threshold above which audio counts as speech. Default 0.018. */
	speechThreshold?: number;
	/** Silence duration in ms after speech before finalizing utterance. Default 1250. */
	silenceMs?: number;
}

export interface VadListener {
	/** Mutes/unmutes capture (used during TTS playback + tail buffer to prevent self-triggering). */
	setMuted(muted: boolean): void;
	stop(): Promise<void>;
}

/**
 * Starts continuous microphone Voice Activity Detection (VAD) in the WebView.
 * Buffers 16 kHz mono float32 PCM during detected speech and emits each complete utterance.
 */
export async function startVadListener(options: VadListenerOptions): Promise<VadListener> {
	if (!navigator.mediaDevices?.getUserMedia) {
		throw new Error('Microphone capture is not supported in this WebView.');
	}

	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			channelCount: 1,
			echoCancellation: true,
			noiseSuppression: true,
		},
	});

	const AudioCtx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
	const ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
	if (ctx.state === 'suspended') {
		await ctx.resume();
	}

	const source = ctx.createMediaStreamSource(stream);
	const processor = ctx.createScriptProcessor(4096, 1, 1);
	const silentGain = ctx.createGain();
	silentGain.gain.value = 0;

	const speechThreshold = options.speechThreshold ?? 0.018;
	const silenceMs = options.silenceMs ?? 1250;
	const minSpeechMs = 350;
	const preRollChunksMax = 2;

	let closed = false;
	let muted = false;
	let speaking = false;
	let lastSpeechAt = 0;
	let speechStartedAt = 0;
	const preRoll: Float32Array[] = [];
	let activeChunks: Float32Array[] = [];

	const mergeAndEmit = () => {
		if (activeChunks.length === 0) return;
		const total = activeChunks.reduce((sum, c) => sum + c.length, 0);
		const merged = new Float32Array(total);
		let offset = 0;
		for (const c of activeChunks) {
			merged.set(c, offset);
			offset += c.length;
		}
		activeChunks = [];
		const resampled = resampleTo16k(merged, ctx.sampleRate);
		if (resampled.length >= TARGET_SAMPLE_RATE * 0.25) {
			options.onUtterance(resampled);
		}
	};

	processor.onaudioprocess = (event: AudioProcessingEvent) => {
		if (closed) return;
		if (muted) {
			options.onLevel?.(0);
			if (speaking) {
				speaking = false;
				activeChunks = [];
				preRoll.length = 0;
				options.onSpeakingChange?.(false);
			}
			return;
		}

		const input = event.inputBuffer.getChannelData(0);
		let sumSq = 0;
		for (let i = 0; i < input.length; i++) {
			sumSq += input[i] * input[i];
		}
		const rms = Math.sqrt(sumSq / Math.max(1, input.length));
		options.onLevel?.(Math.min(1, rms * 12));

		const now = Date.now();
		const copy = new Float32Array(input);

		if (rms >= speechThreshold) {
			lastSpeechAt = now;
			if (!speaking) {
				speaking = true;
				speechStartedAt = now;
				activeChunks = [...preRoll, copy];
				preRoll.length = 0;
				options.onSpeakingChange?.(true);
			} else {
				activeChunks.push(copy);
			}
		} else if (speaking) {
			activeChunks.push(copy);
			if (now - lastSpeechAt >= silenceMs) {
				speaking = false;
				options.onSpeakingChange?.(false);
				if (now - speechStartedAt >= minSpeechMs) {
					mergeAndEmit();
				} else {
					activeChunks = [];
				}
			}
		} else {
			preRoll.push(copy);
			if (preRoll.length > preRollChunksMax) {
				preRoll.shift();
			}
		}
	};

	source.connect(processor);
	processor.connect(silentGain);
	silentGain.connect(ctx.destination);

	return {
		setMuted(nextMuted: boolean) {
			muted = nextMuted;
			if (nextMuted) {
				speaking = false;
				activeChunks = [];
				preRoll.length = 0;
				options.onSpeakingChange?.(false);
				options.onLevel?.(0);
			}
		},
		async stop() {
			if (closed) return;
			closed = true;
			processor.onaudioprocess = null;
			processor.disconnect();
			source.disconnect();
			silentGain.disconnect();
			for (const track of stream.getTracks()) {
				track.stop();
			}
			await ctx.close().catch(() => {});
		},
	};
}
