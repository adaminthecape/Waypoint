<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import AddCategoryDialog from '@/components/dashboard/AddCategoryDialog.vue';
import StatusBar from '@/components/dashboard/StatusBar.vue';
import ForgottenSection from '@/components/dashboard/ForgottenSection.vue';
import RecentlyDoneSection from '@/components/dashboard/RecentlyDoneSection.vue';
import CategoryCard from '@/components/dashboard/CategoryCard.vue';
import { useDashboardState } from '@/state/dashboardState.js';
import { useAppState } from '@/state/appState.js';
import { useNavigationState } from '@/state/navigationState.js';

const emit = defineEmits<{
	openSettings: [];
}>();

const { state: appState } = useAppState();
const { openCategoryOverview, openCategorySettings, openWorkspaceSettings } = useNavigationState();
const {
	state,
	loading,
	error,
	creatingCategory,
	createCategoryError,
	counts,
	loadDashboard,
	createCategory,
	clearCreateCategoryError,
	snoozeTask,
	toggleCategoryExpanded,
} = useDashboardState();

const addCategoryOpen = ref(false);

function openAddCategoryDialog(): void {
	clearCreateCategoryError();
	addCategoryOpen.value = true;
}

function closeAddCategoryDialog(): void {
	clearCreateCategoryError();
	addCategoryOpen.value = false;
}

async function handleCreateCategory(payload: {
	name: string;
	title: string;
	template?: string;
}): Promise<void> {
	const ok = await createCategory(payload);
	if (ok) {
		addCategoryOpen.value = false;
	}
}

onMounted(() => {
	void loadDashboard();
});
</script>

<template>
	<main class="dashboard">
		<header v-if="appState.activeWorkspaceId" class="workspace-header">
			<div class="workspace-heading">
				<h1>{{ appState.activeWorkspace?.name ?? appState.activeWorkspaceId }}</h1>
				<p v-if="appState.activeWorkspace?.description" class="workspace-desc">
					{{ appState.activeWorkspace.description }}
				</p>
			</div>
			<button
				type="button"
				class="btn-workspace-settings"
				title="Workspace settings"
				@click="openWorkspaceSettings(appState.activeWorkspaceId)"
			>
				<AppIcon name="cog" />
				<span>Workspace Settings</span>
			</button>
		</header>

		<StatusBar :counts="counts" />

		<ErrorBanner :message="error" />

		<div class="dashboard-highlights">
			<ForgottenSection :items="state.forgotten" @snooze="snoozeTask" />
			<RecentlyDoneSection :items="state.recentlyDone" />
		</div>

		<section class="categories-section" aria-labelledby="categories-heading">
			<div class="categories-header">
				<h2 id="categories-heading">Categories</h2>
				<button
					v-if="appState.activeWorkspaceId"
					type="button"
					class="btn-add-category"
					title="Add category"
					@click="openAddCategoryDialog"
				>
					<AppIcon name="plus" />
					<span>Add Category</span>
				</button>
			</div>
			<p v-if="loading" class="status-note">Loading workspace...</p>
			<div v-else-if="!appState.activeWorkspaceId" class="empty-workspace">
				<p class="status-note">No workspace selected.</p>
				<button type="button" class="btn-settings" @click="emit('openSettings')">
					Open App Settings
				</button>
			</div>
			<p v-else-if="state.categories.length === 0" class="status-note">
				No categories found.
			</p>
			<div v-else class="categories-grid">
				<CategoryCard
					v-for="category in state.categories"
					:key="category.id"
					:category="category"
					:expanded="state.expandedCategoryIds.includes(category.id)"
					@toggle="toggleCategoryExpanded"
					@start="(cid) => appState.activeWorkspaceId && openCategoryOverview(appState.activeWorkspaceId, cid)"
					@configure="(cid) => appState.activeWorkspaceId && openCategorySettings(appState.activeWorkspaceId, cid)"
				/>
			</div>
		</section>

		<AddCategoryDialog
			:open="addCategoryOpen"
			:loading="creatingCategory"
			:error="createCategoryError"
			@submit="handleCreateCategory"
			@cancel="closeAddCategoryDialog"
		/>
	</main>
</template>

<style scoped>
.dashboard {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: 1.5rem 1rem 3rem;
	display: flex;
	flex-direction: column;
	gap: 1.25rem;
	box-sizing: border-box;
}

.workspace-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 1rem;
	flex-wrap: wrap;
	text-align: left;
}

.workspace-heading h1 {
	margin: 0;
	font-size: 1.5rem;
	letter-spacing: -0.02em;
}

.workspace-desc {
	margin: 0.25rem 0 0;
	font-size: 0.9rem;
}

.btn-workspace-settings {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.45rem 0.85rem;
	border-radius: 6px;
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.btn-workspace-settings:hover {
	border-color: var(--accent-border);
}

.dashboard-highlights {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
	gap: 1rem;
}

.categories-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem;
	margin-bottom: 0.75rem;
}

.categories-section h2 {
	margin: 0;
	font-size: 1.1rem;
	color: var(--text-h);
	text-align: left;
}

.btn-add-category {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: 0.4rem 0.8rem;
	border-radius: 6px;
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--accent);
	font: inherit;
	font-size: 0.85rem;
	font-weight: 500;
	cursor: pointer;
}

.btn-add-category:hover {
	filter: brightness(1.05);
}

.status-note {
	margin: 0;
	font-size: 0.9rem;
	text-align: left;
}

.empty-workspace {
	display: flex;
	align-items: center;
	gap: 0.75rem;
}

.btn-settings {
	padding: 0.4rem 0.75rem;
	border-radius: 6px;
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.85rem;
	cursor: pointer;
}

.categories-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	gap: 0.85rem;
	max-height: 60vh;
	overflow-y: auto;
	padding-right: 0.25rem;
}
</style>
