<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		loading?: boolean;
		error?: string | null;
	}>(),
	{
		loading: false,
		error: null,
	},
);

const emit = defineEmits<{
	submit: [payload: { name: string; title: string; template?: string }];
	cancel: [];
}>();

const title = ref('');
const name = ref('');
const template = ref('');
const nameManuallyEdited = ref(false);
const titleInputRef = ref<HTMLInputElement | null>(null);

function slugifyCategoryName(value: string): string {
	return value
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9_-]+/g, '-')
		.replace(/^[^a-z0-9]+/, '')
		.replace(/-+$/, '');
}

watch(
	() => props.open,
	async (isOpen) => {
		if (!isOpen) {
			return;
		}
		title.value = '';
		name.value = '';
		template.value = '';
		nameManuallyEdited.value = false;
		await nextTick();
		titleInputRef.value?.focus();
	},
);

function handleTitleInput(): void {
	if (!nameManuallyEdited.value) {
		name.value = slugifyCategoryName(title.value);
	}
}

function handleNameInput(): void {
	nameManuallyEdited.value = name.value.trim().length > 0;
}

function handleSubmit(): void {
	if (props.loading) {
		return;
	}
	const trimmedTemplate = template.value.trim();
	emit('submit', {
		name: name.value.trim(),
		title: title.value.trim(),
		...(trimmedTemplate ? { template: template.value } : {}),
	});
}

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
				aria-labelledby="add-category-dialog-title"
			>
				<h3 id="add-category-dialog-title" class="dialog-title">Add Category</h3>

				<ErrorBanner :message="error ?? null" />

				<form class="dialog-form" @submit.prevent="handleSubmit">
					<label class="field">
						<span>Title</span>
						<input
							ref="titleInputRef"
							v-model="title"
							type="text"
							placeholder="e.g. Health and Fitness"
							required
							:disabled="loading"
							@input="handleTitleInput"
						/>
					</label>

					<label class="field">
						<span>Category ID</span>
						<input
							v-model="name"
							type="text"
							placeholder="e.g. health"
							pattern="[a-z0-9][a-z0-9_-]*"
							title="Lowercase letters, digits, '-' or '_', starting with a letter or digit"
							required
							:disabled="loading"
							@input="handleNameInput"
						/>
						<small class="field-hint">
							Lowercase letters, digits, <code>-</code> or <code>_</code>, starting with a letter or digit.
						</small>
					</label>

					<label class="field">
						<span>Template (optional)</span>
						<textarea
							v-model="template"
							rows="4"
							placeholder="Markdown copied into each new task, e.g. a checklist"
							:disabled="loading"
						/>
					</label>

					<div class="dialog-actions">
						<UiButton
							variant="secondary"
							label="Cancel"
							:disabled="loading"
							@click="emit('cancel')"
						/>
						<UiButton
							type="submit"
							variant="primary"
							:label="loading ? 'Creating...' : 'Add Category'"
							:disabled="loading"
						/>
					</div>
				</form>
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
	max-width: 460px;
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	padding: 1.25rem;
	border-radius: var(--radius-lg);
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

.dialog-form {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 0.3rem;
	font-size: 0.85rem;
}

.field span {
	color: var(--text-h);
	font-weight: 500;
}

.field input,
.field textarea {
	padding: 0.45rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
	resize: vertical;
}

.field input:focus,
.field textarea:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.field-hint {
	font-size: 0.78rem;
	color: var(--text);
}

.dialog-actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.5rem;
	margin-top: 0.25rem;
}

.btn-cancel,
.btn-confirm {
	padding: 0.45rem 0.9rem;
	border-radius: var(--radius-md);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.btn-cancel {
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text);
}

.btn-confirm {
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
	font-weight: 500;
}

.btn-cancel:disabled,
.btn-confirm:disabled {
	opacity: 0.6;
	cursor: not-allowed;
}
</style>
