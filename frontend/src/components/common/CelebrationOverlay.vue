<script setup lang="ts">
import { computed } from 'vue';
import { useCelebrationState } from '@/services/celebration.js';
import AppIcon from '@/components/common/AppIcon.vue';

const { celebrationVisible, celebrationBurstId, celebrationMessage } = useCelebrationState();

interface Particle {
	id: number;
	left: number;
	delay: number;
	duration: number;
	drift: number;
	size: number;
	variant: 'accent' | 'text' | 'border';
}

const particles = computed<Particle[]>(() => {
	const burst = celebrationBurstId.value;
	if (!burst) return [];
	const variants: Particle['variant'][] = ['accent', 'text', 'border'];
	return Array.from({ length: 28 }, (_, index) => {
		const seed = (burst * 31 + index * 17) % 100;
		return {
			id: burst * 100 + index,
			left: 5 + ((index * 93) % 90),
			delay: (index % 7) * 45,
			duration: 1400 + (seed % 7) * 180,
			drift: ((index % 2 === 0 ? 1 : -1) * (20 + (seed % 45))),
			size: 7 + (index % 4) * 2,
			variant: variants[index % variants.length],
		};
	});
});
</script>

<template>
	<Teleport to="body">
		<div v-if="celebrationVisible" class="celebration-overlay" aria-live="polite">
			<div class="confetti-stage" aria-hidden="true">
				<span
					v-for="p in particles"
					:key="p.id"
					class="confetti-piece"
					:class="`variant-${p.variant}`"
					:style="{
						left: `${p.left}%`,
						width: `${p.size}px`,
						height: `${p.size * 1.4}px`,
						animationDelay: `${p.delay}ms`,
						animationDuration: `${p.duration}ms`,
						'--drift': `${p.drift}px`,
					}"
				/>
			</div>
			<div v-if="celebrationMessage" class="celebration-toast">
				<AppIcon name="check" class="celebration-icon" />
				<span>{{ celebrationMessage }}</span>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.celebration-overlay {
	position: fixed;
	inset: 0;
	pointer-events: none;
	z-index: 9999;
	display: flex;
	align-items: flex-end;
	justify-content: center;
	padding: var(--space-xl);
}

.confetti-stage {
	position: fixed;
	inset: 0;
	overflow: hidden;
}

.confetti-piece {
	position: absolute;
	top: -16px;
	border-radius: var(--radius-sm);
	opacity: 0.92;
	animation-name: confetti-fall;
	animation-timing-function: cubic-bezier(0.2, 0.7, 0.3, 1);
	animation-fill-mode: forwards;
}

.confetti-piece.variant-accent {
	background: var(--accent);
}

.confetti-piece.variant-text {
	background: var(--text-h);
}

.confetti-piece.variant-border {
	background: var(--accent-border);
}

.celebration-toast {
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	padding: var(--space-sm) var(--space-md);
	border-radius: var(--radius-pill);
	background: var(--bg);
	color: var(--text-h);
	border: 1px solid var(--accent-border);
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
	font-weight: 600;
	font-size: 0.92rem;
	animation: toast-pop 240ms ease-out;
}

.celebration-icon {
	color: var(--accent);
}

@keyframes confetti-fall {
	0% {
		transform: translate3d(0, 0, 0) rotate(0deg);
		opacity: 1;
	}
	100% {
		transform: translate3d(var(--drift, 24px), 100vh, 0) rotate(540deg);
		opacity: 0;
	}
}

@keyframes toast-pop {
	from {
		opacity: 0;
		transform: translateY(10px) scale(0.96);
	}
	to {
		opacity: 1;
		transform: translateY(0) scale(1);
	}
}

@media (prefers-reduced-motion: reduce) {
	.confetti-stage {
		display: none;
	}
}
</style>
