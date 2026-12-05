import { defaultConfig, toStorageEntries, type Config, type StorageAdapter } from '@namitab/core';
import { assert, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigStore } from './configStore.svelte';

type ChangeListener = (changed: Record<string, unknown>, removed: string[]) => void; // TODO: should this be exported as a type from core?

const exampleShortcutGh = {
	id: 'abc',
	name: 'gh',
	url: 'https://github.com',
	category: 'dev',
	order: 1
};

class FakeAdapter implements StorageAdapter {
	storageEntries = new Map<string, unknown>();
	listeners = new Set<ChangeListener>();

	async getAll(): Promise<Record<string, unknown>> {
		return Object.fromEntries(this.storageEntries);
	}

	async set(entries: Record<string, unknown>): Promise<void> {
		Object.keys(entries).forEach((k) => {
			this.storageEntries.set(k, entries[k]);
		});
	}

	async remove(keys: string[]): Promise<void> {
		keys.forEach((k) => {
			this.storageEntries.delete(k);
		});
	}

	onChange(cb: ChangeListener): () => void {
		this.listeners.add(cb);
		return () => this.listeners.delete(cb);
	}
}

// const mockListeners = new Set([vi.fn()]);

describe('ConfigStore', () => {
	let adapter: FakeAdapter;
	let store: ConfigStore;

	beforeEach(() => {
		adapter = new FakeAdapter();
		store = new ConfigStore(adapter);
	});

	describe('load', () => {
		it('sets the config to defaults when there is nothing in storage', async () => {
			await store.load();
			expect(store.config).toBe(defaultConfig);
			expect(store.status).toBe('ready');
			expect(store.loadError).toBeUndefined();
		});

		it('sets the config to defaults when it loads an invalid config; furthermore, no write happens', async () => {
			vi.spyOn(adapter, 'set');
			vi.spyOn(adapter, 'remove');

			adapter.storageEntries.set('meta', 'invalid');
			await store.load();
			expect(store.config).toBe(defaultConfig);
			expect(store.status).toBe('ready');
			expect(store.loadError).not.toBeUndefined();

			expect(adapter.set).not.toHaveBeenCalled();
			expect(adapter.remove).not.toHaveBeenCalled();
		});

		it('sets the config to an existing config from storage', async () => {
			const exampleConfig: Config = { ...defaultConfig, shortcuts: [exampleShortcutGh] };
			await adapter.set(toStorageEntries(exampleConfig));
			await store.load();

			expect(store.config).toEqual(exampleConfig);
		});
	});

	describe('addShortcut', () => {
		it('returns ok: true when adding a new shortcut', async () => {
			await store.load();
			const result = await store.addShortcut('foo', 'https://example.com', 'bar');
			assert.isTrue(result.ok);
		});

		it('adds a shortcut to the config', async () => {
			await store.load();
			const result = await store.addShortcut('foo', 'https://example.com', 'bar');
			assert.isTrue(result.ok);

			const newShortcutInConfig = store.config.shortcuts.find((sc) => sc.name == 'foo');
			assert.isDefined(newShortcutInConfig);
			expect(newShortcutInConfig).toEqual(result.value);
		});

		it('returns an informative non-ok result if a shortcut with the same name already exists, and no write happens', async () => {
			const exampleConfig: Config = { ...defaultConfig, shortcuts: [exampleShortcutGh] };
			await adapter.set(toStorageEntries(exampleConfig));
			await store.load();

			vi.spyOn(adapter, 'set');

			// id will be different but that doesn't matter for this test
			const result = await store.addShortcut(
				exampleShortcutGh.name,
				exampleShortcutGh.url,
				exampleShortcutGh.category
			);

			assert.isFalse(result.ok);
			expect(result.error).toContain('shortcut names must be unique');
			expect(adapter.set).not.toHaveBeenCalled();
		});

		it('refuses to mutate storage after a failed load', async () => {
			adapter.storageEntries.set('meta', 'invalid');
			await store.load();
			assert.isDefined(store.loadError);

			const setSpy = vi.spyOn(adapter, 'set');
			const result = await store.addShortcut('foo', 'https://example.com', 'misc');

			assert.isFalse(result.ok);
			expect(setSpy).not.toHaveBeenCalled();
			expect(adapter.storageEntries.get('meta')).toBe('invalid');
			expect(result.error).toContain('refused to mutate storage because it failed to load');
		});

		it('refuses to mutate storage before load()', async () => {
			const setSpy = vi.spyOn(adapter, 'set');
			const result = await store.addShortcut('foo', 'https://example.com', 'misc');

			assert.isFalse(result.ok);
			expect(result.error).toBe("config hasn't finished loading");
			expect(setSpy).not.toHaveBeenCalled();
		});
	});

	// describe('removeShortcut', async () => {});

	// describe('findShortcutByName', () => {});
});
