import { reactive, readonly } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';
import { formatElapsedDuration, type FocusSummaryResult } from '@core/llm/focus.js';
import type { ToolEvent } from '@core/llm/runner.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { playChime, startVadListener, type VadListener } from '@/services/focusAudio.js';
import { isTtsSupported, speakText, stopSpeaking } from '@/services/tts.js';
import { acquireWakeLock, releaseWakeLock } from '@/services/wakeLock.js';
import { startAudioRecording, type AudioRecording } from '@/services/audioRecorder.js';
import {
	isAndroidPlatform,
	startNativeAndroidStt,
	type NativeSttSession,
} from '@/services/nativeStt.js';

export type FocusStatus = 'idle' | 'active' | 'summarizing' | 'summary';
export type FocusListeningMode = 'vad' | 'manual' | 'paused';

export interface FocusTaskTarget {
	workspaceId: string;
	categoryId: string;
	taskId: string;
	stage: Stage;
	title?: string;
}

export interface FocusUtteranceItem {
	id: string;
	timestamp: string;
	text: string;
	addressed: boolean;
	reply?: string;
	toolEvents: ToolEvent[];
}

export interface ClassifiedUtterance {
	kind: 'summarize' | 'addressed' | 'log';
	cleanedText: string;
}

const SUMMARIZE_PATTERN =
	/^(?:(?:hey|ok(?:ay)?)\s+(?:waypoint|assistant)[,:\s]+)?(?:summarize|summarise|end\s+(?:focus\s+)?session|wrap\s+up|stop\s+(?:focus\s+)?session)[.!?]*$/i;

const WAKE_PHRASE_PATTERN =
	/^(?:hey\s+waypoint|ok(?:ay)?\s+waypoint|waypoint|hey\s+assistant)[,:\s]+([\s\S]+)$/i;

const WHISPER_NOISE_PATTERN = /^(?:\[[^\]]+\]|\([^)]+\))(?:\s*(?:\[[^\]]+\]|\([^)]+\)))*$/;

/** Classifies a transcribed utterance into summarize command, addressed trigger, or silent log. */
export function classifyFocusUtterance(raw: string): ClassifiedUtterance {
	const trimmed = raw.trim();
	if (!trimmed || WHISPER_NOISE_PATTERN.test(trimmed)) {
		return { kind: 'log', cleanedText: '' };
	}
	if (SUMMARIZE_PATTERN.test(trimmed)) {
		return { kind: 'summarize', cleanedText: trimmed };
	}
	const wakeMatch = WAKE_PHRASE_PATTERN.exec(trimmed);
	if (wakeMatch && wakeMatch[1]?.trim()) {
		return { kind: 'addressed', cleanedText: wakeMatch[1].trim() };
	}
	return { kind: 'log', cleanedText: trimmed };
}

/** Formats seconds into MM:SS or HH:MM:SS for the deterministic Focus timer. */
export function formatTimerDisplay(totalSeconds: number): string {
	const clamped = Math.max(0, Math.floor(totalSeconds));
	const hours = Math.floor(clamped / 3600);
	const minutes = Math.floor((clamped % 3600) / 60);
	const seconds = clamped % 60;
	const mm = String(minutes).padStart(2, '0');
	const ss = String(seconds).padStart(2, '0');
	if (hours > 0) {
		return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
	}
	return `${mm}:${ss}`;
}

interface FocusStateData {
	status: FocusStatus;
	attachedTask: FocusTaskTarget | null;
	targetCategory: string;
	startedAtIso: string;
	endedAtIso: string;
	startedAtMs: number;
	elapsedSeconds: number;
	listeningMode: FocusListeningMode;
	vadSupported: boolean;
	isSpeakingUser: boolean;
	isManualRecording: boolean;
	isTranscribing: boolean;
	isThinking: boolean;
	isTtsSpeaking: boolean;
	audioLevel: number;
	ttsEnabled: boolean;
	chimeEnabled: boolean;
	toolsEnabled: boolean;
	utterances: FocusUtteranceItem[];
	summaryResult: FocusSummaryResult | null;
	savedTarget: { category: string; id: string; stage: Stage } | null;
	saving: boolean;
	error: string | null;
}

const state = reactive<FocusStateData>({
	status: 'idle',
	attachedTask: null,
	targetCategory: '',
	startedAtIso: '',
	endedAtIso: '',
	startedAtMs: 0,
	elapsedSeconds: 0,
	listeningMode: 'vad',
	vadSupported: false,
	isSpeakingUser: false,
	isManualRecording: false,
	isTranscribing: false,
	isThinking: false,
	isTtsSpeaking: false,
	audioLevel: 0,
	ttsEnabled: isTtsSupported(),
	chimeEnabled: true,
	toolsEnabled: false,
	utterances: [],
	summaryResult: null,
	savedTarget: null,
	saving: false,
	error: null,
});

