<script setup lang="ts">
import { computed, ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import {
	countMatchesByCategory,
	filterCategorizedSearch,
	type CategorizedNavItem,
	type CategorizedSearchItem,
} from '@/components/ui/categorizedNav.js';

const props = withDefaults(
	defineProps<{
		categories: readonly CategorizedNavItem[];
		modelValue: string;
		searchItems?: readonly CategorizedSearchItem[];
		searchPlaceholder?: string;
		emptySearchText?: string;
		navLabel?: string;
	}>(),
	{
		searchItems: () => [],
		searchPlaceholder: 'Search settings...',
		emptySearchText: 'No matching settings found.',
		navLabel: 'Categories',
	},
);

const emit = defineEmits<{
	'update:modelValue': [categoryId: string];
}>();

const searchQuery = ref('');

const trimmedQuery = computed(() => searchQuery.value.trim());
const isSearching = computed(() => trimmedQuery.value.length > 0);

const searchMatches = computed(() =>
	filterCategorizedSearch(trimmedQuery.value, props.categories, props.searchItems),
);

const matchCounts = computed(() => countMatchesByCategory(searchMatches.value));

const activeCategory = computed(
	() => props.categories.find((cat) => cat.id === props.modelValue) ?? props.categories[0] ?? null,
);

function selectCategory(categoryId: string): void {
	emit('update:modelValue', categoryId);
	if (isSearching.value) {
		searchQuery.value = '';
	}
}

function clearSearch(): void {
	searchQuery.value = '';
}
</script>

<template>
	<div class="categorized-nav">
		<aside class="categorized-sidebar">
			<div class="search-box">
				<AppIcon name="search" class="search-icon" />
				<input
					v-model="searchQuery"
					type="search"
					class="search-input"
					:placeholder="searchPlaceholder"
					:aria-label="searchPlaceholder"
					@keydown.escape="clearSearch"
				/>
				<UiButton
					v-if="isSearching"
					variant="ghost"
					size="sm"
					icon="close"
					aria-label="Clear search"
					class="search-clear"
					@click="clearSearch"
				/>
			</div>

			<nav class="category-list" :aria-label="navLabel">
				<UiButton
					v-for="category in categories"
					:key="category.id"
					variant="ghost"
					align="start"
					:active="!isSearching && category.id === modelValue"
					class="category-item"
					:class="{
						dimmed: isSearching && (matchCounts[category.id] ?? 0) === 0,
					}"
					:aria-current="!isSearching && category.id === modelValue ? 'page' : undefined"
					@click="selectCategory(category.id)"
				>
					<span class="category-item-main">
						<AppIcon v-if="category.icon" :name="category.icon" class="category-icon" />
						<span class="category-label">{{ category.label }}</span>
					</span>
					<UiBadge v-if="isSearching && (matchCounts[category.id] ?? 0) > 0" variant="accent">
						{{ matchCounts[category.id] }}
					</UiBadge>
				</UiButton>
			</nav>
		</aside>

		<div class="categorized-content">
			<section v-if="isSearching" class="search-results" aria-live="polite">
				<div class="search-results-header">
					<UiHeading
						:level="2"
						:subtitle="`${searchMatches.length} ${searchMatches.length === 1 ? 'result' : 'results'} for &ldquo;${trimmedQuery}&rdquo;`"
					>
						Search Results
					</UiHeading>
					<UiButton variant="secondary" size="sm" icon="close" @click="clearSearch">
						Clear search
					</UiButton>
				</div>

				<UiCard v-if="searchMatches.length === 0" padding="lg">
					<p class="empty-search">{{ emptySearchText }}</p>
				</UiCard>

				<div v-else class="search-result-list">
					<UiButton
						v-for="match in searchMatches"
						:key="`${match.item.categoryId}-${match.item.id}`"
						variant="secondary"
						block
						class="search-result-card"
						@click="selectCategory(match.item.categoryId)"
					>
						<div class="search-result-text">
							<span class="search-result-title">{{ match.item.label }}</span>
							<span v-if="match.item.description" class="search-result-desc">
								{{ match.item.description }}
							</span>
						</div>
						<div class="search-result-meta">
							<UiBadge variant="default">
								<AppIcon v-if="match.categoryIcon" :name="match.categoryIcon" />
								<span>{{ match.categoryLabel }}</span>
							</UiBadge>
							<AppIcon name="chevron-right" class="result-arrow" />
						</div>
					</UiButton>
				</div>
			</section>

			<div v-else class="category-panel">
				<slot :active-category="activeCategory" />
			</div>
		</div>
	</div>
