<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { CloudConnectionState } from '@core/cloud/CloudConnectionManager.js';
import { isCloudWorkspace, type WorkspaceConfig } from '@core/config/app-config.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = defineProps<{
	workspaces: Record<string, WorkspaceConfig>;
	selectedWorkspaceId: string | null;
	cloudStates?: Record<string, CloudConnectionState>;
	highlighted?: boolean;
}>();

const emit = defineEmits<{
	selectWorkspace: [workspaceId: string];
}>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const workspaceEntries = computed(() => Object.entries(props.workspaces));

const selectedWorkspace = computed(() =>
	props.selectedWorkspaceId ? props.workspaces[props.selectedWorkspaceId] ?? null : null,
);

function isOffline(wid: string, ws: WorkspaceConfig): boolean {
	return isCloudWorkspace(ws) && props.cloudStates?.[wid]?.status !== 'connected';
}

function toggleMenu(): void {
	if (workspaceEntries.value.length === 0) {
		return;
	}
	open.value = !open.value;
}

function closeMenu(): void {
	open.value = false;
}

function handleSelect(wid: string): void {
	closeMenu();
	emit('selectWorkspace', wid);
}

function handlePointerDown(event: PointerEvent): void {
	if (!open.value) {
		return;
	}
	const target = event.target;
	if (target instanceof Node && rootRef.value && !rootRef.value.contains(target)) {
		closeMenu();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if (open.value && event.key === 'Escape') {
		closeMenu();
	}
}

onMounted(() => {
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<div ref="rootRef" class="workspace-switcher">
		<UiButton
			variant="ghost"
			size="xs"
			align="start"
			block
			class="switcher-trigger"
			:class="{
				highlighted,
				offline: selectedWorkspaceId && selectedWorkspace && isOffline(selectedWorkspaceId, selectedWorkspace),
			}"
			:aria-expanded="open"
			aria-haspopup="listbox"
			aria-label="Switch workspace"
			@click="toggleMenu"
		>
			<AppIcon
				:name="selectedWorkspace && isCloudWorkspace(selectedWorkspace) ? 'cloud' : 'workspace'"
				class="workspace-icon"
			/>
			<span class="workspace-name">
				{{ selectedWorkspace?.name ?? 'Select workspace' }}
			</span>
			<span
				v-if="selectedWorkspaceId && selectedWorkspace && isCloudWorkspace(selectedWorkspace)"
				class="cloud-dot"
				:class="cloudStates?.[selectedWorkspaceId]?.status ?? 'disconnected'"
				:title="`Cloud: ${cloudStates?.[selectedWorkspaceId]?.status ?? 'disconnected'}`"
			/>
			<AppIcon :name="open ? 'chevron-up' : 'chevron-down'" class="switcher-chevron" />
		</UiButton>

		<div v-if="open" class="switcher-menu" role="listbox" aria-label="Workspaces">
			<button
				v-for="[wid, ws] in workspaceEntries"
				:key="wid"
				type="button"
				role="option"
				:aria-selected="wid === selectedWorkspaceId"
				class="switcher-option"
				:class="{ selected: wid === selectedWorkspaceId, offline: isOffline(wid, ws) }"
				@click="handleSelect(wid)"
			>
				<AppIcon
					:name="isCloudWorkspace(ws) ? 'cloud' : 'workspace'"
					class="workspace-icon"
				/>
				<span class="workspace-name">{{ ws.name }}</span>
				<span
					v-if="isCloudWorkspace(ws)"
					class="cloud-dot"
					:class="cloudStates?.[wid]?.status ?? 'disconnected'"
					:title="`Cloud: ${cloudStates?.[wid]?.status ?? 'disconnected'}`"
				/>
				<AppIcon v-if="wid === selectedWorkspaceId" name="check" class="option-check" />
			</button>
		</div>
	</div>
</template>

<style scoped>
.workspace-switcher {
	position: relative;
	width: 100%;
	min-width: 0;
}

.switcher-trigger {
	padding: 0.3rem 0.4rem;
	border-radius: var(--radius-md);
	color: var(--text-h);
	font-weight: 600;
}

.switcher-trigger:hover,
.switcher-trigger.highlighted {
	background: var(--accent-bg);
}

.switcher-trigger.offline {
	opacity: 0.78;
}

.switcher-trigger :deep(.ui-btn-label) {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	width: 100%;
	min-width: 0;
}

.workspace-icon {
	font-size: 0.82rem;
	color: var(--accent);
	flex-shrink: 0;
}

.workspace-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 0.85rem;
}

.switcher-chevron {
	font-size: 0.65rem;
	color: var(--text);
	opacity: 0.75;
	flex-shrink: 0;
}

.cloud-dot {
	width: 0.45rem;
	height: 0.45rem;
	border-radius: 999px;
	flex-shrink: 0;
	background: #9ca3af;
}

.cloud-dot.connected {
	background: #22c55e;
}

.cloud-dot.connecting {
	background: #f59e0b;
}

.cloud-dot.error {
	background: #ef4444;
}

.switcher-menu {
	position: absolute;
	top: calc(100% + 0.25rem);
	left: 0;
	right: 0;
	z-index: 60;
	max-height: 14rem;
	overflow-y: auto;
	padding: var(--space-xs);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	box-shadow: var(--shadow);
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
}

.switcher-option {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	width: 100%;
	padding: 0.3rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text-h);
	font: inherit;
	font-size: 0.82rem;
	text-align: left;
	cursor: pointer;
}

.switcher-option:hover,
.switcher-option.selected {
	background: var(--accent-bg);
}

.switcher-option.selected {
	font-weight: 600;
}

.switcher-option.offline {
	opacity: 0.75;
}

.option-check {
	font-size: 0.68rem;
	color: var(--accent);
	flex-shrink: 0;
}
</style>
