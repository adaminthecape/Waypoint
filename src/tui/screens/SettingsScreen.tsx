import React, { useState } from 'react';
import { Box, Text } from 'ink';
import { Frame, ListView, type ListItem } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAsync } from '../hooks/useAsync.js';
import { useListSelection } from '../hooks/useListSelection.js';
import { useSpeech } from '../hooks/useSpeech.js';
import { VOICE_NAMES, VOICE_SPEEDS } from '../../core/speech/voices.js';
import { THINKING_LEVELS, type ThinkingLevel } from '../../core/llm/thinking.js';
import { cycleValue, messageOf, thinkingLabel } from '../utils.js';

const VOICE_PREVIEW_TEXT = 'The quick brown fox jumps over the lazy dog.';

interface SettingsData {
	workspace?: string;
	workspaces: string[];
	provider: string;
	model: string;
	thinking: ThinkingLevel;
	speechEnabled: boolean;
	voiceSpeaker: string;
	voiceSpeed: number;
}

export const SettingsScreen: React.FC = () => {
	const { service, status, navigate, reloadStatus } = useAppContext();
	const [notice, setNotice] = useState<string>();
	const { data, error, reload } = useAsync(async (): Promise<SettingsData> => {
		const [settings, list] = await Promise.all([service.getSettings(), service.listWorkspaces()]);
		return {
			workspace: settings.workspace,
			workspaces: list.workspaces.map((workspace) => workspace.name),
			provider: settings.provider,
			model: settings.model,
			thinking: settings.thinking,
			speechEnabled: settings.speechEnabled,
			voiceSpeaker: settings.voice.speaker,
			voiceSpeed: settings.voice.speed,
		};
	}, [service]);
	const speechEnabled = data?.speechEnabled ?? false;
	const speech = useSpeech(speechEnabled);

	const voiceRows: ListItem[] =
		data && speechEnabled
			? [
					{ key: 'voice', label: 'Voice', detail: data.voiceSpeaker },
					{ key: 'voice-speed', label: 'Voice speed', detail: `${data.voiceSpeed}x` },
					{
						key: 'voice-preview',
						label: 'Preview voice',
						detail: speech.speaking ? 'playing… (⏎ to stop)' : '⏎ to play',
					},
				]
			: [];
	const rows: ListItem[] = data
		? [
				{ key: 'workspace', label: 'Workspace', detail: data.workspace ?? 'none selected' },
				{ key: 'new-workspace', label: 'Add workspace' },
				{ key: 'model', label: 'Model', detail: data.model },
				{ key: 'provider', label: 'Provider', detail: data.provider },
				{ key: 'thinking', label: 'Thinking', detail: thinkingLabel(data.thinking) },
				{
					key: 'speech',
					label: 'Speech',
					detail: speechEnabled ? 'on' : 'off (faster startup, no models loaded)',
				},
				...voiceRows,
			]
		: [];

	const activate = async (key: string) => {
		if (!data) return;
		setNotice(undefined);
		if (key === 'new-workspace') return navigate({ name: 'new-workspace' });
		if (key === 'model') return navigate({ name: 'model' });
		if (key === 'provider') return navigate({ name: 'provider' });
		if (key === 'voice-preview') {
			if (speech.speaking) speech.stopSpeaking();
			else speech.speak(VOICE_PREVIEW_TEXT);
			return;
		}
		if (key === 'speech') {
			try {
				if (speechEnabled) speech.stopSpeaking();
				await service.setSpeechEnabled(!speechEnabled);
				reload();
			} catch (err) {
				setNotice(messageOf(err));
			}
			return;
		}
		if (key === 'thinking') {
			try {
				const next = cycleValue<ThinkingLevel>(THINKING_LEVELS, data.thinking);
				await service.setThinkingLevel(next ?? data.thinking);
				reload();
			} catch (err) {
				setNotice(messageOf(err));
			}
			return;
		}
		if (key === 'voice' || key === 'voice-speed') {
			try {
				if (key === 'voice') {
					const next = cycleValue<string>(VOICE_NAMES, data.voiceSpeaker);
					await service.setVoiceSpeaker(next ?? data.voiceSpeaker);
				} else {
					const next = cycleValue<number>(VOICE_SPEEDS, data.voiceSpeed);
					await service.setVoiceSpeed(next ?? data.voiceSpeed);
				}
				reload();
			} catch (err) {
				setNotice(messageOf(err));
			}
			return;
		}
		try {
			const next = cycleValue(data.workspaces, data.workspace);
			if (!next) {
				setNotice('No workspaces configured. Choose "Add workspace" to create one.');
				return;
			}
			await service.selectWorkspace(next);
			reload();
			reloadStatus();
		} catch (err) {
			setNotice(messageOf(err));
		}
	};

	const selected = useListSelection(rows.length, (index) => {
		const row = rows[index];
		if (row) void activate(row.key);
	});

	return (
		<Frame heading="Settings" shortcuts={{ '↑↓': 'move', '⏎': 'open', esc: 'back' }}>
			{data ? (
				<ListView items={rows} selected={selected} />
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>Loading settings…</Text>
			)}
			<Box marginTop={1} flexDirection="column">
				<Text dimColor>Changes are saved to the app settings file right away.</Text>
				{notice && <Text color="red">{notice}</Text>}
				{speech.error && <Text color="red">{speech.error}</Text>}
				{status.error && <Text color="red">{status.error}</Text>}
			</Box>
		</Frame>
	);
};
