<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import type { BreadcrumbItem } from '@/components/sidebar/breadcrumbs.js';

defineProps<{
	showMenuButton: boolean;
	breadcrumbs: readonly BreadcrumbItem[];
}>();

const emit = defineEmits<{
	openMenu: [];
	selectCrumb: [id: string];
}>();

const isKeyboardOpen = ref(false);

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

onMounted(() => {
	if (typeof window === 'undefined') {
		return;
	}
	window.visualViewport?.addEventListener('resize', updateKeyboardState);
	document.addEventListener('focusin', updateKeyboardState);
	document.addEventListener('focusout', updateKeyboardState);
});

onBeforeUnmount(() => {
	if (typeof window === 'undefined') {
		return;
	}
	window.visualViewport?.removeEventListener('resize', updateKeyboardState);
	document.removeEventListener('focusin', updateKeyboardState);
	document.removeEventListener('focusout', updateKeyboardState);
});
</script>

<template>
	<nav
		v-if="!isKeyboardOpen"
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

		<ol class="breadcrumb-list">
			<li
				v-for="(crumb, index) in breadcrumbs"
				:key="crumb.id"
				class="breadcrumb-item"
				:class="{ 'is-active': crumb.active, 'is-collapsible': !crumb.active && (crumb.kind === 'workspace' || crumb.kind === 'category') }"
			>
				<AppIcon
					v-if="index > 0"
					name="chevron-right"
					class="breadcrumb-sep"
					aria-hidden="true"
				/>
				<button
					v-if="crumb.clickable"
					type="button"
					class="breadcrumb-btn"
					:class="{ active: crumb.active }"
					:aria-current="crumb.active ? 'page' : undefined"
					:aria-label="crumb.label"
					:title="crumb.label"
					@click="emit('selectCrumb', crumb.id)"
				>
					<AppIcon :name="crumb.icon" class="crumb-icon" />
					<span class="crumb-label">{{ crumb.label }}</span>
				</button>
				<span
					v-else
					class="breadcrumb-static"
					:class="{ active: crumb.active }"
					:aria-current="crumb.active ? 'page' : undefined"
					:title="crumb.label"
				>
					<AppIcon :name="crumb.icon" class="crumb-icon" />
					<span class="crumb-label">{{ crumb.label }}</span>
				</span>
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

.breadcrumb-btn,
.breadcrumb-static {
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
}

.breadcrumb-btn {
	cursor: pointer;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease,
		color 0.15s ease;
}

.breadcrumb-btn:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
}

.breadcrumb-btn.active,
.breadcrumb-static.active {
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

@media (max-width: 767px) {
	.breadcrumb-item.is-collapsible .crumb-label {
		display: none;
	}

	.breadcrumb-item.is-collapsible .breadcrumb-btn,
	.breadcrumb-item.is-collapsible .breadcrumb-static {
		padding: 0 6px;
	}
}
</style>
