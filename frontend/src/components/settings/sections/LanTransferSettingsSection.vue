<script setup lang="ts">
import LanTransferSettings from '@/components/lan-transfer/LanTransferSettings.vue';

defineProps<{
	enabled: boolean;
	error: string | null;
}>();

const emit = defineEmits<{
	toggle: [enabled: boolean];
}>();
</script>

<template>
	<LanTransferSettings :enabled="enabled" :error="error" @toggle="emit('toggle', $event)" />
</template>
