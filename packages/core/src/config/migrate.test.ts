import { describe, it, expect, assert } from 'vitest';
import { migrateConfig } from './migrate';
import { defaultConfig } from './defaults';
import { Shortcut } from './schema';

describe('migrateConfig', () => {
	it('accepts the default config', () => {
		const result = migrateConfig(defaultConfig);
		expect(result.ok).toBe(true);
	});

	it('rejects an empty object without throwing', () => {
		expect(() => migrateConfig({})).not.toThrow();
		expect(migrateConfig({}).ok).toBe(false);
	});

	it('rejects null without throwing', () => {
		expect(() => migrateConfig(null)).not.toThrow();
		expect(migrateConfig(null).ok).toBe(false);
	});

	it('rejects undefined without throwing', () => {
		expect(() => migrateConfig(undefined)).not.toThrow();
		expect(migrateConfig(undefined).ok).toBe(false);
	});

	it('prints a sensible readable error when it rejects', () => {
		const sc: Shortcut = {
			id: 'abc',
			name: 'foo',
			url: 'www.example.com',
			category: 'misc',
			order: 1
		};
		const result = migrateConfig({ ...defaultConfig, shortcuts: [sc, sc] });
		assert.isFalse(result.ok);
		expect(result.error).toBe('shortcuts: shortcut names must be unique');
	});
});
