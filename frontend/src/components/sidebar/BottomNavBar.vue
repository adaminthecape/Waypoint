<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { BreadcrumbItem } from '@/components/sidebar/breadcrumbs.js';

const props = defineProps<{
	showMenuButton: boolean;
	breadcrumbs: readonly BreadcrumbItem[];
}>();

const emit = defineEmits<{
	openMenu: [];
	selectCrumb: [id: string];
}>();

const isKeyboardOpen = ref(false);
const listRef = ref<HTMLOListElement | null>(null);
const collapsedCount = ref(0);

const collapsibleIndices = computed(() => {
	const indices: number[] = [];
	props.breadcrumbs.forEach((crumb, index) => {
		if (!crumb.active && (crumb.kind === 'workspace' || crumb.kind === 'category')) {
			indices.push(index);
		}
	});
	return indices;
});

function isCrumbCollapsed(index: number): boolean {
	const pos = collapsibleIndices.value.indexOf(index);
	return pos !== -1 && pos < collapsedCount.value;
}

function hasCrumbOverflow(): boolean {
	if (!listRef.value) {
		return false;
	}
	if (listRef.value.scrollWidth > listRef.value.clientWidth + 1) {
		return true;
	}
	const activeLabel = listRef.value.querySelector('.breadcrumb-item.is-active .crumb-label');
	if (activeLabel instanceof HTMLElement) {
		return activeLabel.scrollWidth > activeLabel.clientWidth + 1;
	}
	return false;
}

let fitRunId = 0;
async function updateCrumbFit(): Promise<void> {
	const runId = ++fitRunId;
	collapsedCount.value = 0;
	await nextTick();
	if (runId !== fitRunId || !listRef.value) {
		return;
	}
	const maxCollapses = collapsibleIndices.value.length;
	while (collapsedCount.value < maxCollapses && hasCrumbOverflow()) {
		collapsedCount.value += 1;
		await nextTick();
		if (runId !== fitRunId || !listRef.value) {
			return;
		}
	}
}

function handleCrumbClick(crumb: BreadcrumbItem): void {
	if (crumb.active || !crumb.clickable) {
		return;
	}
	emit('selectCrumb', crumb.id);
}

function isEditableElement(el: Element | null): boolean {
	if (!el || !(el instanceof HTMLElement)) {
		return false;
	}
	const tag = el.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}

function updateKeyboardState(): void {
	if (typeof window === 'undefined' || !window.visualViewport) {
		isKeyboardOpen.value = false;
		return;
	}
	const viewport = window.visualViewport;
	const heightRatio = viewport.height / Math.max(window.innerHeight, 1);
	const heightDiff = window.innerHeight - viewport.height;
	const shrunk = heightRatio < 0.78 && heightDiff > 120;
	isKeyboardOpen.value = shrunk && isEditableElement(document.activeElement);
}

let resizeObserver: ResizeObserver | null = null;
let lastMeasuredWidth = -1;
let resizeRafId: number | null = null;

function scheduleResizeFit(): void {
	if (!listRef.value) {
		return;
	}
	const width = listRef.value.clientWidth;
	if (Math.abs(width - lastMeasuredWidth) < 1) {
		return;
	}
	lastMeasuredWidth = width;
	if (resizeRafId !== null) {
		cancelAnimationFrame(resizeRafId);
	}
	resizeRafId = requestAnimationFrame(() => {
		resizeRafId = null;
		void updateCrumbFit();
	});
}

watch(
	() => [props.breadcrumbs, props.showMenuButton] as const,
	() => {
		lastMeasuredWidth = listRef.value?.clientWidth ?? -1;
		void updateCrumbFit();
	},
	{ deep: true },
);

onMounted(() => {
	if (typeof window !== 'undefined') {
		window.visualViewport?.addEventListener('resize', updateKeyboardState);
		document.addEventListener('focusin', updateKeyboardState);
		document.addEventListener('focusout', updateKeyboardState);
	}
	if (typeof ResizeObserver !== 'undefined' && listRef.value) {
		lastMeasuredWidth = listRef.value.clientWidth;
		resizeObserver = new ResizeObserver(() => {
			scheduleResizeFit();
		});
		resizeObserver.observe(listRef.value);
	}
	void updateCrumbFit();
});

