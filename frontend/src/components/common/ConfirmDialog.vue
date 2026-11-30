<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		title: string;
		message: string;
		confirmLabel?: string;
		cancelLabel?: string;
		destructive?: boolean;
		loading?: boolean;
	}>(),
	{
		confirmLabel: 'Confirm',
		cancelLabel: 'Cancel',
		destructive: false,
		loading: false,
	},
);

const emit = defineEmits<{
	confirm: [];
	cancel: [];
}>();

function handleKeydown(event: KeyboardEvent): void {
	if (props.open && !props.loading && event.key === 'Escape') {
		emit('cancel');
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
			v-if="open"
			class="dialog-backdrop"
			role="presentation"
			@click.self="!loading && emit('cancel')"
		>
			<div
				class="dialog-panel"
				role="dialog"
				aria-modal="true"
				aria-labelledby="confirm-dialog-title"
				aria-describedby="confirm-dialog-message"
			>
				<h3 id="confirm-dialog-title" class="dialog-title">{{ title }}</h3>
				<p id="confirm-dialog-message" class="dialog-message">{{ message }}</p>

				<div class="dialog-actions">
					<button
						type="button"
						class="btn-cancel"
						:disabled="loading"
						@click="emit('cancel')"
					>
						{{ cancelLabel }}
					</button>
					<button
						type="button"
						class="btn-confirm"
						:class="{ destructive }"
						:disabled="loading"
						@click="emit('confirm')"
					>
						{{ loading ? 'Working...' : confirmLabel }}
					</button>
				</div>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.dialog-backdrop {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 1rem;
	background: rgba(0, 0, 0, 0.55);
}

.dialog-panel {
	width: 100%;
	max-width: 420px;
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	padding: 1.25rem;
	border-radius: 10px;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
	box-shadow: var(--shadow);
	text-align: left;
}

.dialog-title {
	margin: 0;
	font-size: 1.1rem;
	font-weight: 600;
	color: var(--text-h);
}

.dialog-message {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.45;
}

.dialog-actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.5rem;
	margin-top: 0.25rem;
}

button {
	padding: 0.45rem 0.9rem;
	border-radius: 6px;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}

.btn-confirm {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.btn-confirm.destructive {
	border-color: #ef4444;
	background: rgba(239, 68, 68, 0.14);
	color: #dc2626;
}
</style>
