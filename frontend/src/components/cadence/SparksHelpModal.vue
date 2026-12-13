<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiModal from '@/components/ui/UiModal.vue';

defineProps<{
	open: boolean;
}>();

const emit = defineEmits<{
	close: [];
}>();
</script>

<template>
	<UiModal
		:open="open"
		title="How Sparks Work"
		max-width="520px"
		@close="emit('close')"
	>
		<div class="sparks-help">
			<section class="help-section">
				<UiHeading :level="3">What Sparks Are</UiHeading>
				<p>
					Sparks are your quick-win list—small, low-friction tasks you can knock out to build
					momentum without digging through categories.
				</p>
			</section>

			<section class="help-section">
				<UiHeading :level="3">Adding Tasks to Sparks</UiHeading>
				<p>
					Open any task, switch to its <strong>Manage</strong> tab, and click
					<strong>Add to Sparks</strong>. Only tasks in active or open stages (such as
					<code>pending</code>, <code>active</code>, <code>paused</code>, or
					<code>repeatable</code>) appear in Sparks—completed or archived tasks are
					automatically excluded.
				</p>
			</section>

			<section class="help-section">
				<UiHeading :level="3">Completing a Spark</UiHeading>
				<ul>
					<li>
						<strong>Regular tasks (Done):</strong> Logs a <em>spark win</em> on the task's
						timeline without changing its stage, increments your
						<strong>Completed Today</strong> count, and removes the task from Sparks.
					</li>
					<li>
						<strong>Repeatable tasks (Log Repeat):</strong> Records a repeat completion on
						the task's timeline, resets any checklist items, counts toward
						<strong>Completed Today</strong>, and keeps the task in Sparks for next time.
					</li>
				</ul>
			</section>

			<section class="help-section">
				<UiHeading :level="3">Workspace Scope</UiHeading>
				<p>
					Each workspace keeps its own Sparks list, so switching workspaces shows the Sparks
					saved for that workspace.
				</p>
			</section>
		</div>

		<template #footer>
			<UiButton variant="primary" size="sm" @click="emit('close')">Got it</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.sparks-help {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	color: var(--text);
	font-size: 0.9rem;
	line-height: 1.5;
}

.help-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.help-section p,
.help-section ul {
	margin: 0;
}

.help-section ul {
	padding-left: 1.15rem;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.help-section code {
	padding: 0.05rem 0.3rem;
	border-radius: var(--radius-sm);
	background: var(--code-bg);
	font-family: var(--mono);
	font-size: 0.82em;
	color: var(--text-h);
}
</style>
