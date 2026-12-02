import { useCallback, useEffect, useRef, useState } from 'react';
import type { PipelineService } from '../../core/service/pipeline-service.js';
import type { ChatHistoryTurn } from '../../core/pipeline/chat-history.js';
import type { ThinkingLevel } from '../../core/llm/thinking.js';
import type { ChatContext, ChatMessage } from '../types.js';
import { messageOf, reasoningLabel } from '../utils.js';

interface ToolCallLike {
	name: string;
	ok: boolean;
	detail: string;
}

function toolMessage(call: ToolCallLike): ChatMessage {
	return {
		role: call.ok ? 'tool' : 'tool-error',
		text: `→ ${call.name} ${call.ok ? '✓' : '✗'} ${call.detail}`,
	};
}

/** The rows for one saved turn: its tool calls, then its reply. */
function turnMessages(turn: ChatHistoryTurn): ChatMessage[] {
	if (turn.role === 'user') return [{ role: 'user', text: turn.text }];
	return [...turn.tools.map(toolMessage), { role: 'agent', text: turn.text }];
}

export interface Chat {
	messages: ChatMessage[];
	pending: boolean;
	// Returns false when the text is blank, the saved history is still loading, or a reply is already pending. `onFailed` receives the text so it can be restored.
	send: (text: string, onFailed?: (text: string) => void) => boolean;
	// Deletes the saved history and empties the list. Returns false while loading or while a reply is pending.
	clear: () => boolean;
}

export function useChat(
	service: PipelineService,
	{ category, instanceId }: ChatContext,
	thinking: ThinkingLevel,
): Chat {
	const [messages, setMessages] = useState<ChatMessage[]>([]);
	const [pending, setPending] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const busy = useRef(false);
	const mounted = useRef(true);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	useEffect(() => {
		let cancelled = false;
		setLoaded(false);
		service.getChatHistory({ category, id: instanceId }).then(
			(turns) => {
				if (cancelled) return;
				setMessages(turns.flatMap(turnMessages));
				setLoaded(true);
			},
			(err: unknown) => {
				if (cancelled) return;
				setMessages([{ role: 'error', text: messageOf(err) }]);
				setLoaded(true);
			},
		);
		return () => {
			cancelled = true;
		};
	}, [service, category, instanceId]);

	const send = useCallback(
		(text: string, onFailed?: (text: string) => void): boolean => {
			const prompt = text.trim();
			if (!prompt || !loaded || busy.current) return false;

			busy.current = true;
			setPending(true);
			setMessages((prev) => [...prev, { role: 'user', text: prompt }]);

			console.log({ category, id: instanceId, message: prompt, thinking })
			service
				.chatWithInstance({ category, id: instanceId, message: prompt, thinking })
				.then(
					({ reply, toolEvents, reasoning }) => {
						if (!mounted.current) return;
						setMessages((prev) => [
							...prev,
							...(reasoning
								? [{ role: 'reasoning' as const, text: reasoningLabel(reasoning) }]
								: []),
							...toolEvents.map(toolMessage),
							{ role: 'agent', text: reply },
						]);
					},
					(err: unknown) => {
						if (!mounted.current) return;
						setMessages((prev) => [...prev, { role: 'error', text: messageOf(err) }]);
						onFailed?.(prompt);
					},
				)
				.finally(() => {
					busy.current = false;
					if (mounted.current) setPending(false);
				});

			return true;
		},
		[service, category, instanceId, loaded, thinking],
	);

	const clear = useCallback((): boolean => {
		if (!loaded || busy.current) return false;

		busy.current = true;
		service
			.clearChatHistory({ category, id: instanceId })
			.then(
				() => {
					if (mounted.current) setMessages([]);
				},
				(err: unknown) => {
					if (mounted.current) {
						setMessages((prev) => [...prev, { role: 'error', text: messageOf(err) }]);
					}
				},
			)
			.finally(() => {
				busy.current = false;
			});

		return true;
	}, [service, category, instanceId, loaded]);

	return { messages, pending, send, clear };
}
