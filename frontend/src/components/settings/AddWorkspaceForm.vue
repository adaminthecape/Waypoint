<script setup lang="ts">
import { ref } from 'vue';

defineProps<{
	loading: boolean;
}>();

const emit = defineEmits<{
	submit: [
		payload: {
			id: string;
			name: string;
			path: string;
			description?: string;
			select: boolean;
		},
	];
}>();

const id = ref('');
const name = ref('');
const path = ref('');
const description = ref('');
const selectAfterAdd = ref(true);

function handleSubmit(): void {
	emit('submit', {
		id: id.value,
		name: name.value,
		path: path.value,
		description: description.value || undefined,
		select: selectAfterAdd.value,
	});
	id.value = '';
	name.value = '';
	path.value = '';
	description.value = '';
}
</script>

<template>
	<section class="add-workspace" aria-labelledby="add-workspace-heading">
		<h2 id="add-workspace-heading">Add Workspace</h2>

		<form class="form-grid" @submit.prevent="handleSubmit">
			<label class="field">
				<span>Workspace ID</span>
				<input
					v-model="id"
					type="text"
					placeholder="e.g. personal"
					required
					:disabled="loading"
				/>
			</label>

			<label class="field">
				<span>Display Name</span>
				<input
					v-model="name"
					type="text"
					placeholder="e.g. Personal Notes"
					required
					:disabled="loading"
				/>
			</label>

			<label class="field full-width">
				<span>Folder Path</span>
				<input
					v-model="path"
					type="text"
					placeholder="e.g. D:\Notes\personal"
					required
					:disabled="loading"
				/>
			</label>

			<label class="field full-width">
				<span>Description (optional)</span>
				<input
					v-model="description"
					type="text"
					placeholder="Short description of this workspace"
					:disabled="loading"
				/>
			</label>

			<label class="checkbox-field full-width">
				<input v-model="selectAfterAdd" type="checkbox" :disabled="loading" />
				<span>Select this workspace after adding</span>
			</label>

			<div class="actions full-width">
				<button type="submit" class="btn-primary" :disabled="loading">
					{{ loading ? 'Saving...' : 'Add Workspace' }}
				</button>
			</div>
		</form>
	</section>
</template>

<style scoped>
.add-workspace {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	padding: 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	text-align: left;
}

.add-workspace h2 {
	margin: 0;
	font-size: 1.1rem;
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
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

.field input {
	padding: 0.45rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
}

.field input:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.full-width {
	grid-column: 1 / -1;
}

.checkbox-field {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	font-size: 0.85rem;
	color: var(--text-h);
}

.actions {
	display: flex;
	justify-content: flex-start;
}

.btn-primary {
	padding: 0.5rem 1rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
	font-weight: 500;
	cursor: pointer;
}

.btn-primary:hover:not(:disabled) {
	border-color: var(--accent);
}

.btn-primary:disabled {
	opacity: 0.55;
	cursor: default;
}
</style>
