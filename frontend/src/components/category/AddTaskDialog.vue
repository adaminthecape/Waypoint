<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import VoiceDictationBar from '@/components/speech/VoiceDictationBar.vue';
import { useSttState } from '@/state/sttState.js';

const props = withDefaults(
	defineProps<{
		open: boolean;
		initialStage?: string;
		starterContent?: string;
		categories?: readonly { id: string; title: string }[];
		loading?: boolean;
		error?: string | null;
	}>(),
	{
		initialStage: 'pending',
		starterContent: '',
		categories: undefined,
		loading: false,
		error: null,
	},
);

const emit = defineEmits<{
	submit: [payload: { category?: string; content?: string; openAfterCreate: boolean }];
	cancel: [];
}>();

const selectedCategory = ref('');
const content = ref('');
const openAfterCreate = ref(false);
const contentInputRef = ref<HTMLTextAreaElement | null>(null);
const pendingTranscript = ref('');

const {
	state: sttState,
	loadSttSettings,
	startRecording,
	stopAndTranscribe,
	cancelRecording,
} = useSttState();

watch(
	() => props.open,
	async (isOpen) => {
		if (!isOpen) {
			cancelRecording();
			pendingTranscript.value = '';
			return;
		}
		selectedCategory.value = props.categories?.[0]?.id ?? '';
		content.value = props.starterContent ?? '';
		openAfterCreate.value = false;
		pendingTranscript.value = '';
		void loadSttSettings();
		await nextTick();
		contentInputRef.value?.focus();
	},
);

async function handleToggleRecord(): Promise<void> {
	if (sttState.phase === 'recording') {
		const text = await stopAndTranscribe();
		if (text !== null) {
			pendingTranscript.value = text;
		}
	} else if (sttState.phase === 'idle') {
		pendingTranscript.value = '';
		await startRecording();
	}
}

function handleAcceptTranscript(text: string): void {
	const trimmed = text.trim();
	if (trimmed) {
		content.value = content.value.trim() ? `${content.value.trimEnd()}\n${trimmed}` : trimmed;
	}
	pendingTranscript.value = '';
	contentInputRef.value?.focus();
}

async function handleRedoTranscript(): Promise<void> {
	pendingTranscript.value = '';
	await startRecording();
}

function handleSubmit(): void {
	if (props.loading) {
		return;
	}
	const trimmed = content.value.trim();
	emit('submit', {
		...(props.categories?.length ? { category: selectedCategory.value } : {}),
		...(trimmed ? { content: content.value } : {}),
		openAfterCreate: openAfterCreate.value,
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
	cancelRecording();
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
				aria-labelledby="add-task-dialog-title"
			>
				<h3 id="add-task-dialog-title" class="dialog-title">Add Task</h3>
				<p v-if="categories?.length" class="dialog-subtitle">
					Creates a new task in the selected category using its template.
				</p>
				<p v-else class="dialog-subtitle">
					Creates a new task in <code>{{ initialStage }}</code> using the category template.
				</p>

				<ErrorBanner :message="error ?? null" />

				<form class="dialog-form" @submit.prevent="handleSubmit">
					<label v-if="categories?.length" class="field">
						<span>Category</span>
						<select v-model="selectedCategory" :disabled="loading" required>
							<option v-for="cat in categories" :key="cat.id" :value="cat.id">
								{{ cat.title }}
							</option>
						</select>
					</label>
					<VoiceDictationBar
						v-if="sttState.speechEnabled"
						:phase="sttState.phase"
						:transcript="pendingTranscript"
						:disabled="loading"
						:error="sttState.error"
						@toggle-record="handleToggleRecord"
						@accept="handleAcceptTranscript"
						@redo="handleRedoTranscript"
					/>

					<label class="field">
						<span>Content (optional)</span>
						<textarea
							ref="contentInputRef"
							v-model="content"
							rows="6"
							placeholder="Markdown notes or initial task details (leave blank to use only the category template)"
							:disabled="loading"
						/>
					</label>

					<label class="checkbox-field">
						<input v-model="openAfterCreate" type="checkbox" :disabled="loading" />
						<span>Open task after creating</span>
					</label>

					<div class="dialog-actions">
						<button
							type="button"
							class="btn-cancel"
							:disabled="loading"
							@click="emit('cancel')"
						>
							Cancel
						</button>
						<button type="submit" class="btn-confirm" :disabled="loading">
							{{ loading ? 'Creating...' : 'Add Task' }}
						</button>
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
	max-width: 480px;
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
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

.dialog-subtitle {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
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

.field select,
.field textarea {
	padding: 0.5rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
}

.field textarea {
	resize: vertical;
}

.field select:focus,
.field textarea:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.checkbox-field {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	font-size: 0.85rem;
	color: var(--text-h);
	cursor: pointer;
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
