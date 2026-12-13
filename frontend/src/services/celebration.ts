import { ref } from 'vue';
import type { CelebrationSettings } from '@core/config/app-config.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { playChime } from '@/services/focusAudio.js';
import { speakText } from '@/services/tts.js';

const ENCOURAGING_MESSAGES = [
	'Nice work! One more win logged.',
	'Done and dusted. Great momentum!',
	'Awesome job! Every small win counts.',
	'You showed up and got it done!',
	'Boom! Another step forward.',
];

const celebrationVisible = ref(false);
const celebrationBurstId = ref(0);
const celebrationMessage = ref<string | null>(null);
const celebrationSettings = ref<CelebrationSettings>({
	confetti: true,
	chime: false,
	voice: false,
});
let hideTimer: ReturnType<typeof setTimeout> | null = null;

export function useCelebrationState() {
	return {
		celebrationVisible,
		celebrationBurstId,
		celebrationMessage,
		celebrationSettings,
	};
}

export async function loadCelebrationSettings(): Promise<CelebrationSettings> {
	try {
		const service = await getPipelineService();
		const settings = await service.getCelebrationSettings();
		celebrationSettings.value = settings;
		return settings;
	} catch {
		return celebrationSettings.value;
	}
}

export async function updateCelebrationSettings(
	patch: Partial<CelebrationSettings>,
): Promise<CelebrationSettings> {
	const service = await getPipelineService();
	const updated = await service.updateCelebrationSettings(patch);
	celebrationSettings.value = updated;
	return updated;
}

function pickEncouragingMessage(label?: string): string {
	const base = ENCOURAGING_MESSAGES[Math.floor(Math.random() * ENCOURAGING_MESSAGES.length)];
	return label ? `${base} (${label})` : base;
}

/**
 * Triggers configured celebration feedback (confetti animation, chime, and/or voice encouragement).
 */
export async function triggerCelebration(label?: string): Promise<void> {
	const settings = await loadCelebrationSettings();
	const message = pickEncouragingMessage(label);

	if (settings.confetti) {
		celebrationBurstId.value += 1;
		celebrationMessage.value = message;
		celebrationVisible.value = true;
		if (hideTimer) clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			celebrationVisible.value = false;
		}, 2600);
	}

	if (settings.chime) {
		playChime('wake');
	}

	if (settings.voice) {
		void speakText(message).catch(() => {});
	}
}
