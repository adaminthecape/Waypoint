import { ref } from 'vue';
import { getPipelineService } from '@/services/tauriApp.js';
import { createChatController } from '@/state/chatState.js';
import { loadTask } from '@/state/taskState.js';

const activeTarget = ref<{ workspaceId: string; categoryId: string; taskId: string } | null>(null);
const toolsEnabled = ref(false);

export function setTaskChatToolsEnabled(enabled: boolean): void {
	toolsEnabled.value = enabled;
}

const controller = createChatController({
	async loadHistory() {
		const target = activeTarget.value;
		if (!target) {
			return [];
		}
		const service = await getPipelineService();
		return service.getChatHistory({
			workspaceId: target.workspaceId,
			category: target.categoryId,
			id: target.taskId,
		});
	},
	async sendMessage(message, callbacks) {
		const target = activeTarget.value;
		if (!target) {
			throw new Error('No task selected for chat.');
		}
		const service = await getPipelineService();
		const result = await service.chatWithInstance({
			workspaceId: target.workspaceId,
			category: target.categoryId,
			id: target.taskId,
			message,
			disableTools: !toolsEnabled.value,
			onContentDelta: callbacks.onDelta,
		});
		return {
			reply: result.reply,
			reasoning: result.reasoning
				? `${result.reasoning.estimated ? '~' : ''}${result.reasoning.tokens} reasoning tokens`
				: undefined,
			toolEvents: result.toolEvents,
		};
	},
	async clearHistory() {
		const target = activeTarget.value;
		if (!target) {
			return;
		}
		const service = await getPipelineService();
		await service.clearChatHistory({
			workspaceId: target.workspaceId,
			category: target.categoryId,
			id: target.taskId,
		});
	},
	async onTurnComplete(result) {
		const target = activeTarget.value;
		if (!target || !result.toolEvents?.length) {
			return;
		}
		await loadTask(target.workspaceId, target.categoryId, target.taskId);
	},
});

/** Loads chat history for the given task instance. */
export async function loadTaskChat(
	workspaceId: string,
	categoryId: string,
	taskId: string,
): Promise<void> {
	if (!workspaceId || !categoryId || !taskId) {
		activeTarget.value = null;
		controller.reset();
		return;
	}
	activeTarget.value = { workspaceId, categoryId, taskId };
	await controller.load();
}

/** Clears local task chat state without deleting saved history. */
export function clearLocalTaskChat(): void {
	activeTarget.value = null;
	controller.reset();
}

/** Exposes reactive chat state and actions for the active task instance. */
export function useTaskChatState() {
	return {
		messages: controller.messages,
		loading: controller.loading,
		sending: controller.sending,
		clearing: controller.clearing,
		toolsEnabled,
		setToolsEnabled: setTaskChatToolsEnabled,
		error: controller.error,
		loadTaskChat,
		clearLocalTaskChat,
		sendMessage: controller.send,
		clearChatHistory: controller.clear,
	};
}
