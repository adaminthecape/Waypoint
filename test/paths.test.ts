import { describe, expect, it } from 'vitest';
import { PipelineError } from '../src/core/utils/errors.js';
import { assertCategoryName, isValidCategoryName } from '../src/core/pipeline/utils.js';

describe('category names', () => {
	it.each(['garden', 'home-2', 'a_b'])('accepts %s', (name) => {
		expect(isValidCategoryName(name)).toBe(true);
	});

	it.each(['_example', 'Garden', '../x', 'a/b', ''])('rejects %j', (name) => {
		expect(isValidCategoryName(name)).toBe(false);
		expect(() => assertCategoryName(name)).toThrow(PipelineError);
	});
});