</template>

<style scoped>
.categorized-nav {
	display: grid;
	grid-template-columns: 200px minmax(0, 1fr);
	gap: var(--space-lg);
	align-items: start;
	width: 100%;
	text-align: left;
}

.categorized-sidebar {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	position: sticky;
	top: var(--space-md);
}

.search-box {
	position: relative;
	display: flex;
	align-items: center;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	padding: 0 var(--space-xs) 0 var(--space-sm);
	transition: border-color 0.15s ease;
}

.search-box:focus-within {
	border-color: var(--accent);
}

.search-icon {
	color: var(--text);
	font-size: 0.85rem;
	flex-shrink: 0;
}

.search-input {
	flex: 1;
	min-width: 0;
	border: none;
	background: transparent;
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.875rem;
	padding: var(--space-sm) var(--space-xs);
}

.search-input:focus {
	outline: none;
}

.search-input::-webkit-search-cancel-button {
	display: none;
}

.search-clear {
	flex-shrink: 0;
}

.category-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.category-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	width: 100%;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid transparent;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--text);
	font-family: var(--sans);
	font-size: 0.9rem;
	font-weight: 500;
	text-align: left;
	cursor: pointer;
	transition:
		background-color 0.15s ease,
		border-color 0.15s ease,
		color 0.15s ease,
		opacity 0.15s ease;
}

.category-item:hover {
	background: var(--code-bg);
	color: var(--text-h);
}

.category-item:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.category-item.active {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.category-item.dimmed {
	opacity: 0.5;
}

.category-item :deep(.ui-btn-label) {
	width: 100%;
	justify-content: space-between;
}

.category-item-main {
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	min-width: 0;
}

.category-icon {
	flex-shrink: 0;
	width: 1em;
}

.category-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.categorized-content {
	min-width: 0;
	width: 100%;
}

.category-panel {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	min-width: 0;
	width: 100%;
}

.search-results {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.search-results-header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.empty-search {
	margin: 0;
	font-size: 0.9rem;
	color: var(--text);
}

.search-result-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.search-result-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	width: 100%;
	padding: var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	color: var(--text);
	font-family: var(--sans);
	text-align: left;
	cursor: pointer;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease;
}

.search-result-card:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.search-result-card:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.search-result-text {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	min-width: 0;
}

.search-result-title {
	font-size: 0.95rem;
	font-weight: 600;
	color: var(--text-h);
}

.search-result-desc {
	font-size: 0.85rem;
	color: var(--text);
}

.search-result-meta {
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	flex-shrink: 0;
}

.result-arrow {
	color: var(--text);
	font-size: 0.8rem;
}

@media (max-width: 767px) {
	.categorized-nav {
		grid-template-columns: 1fr;
		gap: var(--space-md);
	}

	.categorized-sidebar {
		position: static;
		min-width: 0;
		width: 100%;
	}

	.category-list {
		flex-direction: row;
		align-items: center;
		gap: var(--space-sm);
		width: 100%;
		max-width: 100%;
		border-bottom: 1px solid var(--border);
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
		touch-action: pan-x;
	}

	.category-list::-webkit-scrollbar {
		display: none;
	}

	.category-item {
		width: auto;
		flex-shrink: 0;
		gap: var(--space-xs);
		padding: var(--space-sm) var(--space-sm);
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		margin-bottom: -1px;
		background: transparent;
		font-size: 0.9rem;
		white-space: nowrap;
		transition:
			color 0.15s ease,
			border-color 0.15s ease,
			opacity 0.15s ease;
	}

	.category-item:hover {
		background: transparent;
		color: var(--text-h);
	}

	.category-item.is-active {
		background: transparent;
		border-color: transparent;
		border-bottom-color: var(--accent);
		color: var(--text-h);
	}

	.category-item:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
		border-radius: var(--radius-sm);
	}

	.search-result-card {
		flex-direction: column;
		align-items: flex-start;
	}

	.search-result-meta {
		width: 100%;
		justify-content: space-between;
	}
}
</style>
