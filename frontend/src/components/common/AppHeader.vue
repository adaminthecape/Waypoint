<script setup lang="ts">
import type { ActiveView } from '@/state/navigationState.js';

defineProps<{
	activeView: ActiveView;
	workspaceLabel: string;
}>();

const emit = defineEmits<{
	navigate: [view: ActiveView];
}>();
</script>

<template>
	<nav class="top-nav" aria-label="Primary navigation">
		<div class="nav-links">
			<button
				type="button"
				class="nav-btn"
				:class="{ active: activeView === 'dashboard' }"
				@click="emit('navigate', 'dashboard')"
			>
				Dashboard
			</button>
			<button
				type="button"
				class="nav-btn"
				:class="{ active: activeView === 'settings' }"
				@click="emit('navigate', 'settings')"
			>
				App Settings
			</button>
		</div>

		<div class="workspace-indicator">
			Workspace: <strong>{{ workspaceLabel }}</strong>
		</div>
	</nav>
</template>

<style scoped>
.top-nav {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 1rem;
	flex-wrap: wrap;
	padding: 0.75rem 1rem;
	border-bottom: 1px solid var(--border);
}

.nav-links {
	display: flex;
	gap: 0.5rem;
}

.nav-btn {
	padding: 0.4rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
	cursor: pointer;
}

.nav-btn.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.workspace-indicator {
	font-size: 0.85rem;
}

.workspace-indicator strong {
	color: var(--text-h);
}
</style>
