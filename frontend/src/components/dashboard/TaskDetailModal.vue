<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		task: InstanceSummary | null;
		documentText?: string;
		loading?: boolean;
		error?: string | null;
		categoryTitle?: string;
	}>(),
	{
		documentText: '',
		loading: false,
		error: null,
		categoryTitle: undefined,
	},
);

const emit = defineEmits<{
	close: [];
	openOverview: [task: InstanceSummary];
}>();

function handleKeydown(event: KeyboardEvent): void {
	if (props.open && event.key === 'Escape') {
		emit('close');
	}
}

onMounted(() => {
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open && task"
			class="modal-backdrop"
			role="presentation"
			@click.self="emit('close')"
		>
			<div
				class="modal-panel"
				role="dialog"
				aria-modal="true"
				aria-labelledby="task-detail-modal-title"
			>
				<header class="modal-sticky-header">
					<div class="task-details">
						<h3 id="task-detail-modal-title" class="task-title">
							{{ task.title.trim() || task.id }}
						</h3>
						<div class="task-meta">
							<span class="meta-item">{{ categoryTitle ?? task.category }}</span>
							<span class="stage-badge">{{ task.stage }}</span>
							<code class="task-id">{{ task.id }}</code>
						</div>
					</div>
					<div class="header-actions">
						<button
							type="button"
							class="btn-open-task"
							@click="emit('openOverview', task)"
						>
							<AppIcon name="external-link" />
							<span>Open Task</span>
						</button>
						<button
							type="button"
							class="btn-close"
							title="Close"
							aria-label="Close"
							@click="emit('close')"
						>
							<AppIcon name="close" />
						</button>
					</div>
				</header>

				<div class="modal-body">
					<ErrorBanner :message="error" />
					<p v-if="loading" class="status-note">Loading task document...</p>
					<MarkdownViewer
						v-else-if="!error"
						:content="documentText"
						empty-text="This task document is empty."
					/>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.modal-backdrop {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 1rem;
	background: rgba(0, 0, 0, 0.55);
}

.modal-panel {
	width: 100%;
	max-width: 720px;
	max-height: 85vh;
	display: flex;
	flex-direction: column;
	border-radius: 10px;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
	box-shadow: var(--shadow);
	overflow: hidden;
	text-align: left;
}

.modal-sticky-header {
	position: sticky;
	top: 0;
	z-index: 1;
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 0.75rem;
	padding: 0.9rem 1.1rem;
	border-bottom: 1px solid var(--border);
	background: var(--bg);
}

.task-details {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	min-width: 0;
}

.task-title {
	margin: 0;
	font-size: 1.05rem;
	font-weight: 600;
	color: var(--text-h);
	word-break: break-word;
}

.task-meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.45rem;
	font-size: 0.8rem;
	color: var(--text);
}

.meta-item {
	font-weight: 500;
}

.stage-badge {
	display: inline-block;
	padding: 0.1rem 0.45rem;
	border-radius: 999px;
	border: 1px solid var(--border);
	background: var(--code-bg);
	color: var(--text-h);
	font-size: 0.75rem;
	font-weight: 500;
}

.task-id {
	font-size: 0.75rem;
	opacity: 0.8;
}

.header-actions {
	display: flex;
	align-items: center;
	gap: 0.45rem;
	flex-shrink: 0;
}

.btn-open-task,
.btn-close {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.42rem 0.75rem;
	border-radius: 6px;
	font: inherit;
	font-size: 0.85rem;
	font-weight: 500;
	cursor: pointer;
}

.btn-open-task {
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
}

.btn-open-task:hover {
	filter: brightness(1.05);
}

.btn-close {
	padding: 0.42rem 0.6rem;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
}

.btn-close:hover {
	border-color: var(--accent);
}

.modal-body {
	flex: 1;
	overflow-y: auto;
	padding: 1.1rem;
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}

@media (max-width: 540px) {
	.modal-backdrop {
		padding: 0.5rem;
	}

	.modal-panel {
		max-height: 92vh;
	}

	.modal-sticky-header {
		flex-direction: column;
		align-items: stretch;
	}

	.header-actions {
		justify-content: flex-end;
	}
}
</style>
