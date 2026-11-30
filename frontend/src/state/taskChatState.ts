import { ref } from 'vue';
import { getCoreApp, getTauriApp } from '@/services/tauriApp.js';
import { createChatController } from '@/state/chatState.js';
import { loadTask } from '@/state/taskState.js';

const activeTarget = ref<{ workspaceId: string; categoryId: string; taskId: string } | null>(null);

const controller = createChatController({
	async loadHistory() {
		const target = activeTarget.value;
		if (!target) {
			return [];
		}
		const app = await getCoreApp();
		return app.instances().loadChatHistory(target.workspaceId, target.categoryId, target.taskId);
	},
	async sendMessage(message) {
		const target = activeTarget.value;
		if (!target) {
			throw new Error('No task selected for chat.');
		}
		const { service } = await getTauriApp();
		const result = await service.chatWithInstance({
			category: target.categoryId,
			id: target.taskId,
			message,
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
		const app = await getCoreApp();
		await app.instances().clearChatHistory(target.workspaceId, target.categoryId, target.taskId);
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
		error: controller.error,
		loadTaskChat,
		clearLocalTaskChat,
		sendMessage: controller.send,
		clearChatHistory: controller.clear,
	};
}
