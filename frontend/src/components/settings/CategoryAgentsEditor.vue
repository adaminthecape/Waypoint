<script setup lang="ts">
import { computed, ref, type DeepReadonly } from 'vue';
import type { StageAgent } from '@core/llm/types.js';
import type { CategoryAgentEntry } from '@/state/categorySettingsState.js';
import AppIcon from '@/components/common/AppIcon.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';

export interface AvailableToolInfo {
	name: string;
	description: string;
}

const props = defineProps<{
	stages: readonly string[];
	agents: readonly DeepReadonly<CategoryAgentEntry>[];
	availableTools: readonly AvailableToolInfo[];
	disabled?: boolean;
	saving?: boolean;
}>();

const emit = defineEmits<{
	save: [target: string, agent: StageAgent];
	remove: [target: string];
}>();

const editingTarget = ref<string | null>(null);
const draftName = ref('');
const draftDescription = ref('');
const draftTools = ref<string[]>([]);
const draftPrompt = ref('');
const validationError = ref<string | null>(null);
const removeTarget = ref<string | null>(null);

const configuredTargets = computed(() => new Set(props.agents.map((entry) => entry.target)));

const unconfiguredTargets = computed(() => {
	const candidates = [...props.stages, 'chat'];
	return candidates.filter((target) => !configuredTargets.value.has(target));
});

function startEdit(entry: DeepReadonly<CategoryAgentEntry>): void {
	editingTarget.value = entry.target;
	draftName.value = entry.agent.name;
	draftDescription.value = entry.agent.description;
	draftTools.value = [...entry.agent.tools];
	draftPrompt.value = entry.agent.systemPrompt;
	validationError.value = null;
}

function startCreate(target: string): void {
	editingTarget.value = target;
	draftName.value = target;
	draftDescription.value =
		target === 'chat'
			? 'Conversational assistant for tasks in this category.'
			: `Stage agent for the "${target}" stage.`;
	draftTools.value = [];
	draftPrompt.value = '';
	validationError.value = null;
}

function cancelEdit(): void {
	editingTarget.value = null;
	validationError.value = null;
}

function toggleTool(toolName: string): void {
	if (draftTools.value.includes(toolName)) {
		draftTools.value = draftTools.value.filter((t) => t !== toolName);
	} else {
		draftTools.value = [...draftTools.value, toolName];
	}
}

function handleSaveAgent(): void {
	if (!editingTarget.value) {
		return;
	}
	const name = draftName.value.trim();
	const desc = draftDescription.value.trim();
	const prompt = draftPrompt.value.trim();
	if (!name) {
		validationError.value = 'Agent name is required.';
		return;
	}
	if (!desc) {
		validationError.value = 'Agent description is required.';
		return;
	}
	if (!prompt) {
		validationError.value = 'System prompt is required.';
		return;
	}
	validationError.value = null;
	emit('save', editingTarget.value, {
		name,
		description: desc,
		tools: [...draftTools.value],
		systemPrompt: prompt,
	});
	editingTarget.value = null;
}

function handleConfirmRemove(): void {
	if (!removeTarget.value) {
		return;
	}
	const target = removeTarget.value;
	removeTarget.value = null;
	if (editingTarget.value === target) {
		editingTarget.value = null;
	}
	emit('remove', target);
}
</script>