onBeforeUnmount(() => {
	if (resizeRafId !== null) {
		cancelAnimationFrame(resizeRafId);
		resizeRafId = null;
	}
	resizeObserver?.disconnect();
	if (typeof window !== 'undefined') {
		window.visualViewport?.removeEventListener('resize', updateKeyboardState);
		document.removeEventListener('focusin', updateKeyboardState);
		document.removeEventListener('focusout', updateKeyboardState);
	}
});
</script>

<template>
	<nav
		v-show="!isKeyboardOpen"
		class="bottom-nav-bar"
		aria-label="Bottom navigation"
	>
		<button
			v-if="showMenuButton"
			type="button"
			class="menu-btn"
			aria-label="Open navigation menu"
			title="Open navigation menu"
			@click="emit('openMenu')"
		>
			<AppIcon name="bars" />
		</button>

		<ol ref="listRef" class="breadcrumb-list">
			<li
				v-for="(crumb, index) in breadcrumbs"
				:key="crumb.id"
				class="breadcrumb-item"
				:class="{
					'is-active': crumb.active,
					'is-collapsed': isCrumbCollapsed(index),
				}"
			>
				<AppIcon
					v-if="index > 0"
					name="chevron-right"
					class="breadcrumb-sep"
					aria-hidden="true"
				/>
				<button
					type="button"
					class="breadcrumb-btn"
					:class="{ active: crumb.active }"
					:aria-current="crumb.active ? 'page' : undefined"
					:aria-label="crumb.label"
					:title="crumb.label"
					@click="handleCrumbClick(crumb)"
				>
					<AppIcon :name="crumb.icon" class="crumb-icon" />
					<span v-if="!isCrumbCollapsed(index)" class="crumb-label">{{ crumb.label }}</span>
				</button>
			</li>
		</ol>
	</nav>
</template>

<style scoped>
.bottom-nav-bar {
	position: sticky;
	bottom: 0;
	z-index: 35;
	display: flex;
	align-items: center;
	gap: 8px;
	height: calc(44px + env(safe-area-inset-bottom, 0px));
	min-height: 44px;
	padding: 0 10px env(safe-area-inset-bottom, 0px);
	background: var(--bg);
	border-top: 1px solid var(--border);
	box-sizing: border-box;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
}

.menu-btn {
	width: 32px;
	height: 32px;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--code-bg);
	color: var(--text-h);
	cursor: pointer;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease;
}

.menu-btn:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.menu-btn:focus-visible,
.breadcrumb-btn:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.breadcrumb-list {
	display: flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 0;
	list-style: none;
	min-width: 0;
	flex: 1;
	overflow: hidden;
}

.breadcrumb-item {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
	flex-shrink: 0;
}

.breadcrumb-item.is-active {
	flex: 1 1 auto;
	min-width: 0;
}

.breadcrumb-sep {
	font-size: 0.7rem;
	color: var(--text);
	opacity: 0.55;
	flex-shrink: 0;
}

.breadcrumb-btn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 30px;
	padding: 0 8px;
	border-radius: var(--radius-sm);
	border: 1px solid transparent;
	background: transparent;
	color: var(--text);
	font-family: var(--sans);
	font-size: 13px;
	line-height: 1;
	min-width: 0;
	max-width: 100%;
	box-sizing: border-box;
	cursor: pointer;
	user-select: none;
	-webkit-user-select: none;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease,
		color 0.15s ease;
}

.breadcrumb-item.is-collapsed .breadcrumb-btn {
	padding: 0 6px;
}

.breadcrumb-btn:not(.active):hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
}

.breadcrumb-btn.active {
	color: var(--text-h);
	font-weight: 600;
}

.crumb-icon {
	font-size: 0.85em;
	color: var(--accent);
	flex-shrink: 0;
}

.crumb-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
