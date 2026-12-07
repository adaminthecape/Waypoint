<script setup lang="ts">
import type { AppConfig } from '@core/config/app-config.js';

defineProps<{
	settings: AppConfig | null;
}>();
</script>

<template>
	<section class="settings-summary" aria-labelledby="settings-summary-heading">
		<h2 id="settings-summary-heading">App Settings File</h2>

		<p v-if="!settings" class="empty-note">
			No <code>data/settings.json</code> file found yet. Adding a workspace will create it.
		</p>

		<div v-else class="summary-content">
			<dl class="summary-grid">
				<div>
					<dt>Selected Workspace</dt>
					<dd><code>{{ settings.selected_workspace ?? 'none' }}</code></dd>
				</div>
				<div>
					<dt>Selected Integration</dt>
					<dd><code>{{ settings.selected_integration ?? 'none' }}</code></dd>
				</div>
				<div>
					<dt>Thinking</dt>
					<dd><code>{{ String(settings.thinking ?? 'default') }}</code></dd>
				</div>
				<div>
					<dt>Speech Enabled</dt>
					<dd><code>{{ String(settings.speech_enabled ?? false) }}</code></dd>
				</div>
				<div>
					<dt>STT Model</dt>
					<dd><code>{{ settings.stt_model ?? 'auto' }}</code></dd>
				</div>
			</dl>

			<details class="raw-json">
				<summary>View raw settings JSON</summary>
				<pre>{{ JSON.stringify(settings, null, 2) }}</pre>
			</details>
		</div>
	</section>
</template>

<style scoped>
.settings-summary {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
	padding: 1rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	text-align: left;
	min-width: 0;
}

.settings-summary h2 {
	margin: 0;
	font-size: 1.1rem;
}

.empty-note {
	margin: 0;
	font-size: 0.9rem;
}

.summary-content {
	display: flex;
	flex-direction: column;
	gap: 0.85rem;
	min-width: 0;
}

.summary-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
	gap: 0.75rem;
	margin: 0;
}

.summary-grid dt {
	font-size: 0.8rem;
	margin-bottom: 0.2rem;
}

.summary-grid dd {
	margin: 0;
	overflow-wrap: anywhere;
}

.raw-json summary {
	cursor: pointer;
	font-size: 0.85rem;
	color: var(--text-h);
}

.raw-json pre {
	margin: 0.5rem 0 0;
	padding: 0.75rem;
	border-radius: var(--radius-md);
	background: var(--code-bg);
	color: var(--text-h);
	font-family: var(--mono);
	font-size: 0.8rem;
	overflow-x: auto;
}
</style>
