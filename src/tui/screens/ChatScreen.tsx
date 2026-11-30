import React, { useState } from 'react';
import { Text, useInput } from 'ink';
import { Divider, Frame, MessageList, PromptInput } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAsync } from '../hooks/useAsync.js';
import { useChat } from '../hooks/useChat.js';
import { useBodyRows } from '../hooks/useBodyRows.js';
import { useSpeech, type ListenPhase } from '../hooks/useSpeech.js';
import { useTerminalSize } from '../hooks/useTerminalSize.js';
import { DEFAULT_THINKING, THINKING_LEVELS, type ThinkingLevel } from '../../core/llm/thinking.js';
import { HEADING_ROWS, chatRows, cycleValue, thinkingLabel, visibleRows } from '../utils.js';

// Heading, speech status line, divider above the prompt, and the prompt line.
const CHAT_FIXED_ROWS = HEADING_ROWS + 3;
// The "thinking" line and its gap.
const PENDING_ROWS = 2;
// Horizontal space the message text loses to the frame padding, message padding, and indentation.
const TEXT_INSET = 6;

const LISTEN_LABELS: Record<ListenPhase, string> = {
	idle: '',
	starting: 'Starting microphone…',
	recording: '● Recording… ctrl+t to stop',
	transcribing: 'Transcribing…',
};

interface ChatScreenProps {
	category: string;
	id: string;
}

export const ChatScreen: React.FC<ChatScreenProps> = ({ category, id }) => {
	const { columns } = useTerminalSize();
	const { service } = useAppContext();
	const settings = useAsync(() => service.getSettings(), [service]);
	// Session-only override from ctrl+k. Falls back to the saved default.
	const [thinkingOverride, setThinkingOverride] = useState<ThinkingLevel>();
	const thinking = thinkingOverride ?? settings.data?.thinking ?? DEFAULT_THINKING;
	const chat = useChat(service, { category, instanceId: id }, thinking);
	const speechEnabled = settings.data?.speechEnabled ?? false;
	const speech = useSpeech(speechEnabled);
	const [draft, setDraft] = useState('');
	// Rows scrolled up from the newest message. 0 keeps the view on the latest row.
	const [offset, setOffset] = useState(0);
	const listRows = useBodyRows(CHAT_FIXED_ROWS + (chat.pending ? PENDING_ROWS : 0));
	const rows = chatRows(chat.messages, columns - TEXT_INSET);
	const maxOffset = Math.max(0, rows.length - listRows);
	const shownRows = visibleRows(rows, listRows, offset);

	useInput((input, key) => {
		if (key.return) {
			if (chat.send(draft, (text) => setDraft((prev) => prev || text))) {
				setDraft('');
				setOffset(0);
			}
			return;
		}
		if (key.upArrow) return setOffset((o) => Math.min(o + 1, maxOffset));
		if (key.downArrow) return setOffset((o) => Math.min(Math.max(o - 1, 0), maxOffset));
		if (key.pageUp) return setOffset((o) => Math.min(o + listRows, maxOffset));
		if (key.pageDown) return setOffset((o) => Math.max(o - listRows, 0));
		if (key.home) return setOffset(maxOffset);
		if (key.end) return setOffset(0);
		if (key.ctrl && input === 't') {
			speech.toggleListening((text) => setDraft(text));
			return;
		}
		if (key.ctrl && input === 'y') {
			if (speech.speaking) return speech.stopSpeaking();
			const last = [...chat.messages].reverse().find((m) => m.role === 'agent');
			if (last) speech.speak(last.text);
			return;
		}
		if (key.ctrl && input === 'k') {
			setThinkingOverride(cycleValue<ThinkingLevel>(THINKING_LEVELS, thinking) ?? DEFAULT_THINKING);
			return;
		}
		if (key.ctrl && input === 'l') {
			if (chat.clear()) setOffset(0);
			return;
		}
		if (key.backspace || key.delete) {
			setDraft((prev) => prev.slice(0, -1));
			return;
		}
		if (key.ctrl || key.meta) return;
		// Other escape sequences contain control characters, so they are skipped.
		if (input && !/[\u0000-\u001f\u007f]/.test(input)) {
			setDraft((prev) => prev + input);
		}
	});

	return (
		<Frame
			heading={`[Chat] ${category} / ${id}`}
			shortcuts={{
				'⏎': 'send',
				'↑↓⇞⇟': 'scroll',
				...(speechEnabled ? { 'ctrl+t': 'talk', 'ctrl+y': 'read aloud' } : {}),
				'ctrl+k': `thinking: ${thinkingLabel(thinking)}`,
				'ctrl+l': 'clear history',
				esc: 'back',
			}}
		>
			<MessageList rows={shownRows} pending={chat.pending} />
			{speech.error ? (
				<Text color="red">{speech.error}</Text>
			) : (
				<Text dimColor>
					{(speech.speaking ? 'Speaking… ctrl+y to stop' : LISTEN_LABELS[speech.listen]) || ' '}
				</Text>
			)}
			<Divider />
			<PromptInput value={draft} placeholder="Ask about this task…" />
		</Frame>
	);
};