let timerInterval: ReturnType<typeof setInterval> | null = null;
let vadListener: VadListener | null = null;
let manualRecording: AudioRecording | null = null;
let manualNativeStt: NativeSttSession | null = null;
let voiceSpeed = 1;
let sessionSeq = 0;
let exitLogged = false;

const TTS_TAIL_BUFFER_MS = 400;

function formatError(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

function stopTimer(): void {
	if (timerInterval !== null) {
		clearInterval(timerInterval);
		timerInterval = null;
	}
}

async function stopVad(): Promise<void> {
	if (vadListener) {
		const current = vadListener;
		vadListener = null;
		await current.stop().catch(() => {});
	}
	state.vadSupported = false;
	state.isSpeakingUser = false;
	state.audioLevel = 0;
}

function cancelManualCapture(): void {
	if (manualNativeStt) {
		manualNativeStt.cancel();
		manualNativeStt = null;
	}
	if (manualRecording) {
		manualRecording.cancel();
		manualRecording = null;
	}
	state.isManualRecording = false;
}

async function speakWithEchoGuard(text: string): Promise<void> {
	if (!state.ttsEnabled || !text.trim() || !isTtsSupported()) {
		return;
	}
	state.isTtsSpeaking = true;
	vadListener?.setMuted(true);
	try {
		await speakText(text, { rate: voiceSpeed });
		await new Promise((resolve) => setTimeout(resolve, TTS_TAIL_BUFFER_MS));
	} finally {
		state.isTtsSpeaking = false;
		if (state.status === 'active' && state.listeningMode === 'vad') {
			vadListener?.setMuted(false);
		}
	}
}

async function transcribePcm(samples: Float32Array): Promise<string> {
	const service = await getPipelineService();
	return (await service.transcribeAudio(samples)).trim();
}

async function initVadIfPossible(currentSession: number): Promise<void> {
	if (isAndroidPlatform()) {
		// Android uses native SpeechRecognizer tap-to-speak cleanly via manual trigger
		state.listeningMode = 'manual';
		state.vadSupported = false;
		return;
	}

	try {
		const listener = await startVadListener({
			onLevel: (level) => {
				if (currentSession === sessionSeq) {
					state.audioLevel = level;
				}
			},
			onSpeakingChange: (speaking) => {
				if (currentSession === sessionSeq) {
					state.isSpeakingUser = speaking;
				}
			},
			onUtterance: (samples) => {
				if (currentSession !== sessionSeq || state.status !== 'active') return;
				void processAudioUtterance(samples, currentSession);
			},
		});
		if (currentSession !== sessionSeq || state.status !== 'active') {
			await listener.stop();
			return;
		}
		vadListener = listener;
		state.vadSupported = true;
		state.listeningMode = 'vad';
		if (state.isTtsSpeaking) {
			listener.setMuted(true);
		}
	} catch {
		// Fallback gracefully to manual tap-to-speak if mic/VAD isn't available
		state.vadSupported = false;
		state.listeningMode = 'manual';
	}
}

async function processAudioUtterance(samples: Float32Array, currentSession: number): Promise<void> {
	state.isTranscribing = true;
	try {
		const transcript = await transcribePcm(samples);
		if (currentSession !== sessionSeq || state.status !== 'active' || !transcript) {
			return;
		}
		await handleSpokenText(transcript);
	} catch (err) {
		if (currentSession === sessionSeq) {
			state.error = formatError(err);
		}
	} finally {
		if (currentSession === sessionSeq) {
			state.isTranscribing = false;
		}
	}
}

async function handleSpokenText(rawText: string, forceAddressed = false): Promise<void> {
	const classified = classifyFocusUtterance(rawText);
	if (!classified.cleanedText) return;

	if (classified.kind === 'summarize') {
		await requestSummarize();
		return;
	}

	const addressed = forceAddressed || classified.kind === 'addressed';
	const item: FocusUtteranceItem = {
		id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
		timestamp: new Date().toISOString(),
		text: classified.cleanedText,
		addressed,
		toolEvents: [],
	};
	state.utterances.push(item);

	if (state.chimeEnabled) {
		playChime(addressed ? 'wake' : 'logged');
	}

	state.isThinking = true;
	state.error = null;
	try {
		const service = await getPipelineService();
		const history = state.utterances.slice(0, -1).flatMap((u) => {
			const turns: { role: 'user' | 'assistant'; text: string }[] = [{ role: 'user', text: u.text }];
			if (u.reply) {
				turns.push({ role: 'assistant', text: u.reply });
			}
			return turns;
		});

		const result = await service.runFocusTurn({
			...(state.attachedTask?.workspaceId ? { workspaceId: state.attachedTask.workspaceId } : {}),
			utterance: classified.cleanedText,
			addressed,
			elapsedSeconds: state.elapsedSeconds,
			...(state.attachedTask
				? {
						attachedTask: {
							category: state.attachedTask.categoryId,
							id: state.attachedTask.taskId,
							stage: state.attachedTask.stage,
						},
					}
				: {}),
			history,
			disableTools: !state.toolsEnabled,
		});

		item.toolEvents = result.toolEvents;
		if (result.spoken && result.reply) {
			item.reply = result.reply;
			await speakWithEchoGuard(result.reply);
		}
	} catch (err) {
		// Keep the utterance logged locally even if the LLM call fails
		state.error = formatError(err);
	} finally {
		state.isThinking = false;
	}
}

async function startFocusSession(options: {
	task?: FocusTaskTarget;
	targetCategory?: string;
} = {}): Promise<void> {
	await exitFocusSession();
	const currentSession = ++sessionSeq;

	state.status = 'active';
	state.attachedTask = options.task ? { ...options.task } : null;
	state.targetCategory = options.targetCategory ?? options.task?.categoryId ?? '';
	state.startedAtMs = Date.now();
	state.startedAtIso = new Date(state.startedAtMs).toISOString();
	state.endedAtIso = '';
	state.elapsedSeconds = 0;
	state.utterances = [];
	state.summaryResult = null;
	state.savedTarget = null;
	state.error = null;
	exitLogged = false;

	if (options.task) {
		void getPipelineService()
			.then((service) =>
				service.recordFocusEvent({
					workspaceId: options.task!.workspaceId,
					category: options.task!.categoryId,
					id: options.task!.taskId,
					note: 'entered focus mode',
				}),
			)
			.catch(() => {});
	}

	try {
		const service = await getPipelineService();
		const settings = await service.getSettings();
		voiceSpeed = settings.voice?.speed ?? 1;
	} catch {
		voiceSpeed = 1;
	}

	timerInterval = setInterval(() => {
		if (state.status === 'active') {
			state.elapsedSeconds = Math.max(0, Math.floor((Date.now() - state.startedAtMs) / 1000));
		}
	}, 1000);

	void acquireWakeLock();

	if (state.chimeEnabled) {
		playChime('start');
	}

	// Start VAD after greeting so the greeting doesn't trigger the mic
	await speakWithEchoGuard("I'm with you. Tell me what you're working on.");
	if (currentSession === sessionSeq && state.status === 'active') {
		await initVadIfPossible(currentSession);
	}
}

async function startManualRecording(): Promise<void> {
	if (state.status !== 'active' || state.isManualRecording || state.isTranscribing) return;
	state.error = null;
	vadListener?.setMuted(true);
	try {
		if (isAndroidPlatform()) {
			manualNativeStt = await startNativeAndroidStt();
		} else {
			manualRecording = await startAudioRecording();
		}
		state.isManualRecording = true;
	} catch (err) {
		cancelManualCapture();
		state.error = formatError(err);
		if (state.listeningMode === 'vad') {
			vadListener?.setMuted(false);
		}
	}
}

async function stopManualRecording(forceAddressed = false): Promise<void> {
	if (!state.isManualRecording) return;
	state.isManualRecording = false;
	state.isTranscribing = true;
	state.error = null;
	try {
		let transcript = '';
		if (manualNativeStt) {
			const nativeSession = manualNativeStt;
			manualNativeStt = null;
			transcript = (await nativeSession.stop()).trim();
		} else if (manualRecording) {
			const rec = manualRecording;
			manualRecording = null;
			const samples = await rec.stop();
			transcript = await transcribePcm(samples);
		}
		if (transcript) {
			await handleSpokenText(transcript, forceAddressed);
		}
	} catch (err) {
		state.error = formatError(err);
	} finally {
		state.isTranscribing = false;
		if (state.status === 'active' && state.listeningMode === 'vad' && !state.isTtsSpeaking) {
			vadListener?.setMuted(false);
		}
	}
}

function toggleListeningPaused(): void {
	if (state.status !== 'active') return;
	if (state.listeningMode === 'paused') {
		state.listeningMode = state.vadSupported ? 'vad' : 'manual';
		if (state.vadSupported && !state.isTtsSpeaking) {
			vadListener?.setMuted(false);
		}
	} else {
		state.listeningMode = 'paused';
		vadListener?.setMuted(true);
	}
}

async function requestSummarize(): Promise<void> {
	if (state.status !== 'active') return;
	stopTimer();
	cancelManualCapture();
	await stopVad();
	stopSpeaking();

	state.elapsedSeconds = Math.max(0, Math.floor((Date.now() - state.startedAtMs) / 1000));
	state.endedAtIso = new Date().toISOString();
	state.status = 'summarizing';
	state.error = null;

	if (state.chimeEnabled) {
		playChime('end');
	}

	try {
		const service = await getPipelineService();
		const result = await service.summarizeFocusSession({
			...(state.attachedTask?.workspaceId ? { workspaceId: state.attachedTask.workspaceId } : {}),
			startedAt: state.startedAtIso,
			endedAt: state.endedAtIso,
			elapsedSeconds: state.elapsedSeconds,
			utterances: state.utterances.map((u) => ({
				timestamp: u.timestamp,
				text: u.text,
				...(u.reply ? { reply: u.reply } : {}),
				...(u.toolEvents.length > 0 ? { toolEvents: u.toolEvents } : {}),
			})),
			...(state.attachedTask
				? {
						attachedTask: {
							category: state.attachedTask.categoryId,
							id: state.attachedTask.taskId,
							stage: state.attachedTask.stage,
						},
					}
				: {}),
		});
		state.summaryResult = result;
		state.status = 'summary';
		if (state.attachedTask && !state.savedTarget && result.summary.trim()) {
			await saveSummary();
		}
		await speakWithEchoGuard(result.summary);
	} catch (err) {
		state.error = formatError(err);
		state.status = 'summary';
	}
}

async function saveSummary(
	targetCategoryOverride?: string,
	title?: string,
): Promise<{ category: string; id: string; stage: Stage } | null> {
	if (!state.summaryResult) return null;
	state.saving = true;
	state.error = null;
	try {
		const service = await getPipelineService();
		const categoryToUse = targetCategoryOverride || state.targetCategory || undefined;
		const saved = await service.saveFocusSummary({
			...(state.attachedTask?.workspaceId ? { workspaceId: state.attachedTask.workspaceId } : {}),
			summary: state.summaryResult.summary,
			startedAt: state.startedAtIso,
			endedAt: state.endedAtIso,
			elapsedSeconds: state.elapsedSeconds,
			...(state.attachedTask
				? {
						attachedTask: {
							category: state.attachedTask.categoryId,
							id: state.attachedTask.taskId,
							stage: state.attachedTask.stage,
						},
					}
				: {}),
			...(categoryToUse ? { targetCategory: categoryToUse } : {}),
			...(title ? { title } : {}),
		});
		state.savedTarget = saved;
		return saved;
	} catch (err) {
		state.error = formatError(err);
		return null;
	} finally {
		state.saving = false;
	}
}

async function speakSummaryAgain(): Promise<void> {
	if (state.summaryResult?.summary) {
		await speakWithEchoGuard(state.summaryResult.summary);
	}
}

async function exitFocusSession(): Promise<void> {
	if (state.status !== 'idle' && state.attachedTask && !exitLogged) {
		exitLogged = true;
		const task = state.attachedTask;
		const finalElapsed =
			state.status === 'active'
				? Math.max(0, Math.floor((Date.now() - state.startedAtMs) / 1000))
				: state.elapsedSeconds;
		try {
			const service = await getPipelineService();
			await service.recordFocusEvent({
				workspaceId: task.workspaceId,
				category: task.categoryId,
				id: task.taskId,
				note: `exited focus mode (${formatElapsedDuration(finalElapsed)})`,
			});
		} catch {
			// Do not block exiting Focus Mode if timeline recording fails
		}
	}
	sessionSeq += 1;
	stopTimer();
	cancelManualCapture();
	await stopVad();
	stopSpeaking();
	await releaseWakeLock();
	state.status = 'idle';
	state.isTranscribing = false;
	state.isThinking = false;
	state.isTtsSpeaking = false;
}

export function useFocusState() {
	return {
		state: readonly(state),
		setTtsEnabled: (enabled: boolean) => {
			state.ttsEnabled = enabled;
			if (!enabled) stopSpeaking();
		},
		setChimeEnabled: (enabled: boolean) => {
			state.chimeEnabled = enabled;
		},
		setToolsEnabled: (enabled: boolean) => {
			state.toolsEnabled = enabled;
		},
		setTargetCategory: (category: string) => {
			state.targetCategory = category;
		},
		startFocusSession,
		handleSpokenText,
		startManualRecording,
		stopManualRecording,
		toggleListeningPaused,
		requestSummarize,
		saveSummary,
		speakSummaryAgain,
		exitFocusSession,
	};
}
