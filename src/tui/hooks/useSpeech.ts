import { useCallback, useEffect, useRef, useState } from 'react';
import { startRecording, type Recording } from '../../node/speech/utils/recorder.js';
import { useAppContext } from '../context.js';
import { messageOf } from '../utils.js';

export type ListenPhase = 'idle' | 'starting' | 'recording' | 'transcribing';

export interface Speech {
	listen: ListenPhase;
	speaking: boolean;
	error?: string;
	// The first call starts recording. The next call stops it, transcribes, and passes the text to `onText`.
	toggleListening: (onText: (text: string) => void) => void;
	speak: (text: string) => void;
	stopSpeaking: () => void;
}

export function useSpeech(enabled: boolean): Speech {
	const { speech } = useAppContext();
	const [listen, setListen] = useState<ListenPhase>('idle');
	const [speaking, setSpeaking] = useState(false);
	const [error, setError] = useState<string>();
	const phase = useRef<ListenPhase>('idle');
	const recording = useRef<Recording | undefined>(undefined);
	const speakId = useRef(0);
	const mounted = useRef(true);

	const setPhase = useCallback((next: ListenPhase) => {
		phase.current = next;
		if (mounted.current) setListen(next);
	}, []);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			recording.current?.stop().catch(() => {});
			recording.current = undefined;
			speakId.current++;
			speech.stop();
		};
	}, [speech]);

	const toggleListening = useCallback(
		(onText: (text: string) => void) => {
			if (!enabled) return;
			const current = phase.current;
			if (current === 'starting' || current === 'transcribing') return;

			if (current === 'idle') {
				setError(undefined);
				setPhase('starting');
				startRecording().then(
					(rec) => {
						if (!mounted.current) {
							rec.stop().catch(() => {});
							return;
						}
						recording.current = rec;
						setPhase('recording');
					},
					(err: unknown) => {
						setPhase('idle');
						if (mounted.current) setError(messageOf(err));
					},
				);
				return;
			}

			const rec = recording.current;
			recording.current = undefined;
			setPhase('transcribing');
			rec
				?.stop()
				.then(speech.transcribe)
				.then(
					(text) => {
						if (text && mounted.current) onText(text);
					},
					(err: unknown) => {
						if (mounted.current) setError(messageOf(err));
					},
				)
				.finally(() => setPhase('idle'));
		},
		[setPhase, enabled, speech],
	);

	const speak = useCallback(
		(text: string) => {
			if (!enabled) return;
			const id = ++speakId.current;
			setError(undefined);
			setSpeaking(true);
			speech.speak(text).then(
				() => {
					if (id === speakId.current && mounted.current) setSpeaking(false);
				},
				(err: unknown) => {
					if (id !== speakId.current || !mounted.current) return;
					setSpeaking(false);
					setError(messageOf(err));
				},
			);
		},
		[enabled, speech],
	);

	const stopSpeaking = useCallback(() => {
		speakId.current++;
		speech.stop();
		setSpeaking(false);
	}, [speech]);

	return { listen, speaking, error, toggleListening, speak, stopSpeaking };
}
