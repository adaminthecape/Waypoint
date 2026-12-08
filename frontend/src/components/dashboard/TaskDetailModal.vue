<script setup lang="ts">
import { computed } from 'vue';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import MarkdownViewer from '@/components/common/MarkdownViewer.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';
import { splitTaskDocument } from '@/utils/taskDocument.js';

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

const documentBody = computed(() => splitTaskDocument(props.documentText).body);
</script>

<template>
	<UiModal
		:open="Boolean(open && task)"
		:title="task ? task.title.trim() || task.id : ''"
		max-width="720px"
		@close="emit('close')"
	>
		<template v-if="task">
			<div class="task-meta">
				<span class="meta-item">{{ categoryTitle ?? task.category }}</span>
				<UiBadge variant="accent">{{ task.stage }}</UiBadge>
				<code class="task-id">{{ task.id }}</code>
			</div>

			<ErrorBanner :message="error" />
			<p v-if="loading" class="status-note">Loading task document...</p>
			<MarkdownViewer
				v-else-if="!error"
				:content="documentBody"
				empty-text="This task document is empty."
			/>
		</template>

		<template v-if="task" #footer>
			<UiButton variant="secondary" @click="emit('close')">
				Close
			</UiButton>
			<UiButton variant="primary" icon="external-link" @click="emit('openOverview', task)">
				Open Task
			</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.task-meta {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	flex-wrap: wrap;
	font-size: 0.8rem;
}

.meta-item {
	color: var(--text);
	font-weight: 500;
}

.task-id {
	font-size: 0.78rem;
	padding: 0.1rem 0.4rem;
	border-radius: var(--radius-sm);
	background: var(--code-bg);
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	opacity: 0.8;
}
</style>