<template>
	<div class="agents-editor">
		<p class="help-text">
			Configure stage agents (run automatically on stage entry) and the <code>chat</code> assistant
			for this category.
		</p>

		<p v-if="agents.length === 0" class="muted-note">
			No agents configured for this category yet.
		</p>

		<ul v-else class="agent-list">
			<li v-for="entry in agents" :key="entry.target" class="agent-item">
				<div class="agent-info">
					<div class="agent-title-row">
						<code>{{ entry.target }}</code>
						<span v-if="entry.agent.name !== entry.target" class="agent-name-label">
							({{ entry.agent.name }})
						</span>
						<span v-if="entry.target === 'chat'" class="role-badge">Chat</span>
						<span v-else class="role-badge">Stage</span>
						<span class="tools-count">
							{{ entry.agent.tools.length }}
							{{ entry.agent.tools.length === 1 ? 'tool' : 'tools' }}
						</span>
					</div>
					<p class="agent-desc">{{ entry.agent.description }}</p>
				</div>
				<div class="agent-actions">
					<button
						type="button"
						class="btn-secondary"
						:disabled="disabled || saving"
						@click="startEdit(entry)"
					>
						Edit
					</button>
					<button
						type="button"
						class="btn-danger-outline"
						title="Remove agent"
						aria-label="Remove agent"
						:disabled="disabled || saving"
						@click="removeTarget = entry.target"
					>
						<AppIcon name="trash" />
					</button>
				</div>
			</li>
		</ul>

		<div v-if="unconfiguredTargets.length > 0" class="create-row">
			<span class="create-label">Add agent for:</span>
			<div class="create-buttons">
				<button
					v-for="target in unconfiguredTargets"
					:key="target"
					type="button"
					class="btn-add-target"
					:disabled="disabled || saving"
					@click="startCreate(target)"
				>
					<AppIcon name="plus" />
					<span>{{ target }}</span>
				</button>
			</div>
		</div>

		<div v-if="editingTarget" class="agent-form">
			<div class="form-header">
				<h3>
					Editing {{ editingTarget === 'chat' ? 'chat' : 'stage' }} agent
					<code>{{ editingTarget }}</code>
				</h3>
				<button type="button" class="btn-secondary" @click="cancelEdit">Cancel</button>
			</div>

			<label class="field">
				<span>Agent Name</span>
				<input
					v-model="draftName"
					type="text"
					placeholder="e.g. pending-greeter"
					:disabled="disabled || saving"
				/>
			</label>

			<label class="field">
				<span>Description</span>
				<input
					v-model="draftDescription"
					type="text"
					placeholder="Short description of what this agent does"
					:disabled="disabled || saving"
				/>
			</label>

			<div class="field">
				<span>Allowed Tools</span>
				<div class="tools-grid">
					<label
						v-for="tool in availableTools"
						:key="tool.name"
						class="tool-checkbox"
						:title="tool.description"
					>
						<input
							type="checkbox"
							:checked="draftTools.includes(tool.name)"
							:disabled="disabled || saving"
							@change="toggleTool(tool.name)"
						/>
						<code>{{ tool.name }}</code>
					</label>
				</div>
			</div>

			<label class="field">
				<span>System Prompt</span>
				<textarea
					v-model="draftPrompt"
					rows="6"
					placeholder="Instructions for the agent..."
					:disabled="disabled || saving"
				/>
			</label>

			<p v-if="validationError" class="validation-error" role="alert">
				{{ validationError }}
			</p>

			<div class="form-actions">
				<button
					type="button"
					class="btn-primary"
					:disabled="disabled || saving"
					@click="handleSaveAgent"
				>
					<AppIcon name="save" />
					<span>{{ saving ? 'Saving...' : 'Save Agent' }}</span>
				</button>
				<button type="button" class="btn-secondary" :disabled="saving" @click="cancelEdit">
					Cancel
				</button>
			</div>
		</div>

		<ConfirmDialog
			:open="removeTarget !== null"
			title="Remove Agent"
			:message="`Are you sure you want to remove the '${removeTarget}' agent from this category?`"
			confirm-label="Remove Agent"
			cancel-label="Cancel"
			destructive
			:loading="saving"
			@confirm="handleConfirmRemove"
			@cancel="removeTarget = null"
		/>
	</div>
</template>

<style scoped>
.agents-editor {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
}

.help-text,
.muted-note {
	margin: 0;
	font-size: 0.85rem;
}

.muted-note {
	opacity: 0.8;
}

.agent-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
}

.agent-item {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.75rem;
	padding: 0.65rem 0.8rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.agent-info {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	min-width: 0;
}

.agent-title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.45rem;
}

.agent-name-label {
	font-size: 0.82rem;
	color: var(--text);
}

.role-badge,
.tools-count {
	font-size: 0.72rem;
	padding: 0.08rem 0.45rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
}

.agent-desc {
	margin: 0;
	font-size: 0.84rem;
}

.agent-actions {
	display: flex;
	gap: 0.4rem;
	flex-shrink: 0;
}

.create-row {
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
}

.create-label {
	font-size: 0.82rem;
	font-weight: 500;
	color: var(--text-h);
}

.create-buttons {
	display: flex;
	flex-wrap: wrap;
	gap: 0.4rem;
}

.agent-form {
	display: flex;
	flex-direction: column;
	gap: 0.8rem;
	padding: 0.9rem;
	border: 1px solid var(--accent-border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.form-header {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.5rem;
}

.form-header h3 {
	margin: 0;
	font-size: 0.98rem;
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
	font-size: 0.88rem;
}

.field textarea {
	font-family: var(--mono);
	resize: vertical;
}

.tools-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
	gap: 0.4rem;
}

.tool-checkbox {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	font-size: 0.82rem;
	cursor: pointer;
}

.form-actions {
	display: flex;
	gap: 0.5rem;
}

.validation-error {
	margin: 0;
	font-size: 0.84rem;
	color: #dc2626;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.38rem 0.72rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.45;
	cursor: default;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.btn-danger-outline:hover:not(:disabled) {
	border-color: #ef4444;
	color: #dc2626;
}
</style>
