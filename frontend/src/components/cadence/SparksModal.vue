<script setup lang="ts">
import { computed, ref } from 'vue';
import type { SparkEntry } from '@core/domain/CadenceService.js';
import { REPEATABLE_STAGE } from '@core/pipeline/utils.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import SparksHelpModal from '@/components/cadence/SparksHelpModal.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';
import { useCadenceState } from '@/state/cadenceState.js';

const props = defineProps<{
	workspaceId: string | null;
}>();

const emit = defineEmits<{
	openTask: [category: string, taskId: string, stage: string];
	openWins: [];
}>();

const {
	sparksOpen,
	sparks,
	sparksLoading,
	sparksError,
	closeSparks,
	completeSparkItem,
	toggleSparkItem,
} = useCadenceState();

const pickedKey = ref<string | null>(null);
const busyKey = ref<string | null>(null);
const helpOpen = ref(false);

const hasItems = computed(() => sparks.value.length > 0);

function itemKey(item: SparkEntry): string {
	return `${item.category}:${item.id}`;
}

function pickRandomItem(): void {
	const items = sparks.value;
	if (items.length === 0) return;
	const chosen = items[Math.floor(Math.random() * items.length)];
	pickedKey.value = itemKey(chosen);
}

async function handleComplete(item: SparkEntry): Promise<void> {
	if (!props.workspaceId) return;
	const key = itemKey(item);
	busyKey.value = key;
	try {
		await completeSparkItem(props.workspaceId, item);
		if (pickedKey.value === key) {
			pickedKey.value = null;
		}
	} finally {
		busyKey.value = null;
	}
}

async function handleRemove(item: SparkEntry): Promise<void> {
	if (!props.workspaceId) return;
	await toggleSparkItem(props.workspaceId, item.category, item.id, true);
}

function handleOpen(item: SparkEntry): void {
	closeSparks();
	emit('openTask', item.category, item.id, item.instance.stage);
}

function handleOpenWins(): void {
	closeSparks();
	emit('openWins');
}
</script>

<template>
	<UiModal
		:open="sparksOpen"
		title="Sparks"
		max-width="560px"
		@close="closeSparks"
	>
		<p class="sparks-intro">
			Quick, low-friction wins to build momentum. Add tasks from any task's <strong>Manage</strong> tab.
		</p>

		<ErrorBanner :message="sparksError" />

		<div v-if="hasItems" class="sparks-toolbar">
			<UiButton variant="secondary" size="sm" icon="assistant" @click="pickRandomItem">
				Pick one for me
			</UiButton>
			<UiButton variant="ghost" size="sm" icon="check" @click="handleOpenWins">
				View Today's Wins
			</UiButton>
		</div>

		<p v-if="sparksLoading" class="sparks-empty">Loading Sparks…</p>
		<p v-else-if="!hasItems" class="sparks-empty">
			Your Sparks list is empty. Open any task, go to its <strong>Manage</strong> tab, and click
			<strong>Add to Sparks</strong>.
		</p>

		<ul v-else class="sparks-list">
			<li
				v-for="item in sparks"
				:key="itemKey(item)"
				class="spark-row"
				:class="{ highlighted: pickedKey === itemKey(item) }"
				@dblclick="handleOpen(item)"
			>
				<div class="spark-info" @click="handleOpen(item)">
					<div class="spark-title-row">
						<span class="spark-title">{{ item.instance.title || item.id }}</span>
						<UiBadge
							v-if="item.instance.stage === REPEATABLE_STAGE"
							variant="accent"
						>
							Repeatable
						</UiBadge>
					</div>
					<span class="spark-meta">{{ item.category }}</span>
				</div>

				<div class="spark-actions">
					<UiButton
						variant="primary"
						size="sm"
						icon="check"
						:loading="busyKey === itemKey(item)"
						@click="handleComplete(item)"
					>
						{{ item.instance.stage === REPEATABLE_STAGE ? 'Log Repeat' : 'Done' }}
					</UiButton>
					<UiButton
						variant="ghost"
						size="sm"
						icon="close"
						aria-label="Remove from Sparks"
						@click="handleRemove(item)"
					/>
				</div>
			</li>
		</ul>

		<template #footer>
			<UiButton variant="ghost" size="sm" icon="file" @click="helpOpen = true">
				How Sparks Work
			</UiButton>
			<UiButton variant="secondary" size="sm" @click="closeSparks">Close</UiButton>
		</template>
	</UiModal>

	<SparksHelpModal :open="helpOpen" @close="helpOpen = false" />
</template>

<style scoped>
.sparks-intro {
	margin: 0 0 var(--space-md);
	color: var(--text);
	font-size: 0.9rem;
}

.sparks-toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	margin-bottom: var(--space-md);
	flex-wrap: wrap;
}

.sparks-empty {
	margin: var(--space-lg) 0;
	text-align: center;
	color: var(--text);
	font-size: 0.92rem;
}

.sparks-list {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.spark-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	transition: border-color 0.15s ease, background-color 0.15s ease;
}

.spark-row.highlighted {
	border-color: var(--accent);
	background: var(--accent-bg);
}

.spark-info {
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
	min-width: 0;
	flex: 1;
	cursor: pointer;
}

.spark-title-row {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.spark-title {
	font-weight: 600;
	color: var(--text-h);
}

.spark-meta {
	font-size: 0.8rem;
	color: var(--text);
}

.spark-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}
</style>
