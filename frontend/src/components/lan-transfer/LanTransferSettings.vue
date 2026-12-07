<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';
import { useLanTransferState } from '@/state/lanTransferState.js';

const { enabled, error, toggleEnabled } = useLanTransferState();

async function handleToggle(event: Event): Promise<void> {
	const target = event.target as HTMLInputElement;
	await toggleEnabled(target.checked);
}
</script>

<template>
	<section
		class="flex flex-col gap-3 rounded-lg border border-border p-4 text-left"
		aria-labelledby="lan-transfer-settings-heading"
	>
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex min-w-0 flex-1 items-start gap-2.5">
				<AppIcon name="wifi" class="mt-1 shrink-0 text-heading" />
				<div class="min-w-0">
					<h2 id="lan-transfer-settings-heading" class="m-0 text-lg font-semibold text-heading">
						LAN Workspace Transfer
					</h2>
					<p class="mt-0.5 text-sm text-text">
						Optional bolt-on module for one-shot workspace transfers over your local network.
						Disabled by default; opens no network ports when off.
					</p>
				</div>
			</div>

			<label class="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-heading">
				<input
					type="checkbox"
					class="h-4 w-4 accent-accent cursor-pointer"
					:checked="enabled"
					@change="handleToggle"
				/>
				<span>{{ enabled ? 'Enabled' : 'Disabled' }}</span>
			</label>
		</div>

		<p v-if="error" class="m-0 text-sm text-red-500">{{ error }}</p>
	</section>
</template>
