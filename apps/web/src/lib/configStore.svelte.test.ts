import { defaultConfig, toStorageEntries, type Config, type StorageAdapter } from '@namitab/core';
import { afterEach, assert, beforeEach, describe, expect, it, vi, type SuiteFactory } from 'vitest';
import { ConfigStore } from './configStore.svelte';
import type { Adapter } from '@sveltejs/kit';

type ChangeListener = (changed: Record<string, unknown>, removed: string[]) => void; // TODO: should this be exported as a type from core?

const exampleShortcutGh = {
	id: 'abc',
	name: 'gh',
	url: 'https://github.com',
	category: 'dev',
	order: 1
};

const exampleConfig: Config = { ...defaultConfig, shortcuts: [exampleShortcutGh] };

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

	simulateExternalChange(changed: Record<string, unknown>, removed: string[]) {
		for (const [k, v] of Object.entries(changed)) this.storageEntries.set(k, v);
		for (const r of removed) this.storageEntries.delete(r);
		for (const cb of this.listeners) cb(changed, removed);
	}
}

function seed(config: Config, adapter: FakeAdapter) {
	const entries = toStorageEntries(config);
	Object.keys(entries).forEach((k) => {
		adapter.storageEntries.set(k, entries[k]);
	});
}

describe('ConfigStore', () => {
	let adapter: FakeAdapter;
	let store: ConfigStore;

	beforeEach(() => {
		adapter = new FakeAdapter();
		store = new ConfigStore(adapter);
	});

	it('updates its state if the store was updated from an external source, such as a different tab', async () => {
		seed(defaultConfig, adapter);
		await store.load();
		adapter.simulateExternalChange({ [`shortcut:${exampleShortcutGh.id}`]: exampleShortcutGh }, []);
		await vi.waitFor(() => expect(store.config.shortcuts).toContainEqual(exampleShortcutGh));
	});

	it('mutating after empty storage loads does not fail', async () => {
		await store.load();
		const result = await store.addShortcut('foo', 'https://exaple.com', 'misc');
		assert.isTrue(result.ok);

		await store.load();
		expect(store.loadError).not.toBeDefined();
	});

	describe('destroy', () => {
		it('removes its listener from the adapter', async () => {
			store.destroy();
			expect(adapter.listeners).toHaveLength(0);
		});
	});

	describe('load', () => {
		it('sets the config to defaults when there is nothing in storage', async () => {
			await store.load();
			expect(store.config).toBe(defaultConfig);
			expect(store.status).toBe('ready');
			expect(store.loadError).toBeUndefined();
		});

		describe('when it errors', () => {
			describe(
				'because an invalid config was retrieved',
				errorInLoadTests(
					() => { adapter.storageEntries.set('meta', 'invalid'); }
				)
			);

			describe(
				'because the read from storage itself failed', 
				errorInLoadTests(
					() => { vi.spyOn(adapter, 'getAll').mockRejectedValueOnce(undefined); }
				)
			)
		});

		it('sets the config to an existing config from storage', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			expect(store.config).toEqual(exampleConfig);
		});

		it('does not overwrite a newer mutation', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			const before = Object.fromEntries(adapter.storageEntries);

			const { promise, resolve } = Promise.withResolvers<void>();

			vi.spyOn(adapter, 'getAll').mockImplementationOnce(async () => {
				await promise;
				return before;
			});

			const loadPromise = store.load();

			const mutationPromise = store.addShortcut('foo', 'https://example.com', 'misc');

			resolve();

			await loadPromise;
			await mutationPromise;

			expect(store.config.shortcuts).toHaveLength(2);
			expect(store.config.shortcuts.map((sc) => sc.name)).toEqual(['gh', 'foo']);
		});

		it('a reload causes a mutation to wait', async () => {
			await store.load();
			adapter.storageEntries.set('meta', 'invalid');
			const { promise, resolve } = Promise.withResolvers<void>();

			vi.spyOn(adapter, 'set');
			vi.spyOn(adapter, 'getAll').mockImplementationOnce(async () => {
				await promise;
				return Object.fromEntries(adapter.storageEntries);
			});

			// the reload
			const loadPromise = store.load();

			// a mutation while the reload is pending
			const mutationPromise = store.addShortcut('foo', 'https://example.com', 'misc');

			resolve();

			await loadPromise;
			const mutationResult = await mutationPromise;
			assert.isFalse(mutationResult.ok);
			expect(adapter.set).not.toHaveBeenCalled();
			expect(adapter.storageEntries.get('meta')).toBe('invalid');
		});
	});

	describe('addShortcut', () => {
		it('refuses to mutate storage before load()', async () => {
			const setSpy = vi.spyOn(adapter, 'set');
			const result = await store.addShortcut('foo', 'https://example.com', 'misc');

			assert.isFalse(result.ok);
			expect(result.error).toBe("config hasn't finished loading");
			expect(setSpy).not.toHaveBeenCalled();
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
			seed(exampleConfig, adapter);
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

		it('does not do a mutation while another mutation is still in flight', async () => {
			await store.load();

			const { promise, resolve } = Promise.withResolvers<void>();

			const realSet = adapter.set.bind(adapter);

			// this mocked implementation of adapter.set will run for the first shortcut only, and is held until
			// we call resolve();
			vi.spyOn(adapter, 'set').mockImplementationOnce(async (e) => {
				await promise;
				return realSet(e);
			});

			const promiseA = store.addShortcut('a', 'https://exampleA.com', 'misc');
			const promiseB = store.addShortcut('b', 'https://exampleB.com', 'misc');

			resolve();

			const resultA = await promiseA;
			const resultB = await promiseB;

			expect(resultA.ok).toBe(true);
			expect(resultB.ok).toBe(true);

			expect(store.config.shortcuts).toHaveLength(2);
			expect(store.config.shortcuts.map((sc) => sc.name)).toEqual(['a', 'b']);
		});

		it('waits for a pending reload before attempting its write', async () => {
			await store.load();

			seed(exampleConfig, adapter);

			const { promise, resolve } = Promise.withResolvers<void>();

			const realGetAll = adapter.getAll.bind(adapter);
			vi.spyOn(adapter, 'getAll').mockImplementationOnce(async () => {
				await promise;
				return realGetAll();
			});

			const crossTabReloadPromise = store.load();
			const mutationPromise = store.addShortcut('gh', 'https://example.com', 'misc');

			resolve();

			await crossTabReloadPromise;
			const result = await mutationPromise;

			expect(result.ok).toBe(false);
			expect(store.config.shortcuts).toHaveLength(1);
		});
	});

	// describe('removeShortcut', async () => {});

	// describe('findShortcutByName', () => {});
});

function errorInLoadTests(failPath: () => void): SuiteFactory {
	function assertPostLoadState(store: ConfigStore) {
		expect(store.status).toBe('ready');
		expect(store.loadError).not.toBeNull();
	}

	return () => {
		let adapter: FakeAdapter;
		let store: ConfigStore;

		beforeEach(() => {
			adapter = new FakeAdapter();
			store = new ConfigStore(adapter);
		});

		it('never writes', async () => {
			vi.spyOn(adapter, 'set');
			vi.spyOn(adapter, 'remove');
			failPath();
			
			await store.load();

			expect(adapter.set).not.toHaveBeenCalled();
			expect(adapter.remove).not.toHaveBeenCalled();

			assertPostLoadState(store);
		});

		it('sets the config to defaults on first load', async () => {
			failPath();
			await store.load();
			expect(store.config).toEqual(defaultConfig);

			assertPostLoadState(store);
		});

		it('sets the config to the last valid config if it had one', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			failPath();
			await store.load();

			expect(store.config).toEqual(exampleConfig);

			assertPostLoadState(store);
		});
	}
}