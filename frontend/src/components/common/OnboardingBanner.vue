<script setup lang="ts">
import { computed, onMounted } from 'vue';
import type { AppIconName } from '@/services/icons.js';
import UiBanner from '@/components/ui/UiBanner.vue';
import { useOnboardingState } from '@/state/onboardingState.js';
import { ensureSettingsLoaded } from '@/state/settingsState.js';

const props = withDefaults(
	defineProps<{
		storageKey: string;
		message: string;
		title?: string;
		icon?: AppIconName;
		variant?: 'info' | 'success' | 'warning' | 'error' | 'accent';
	}>(),
	{
		title: undefined,
		icon: 'assistant',
		variant: 'accent',
	},
);

const emit = defineEmits<{
	dismiss: [];
}>();

const { isOnboardingVisible, dismissOnboarding } = useOnboardingState();

const visible = computed(() => isOnboardingVisible(props.storageKey));

onMounted(() => {
	void ensureSettingsLoaded();
});

async function handleDismiss(): Promise<void> {
	await dismissOnboarding(props.storageKey);
	emit('dismiss');
}
</script>

<template>
	<UiBanner
		v-if="visible"
		:title="title"
		:message="message"
		:icon="icon"
		:variant="variant"
		dismissible
		@dismiss="handleDismiss"
	>
		<slot />
	</UiBanner>
</template>
