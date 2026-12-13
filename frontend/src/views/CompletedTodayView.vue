<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import type { CompletedWinEntry } from '@core/domain/CadenceService.js';
import type { PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import { speakText } from '@/services/tts.js';
import { useCadenceState } from '@/state/cadenceState.js';

const props = defineProps<{
	workspaceId: string | null;
}>();

const emit = defineEmits<{
	back: [];
	openBuckets: [];
	openTask: [category: string, taskId: string, stage: string];
}>();

const {
	completedToday,
	completedTodayLoading,
	completedTodayError,
	refreshCompletedToday,
} = useCadenceState();

const encouragementText = computed(() => {
	const report = completedToday.value;
	if (!report || report.totalWins === 0) {
		return 'Every big day starts with one small step. Pick an easy win whenever you are ready.';
	}
	if (report.totalWins === 1) {
		return 'You showed up and got 1 win on the board today. Momentum is officially rolling!';
	}
	const extras: string[] = [];
	if (report.sparkWins > 0) {
		extras.push(`${report.sparkWins} ${report.sparkWins === 1 ? 'spark' : 'sparks'}`);
	}
	if (report.repeatCount > 0) {
		extras.push(`${report.repeatCount} ${report.repeatCount === 1 ? 'repeat' : 'repeats'}`);
	}
	const detail = extras.length > 0 ? `, including ${extras.join(' and ')}` : '';
	return `Awesome momentum! You knocked out ${report.totalWins} wins today${detail}.`;
});

const headerActions = computed<PageHeaderAction[]>(() => [
	{
		label: 'Read Aloud',
		icon: 'volume-high',
		variant: 'secondary',
		onClick: () => void speakText(encouragementText.value).catch(() => {}),
	},
	{
		label: 'Daily Buckets',
		icon: 'category',
		variant: 'primary',
		onClick: () => emit('openBuckets'),
	},
]);

function formatBucketLabel(bucket?: string): string {
	switch (bucket) {
		case 'high':
			return 'High Energy';
		case 'medium':
			return 'Medium Energy';
		case 'low':
			return 'Low Energy';
		default:
			return '';
	}
}

function handleOpenWin(win: CompletedWinEntry): void {
	emit('openTask', win.category, win.id, win.stage);
}

onMounted(() => {
	if (props.workspaceId) {
		void refreshCompletedToday(props.workspaceId);
	}
});

watch(
	() => props.workspaceId,
	(wid) => {
		if (wid) {
			void refreshCompletedToday(wid);
		}
	},
);
</script>

<template>
	<div class="completed-today-view">
		<UiPageHeader
			title="Completed Today"
			:subtitle="completedToday ? `Your wins for ${completedToday.date}` : 'Your wins for today'"
			back-label="Back to Dashboard"
			:actions="headerActions"
			@back="emit('back')"
		/>

		<ErrorBanner :message="completedTodayError" />

		<UiCard padding="lg" class="encouragement-card">
			<UiHeading :level="2">Today's Momentum</UiHeading>
			<p class="encouragement-copy">{{ encouragementText }}</p>

			<div v-if="completedToday" class="stats-row">
				<div class="stat-pill">
					<span class="stat-value">{{ completedToday.totalWins }}</span>
					<span class="stat-label">Total Wins</span>
				</div>
				<div class="stat-pill">
					<span class="stat-value">{{ completedToday.sparkWins }}</span>
					<span class="stat-label">Spark Wins</span>
				</div>
				<div class="stat-pill">
					<span class="stat-value">{{ completedToday.repeatCount }}</span>
					<span class="stat-label">Repeats Logged</span>
				</div>
			</div>
		</UiCard>

		<UiCard padding="lg">
			<UiHeading :level="3">Wins Log</UiHeading>

			<p v-if="completedTodayLoading" class="wins-empty">Loading today's wins…</p>
			<p v-else-if="!completedToday || completedToday.wins.length === 0" class="wins-empty">
				No completed tasks logged yet today—no pressure at all. Try a quick item from Sparks!
			</p>

			<ul v-else class="wins-list">
				<li
					v-for="(win, idx) in completedToday.wins"
					:key="`${win.category}:${win.id}:${win.timestamp}:${idx}`"
					class="win-row"
					title="Double-click to open task"
					@dblclick="handleOpenWin(win)"
				>
					<div class="win-main">
						<span class="win-title">{{ win.title }}</span>
						<div class="win-badges">
							<UiBadge>{{ win.category }}</UiBadge>
							<UiBadge v-if="win.kind === 'repeat'" variant="accent">
								Repeat #{{ win.repeatNumber }}
							</UiBadge>
							<UiBadge v-else variant="accent">Completed</UiBadge>
							<UiBadge v-if="win.fromSparks" variant="accent">Spark</UiBadge>
							<UiBadge v-if="win.bucket">{{ formatBucketLabel(win.bucket) }}</UiBadge>
						</div>
					</div>
					<span class="win-time">{{ win.timestamp.slice(11, 16) }}</span>
				</li>
			</ul>
		</UiCard>
	</div>
</template>

<style scoped>
.completed-today-view {
	max-width: 1120px;
	width: 100%;
	min-width: 0;
	margin: 0 auto;
	padding: var(--space-sm) var(--space-md) var(--space-xl);
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.encouragement-card {
	border-color: var(--accent-border);
}

.encouragement-copy {
	margin: var(--space-sm) 0 var(--space-md);
	color: var(--text-h);
	font-size: 1.05rem;
	line-height: 1.5;
}

.stats-row {
	display: flex;
	gap: var(--space-md);
	flex-wrap: wrap;
}

.stat-pill {
	display: flex;
	flex-direction: column;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	min-width: 120px;
}

.stat-value {
	font-size: 1.5rem;
	font-weight: 700;
	color: var(--accent);
}

.stat-label {
	font-size: 0.8rem;
	color: var(--text);
}

.wins-empty {
	margin: var(--space-md) 0;
	color: var(--text);
}

.wins-list {
	list-style: none;
	padding: 0;
	margin: var(--space-md) 0 0;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.win-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	cursor: pointer;
	transition: border-color 0.15s ease;
}

.win-row:hover {
	border-color: var(--accent-border);
}

.win-main {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	min-width: 0;
}

.win-title {
	font-weight: 600;
	color: var(--text-h);
}

.win-badges {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}

.win-time {
	font-family: var(--mono);
	font-size: 0.85rem;
	color: var(--text);
	flex-shrink: 0;
}
</style>
