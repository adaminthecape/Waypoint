import { describe, expect, it } from 'vitest';
import { appConfigSchema } from '../src/core/config/app-config.js';

describe('dismissed_onboarding in appConfigSchema', () => {
	it('accepts a map of storageKey to boolean in app settings', () => {
		const parsed = appConfigSchema.parse({
			workspaces: {},
			integrations: {},
			dismissed_onboarding: {
				'focus-mode-voice-ai': true,
				'category-overview-sandbox': false,
			},
		});

		expect(parsed.dismissed_onboarding).toEqual({
			'focus-mode-voice-ai': true,
			'category-overview-sandbox': false,
		});
	});

	it('rejects non-boolean values in dismissed_onboarding', () => {
		expect(() =>
			appConfigSchema.parse({
				workspaces: {},
				integrations: {},
				dismissed_onboarding: {
					'focus-mode-voice-ai': 'yes',
				},
			}),
		).toThrow();
	});
});
