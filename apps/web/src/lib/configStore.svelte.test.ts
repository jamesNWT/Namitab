import {
	defaultConfig,
	toStorageEntries,
	type Config,
	type StorageAdapter
} from '@namitab/core';
import { assert, beforeEach, describe, expect, it, vi, type SuiteFactory } from 'vitest';
import { ConfigStore } from './configStore.svelte';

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

	it('notifies readers when status changes', async () => {
		const status = $derived(store.status);
  		expect(status).toBe('loading');
  		await store.load();
  		expect(status).toBe('ready');
	});

	it('notifies readers when loadError changes', async () => {
		const loadError = $derived(store.loadError);
  		expect(loadError).toBeUndefined();
		adapter.storageEntries.set('meta', 'invalid');
  		await store.load();
  		expect(loadError).not.toBeUndefined();
	});

	it('when config changes', async () => {
		const config = $derived(store.config);
		expect(config).toEqual(defaultConfig);
		await store.load();
		await store.addShortcut('foo', 'www.example.com', 'misc');
		expect(config.shortcuts.map((sc) => sc.name)).toContain('foo');
	})

	it('updates its state if the store was updated from an external source, such as a different tab', async () => {
		seed(defaultConfig, adapter);
		await store.load();
		adapter.simulateExternalChange({ [`shortcut:${exampleShortcutGh.id}`]: exampleShortcutGh }, []);
		await vi.waitFor(() => expect(store.config.shortcuts).toContainEqual(exampleShortcutGh));
	});

	describe('when reads and writes to storage overlap', () => {
		let gate: Promise<void>;
		let openGate: (value: void | PromiseLike<void>) => void;

		beforeEach(() => {
			const resolvers = Promise.withResolvers<void>();
			gate = resolvers.promise;
			openGate = resolvers.resolve;
		});

		it('a reload does not overwrite a newer mutation', async () => {
			seed(exampleConfig, adapter);
			await store.load(); // page loads

			const before = Object.fromEntries(adapter.storageEntries); // snapshot storage

			// make the reload return the snapshot state at a time of our choosing
			vi.spyOn(adapter, 'getAll').mockImplementationOnce(async () => {
				await gate;
				return before;
			});

			// the reload and then a mutation are called
			const loadPromise = store.load();
			const mutationPromise = store.addShortcut('foo', 'https://example.com', 'misc');

			openGate(); // the reload is allowed to proceed

			// let the operations finish
			await loadPromise;
			await mutationPromise;

			// the pre-existing shortcut and the added one are both present
			expect(store.config.shortcuts).toHaveLength(2);
			expect(store.config.shortcuts.map((sc) => sc.name)).toEqual(['gh', 'foo']);
		});

		it('overlapping mutations have the first mutation see the second', async () => {
			await store.load();

			const realSet = adapter.set.bind(adapter);

			vi.spyOn(adapter, 'set').mockImplementationOnce(async (e) => {
				await gate;
				return realSet(e);
			});

			const promiseA = store.addShortcut('a', 'https://exampleA.com', 'misc');
			const promiseB = store.addShortcut('b', 'https://exampleB.com', 'misc');

			openGate();

			const resultA = await promiseA;
			const resultB = await promiseB;

			expect(resultA.ok).toBe(true);
			expect(resultB.ok).toBe(true);

			expect(store.config.shortcuts).toHaveLength(2);
			expect(store.config.shortcuts.map((sc) => sc.name)).toEqual(['a', 'b']);
			expect(store.config.shortcuts.map((sc) => sc.order)).toEqual([1, 2]);
		});

		it('mutations must not overwrite a cross-tab triggered reload', async () => {
			await store.load();

			const realSet = adapter.set.bind(adapter);
			vi.spyOn(adapter, 'set').mockImplementationOnce(async (e) => {
				await gate;
				return realSet(e);
			});

			const mutationPromise = store.addShortcut('foo', 'https://example.com', 'misc');

			adapter.simulateExternalChange(
				{ [`shortcut:${exampleShortcutGh.id}`]: exampleShortcutGh },
				[]
			);

			openGate();

			await mutationPromise;

			await vi.waitFor(() => expect(store.config.shortcuts).toHaveLength(2));
			expect(store.config.shortcuts.map((sc) => sc.name)).toEqual(
				expect.arrayContaining(['gh', 'foo'])
			);
		});

		it('mutations are blocked if a reload called first makes storage invalid ', async () => {
			await store.load(); // page loads
			adapter.storageEntries.set('meta', 'invalid'); // storage becomes invalid

			// set spies
			vi.spyOn(adapter, 'set');
			vi.spyOn(adapter, 'getAll').mockImplementationOnce(async () => {
				await gate;
				return Object.fromEntries(adapter.storageEntries);
			});

			// a reload and then a mutation are called
			const loadPromise = store.load();
			const mutationPromise = store.addShortcut('foo', 'https://example.com', 'misc');

			openGate(); // the reload is allowed to resolve

			// let the operations finish
			await loadPromise;
			const mutationResult = await mutationPromise;

			// the mutation saw that there was a reload error and refused to write.
			assert.isFalse(mutationResult.ok);
			expect(adapter.set).not.toHaveBeenCalled();
			expect(adapter.storageEntries.get('meta')).toBe('invalid');
		});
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
			expect(store.config).toEqual(defaultConfig);
			expect(store.status).toBe('ready');
			expect(store.loadError).toBeUndefined();
		});

		it('sets the config to an existing config from storage', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			expect(store.config).toEqual(exampleConfig);
		});

		describe('when it errors', () => {
			describe(
				'because an invalid config was retrieved',
				errorInLoadTests(() => {
					adapter.storageEntries.set('meta', 'invalid');
				})
			);

			describe(
				'because the read from storage itself failed',
				errorInLoadTests(() => {
					vi.spyOn(adapter, 'getAll').mockRejectedValueOnce(undefined);
				})
			);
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

		it('returns an non-ok result if a shortcut with the same name already exists, and no write happens', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			vi.spyOn(adapter, 'set');

			const result = await store.addShortcut(
				exampleShortcutGh.name,
				exampleShortcutGh.url,
				exampleShortcutGh.category
			);

			assert.isFalse(result.ok);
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
	});

	describe('removeShortcut', () => {
		it('removes a shortcut', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			const result = await store.removeShortcut('gh');

			assert.isTrue(result.ok);
			expect(store.config.shortcuts).toHaveLength(0);
		});

		it('returns a non-ok result if no shortcut with the specified name exists, and no write happens', async () => {
			await store.load();
			const removeSpy = vi.spyOn(adapter, 'remove');

			const result = await store.removeShortcut('foo');

			assert.isFalse(result.ok);
			expect(removeSpy).not.toHaveBeenCalled();
		});

		it('refuses to mutate storage after a failed load', async () => {
			seed(exampleConfig, adapter);
			await store.load();
			adapter.storageEntries.set('meta', 'invalid');
			await store.load();
			assert.isDefined(store.loadError);

			const removeSpy = vi.spyOn(adapter, 'remove');
			const result = await store.removeShortcut('gh');

			assert.isFalse(result.ok);
			expect(removeSpy).not.toHaveBeenCalled();
			expect(adapter.storageEntries.get('meta')).toBe('invalid');
			expect(result.error).toContain('refused to mutate storage because it failed to load');
		});
	});

	describe('findShortcutByName', () => {
		it("returns undefined for a shortcut name that isn't in the config", async () => {
			await store.load();
			const result = store.findShortcutByName('gh');
			expect(result).not.toBeDefined();
		});

		it('returns the shortcut asked for', async () => {
			seed(exampleConfig, adapter);
			await store.load();

			const result = store.findShortcutByName('gh');
			assert(result);
			expect(result).toEqual(exampleShortcutGh);
		});
	});
});

function errorInLoadTests(failPath: () => void): SuiteFactory {
	return () => {
		it('sets the config to defaults on first load', async () => {
			const adapter = new FakeAdapter();
			const store = new ConfigStore(adapter);

			failPath();
			await store.load();
			expect(store.config).toEqual(defaultConfig);

			expect(store.status).toBe('ready');
			expect(store.loadError).not.toBeNull();
		});

		it('sets the config to the last valid config if it had one', async () => {
			const adapter = new FakeAdapter();
			const store = new ConfigStore(adapter);

			seed(exampleConfig, adapter);
			await store.load();

			failPath();
			await store.load();

			expect(store.config).toEqual(exampleConfig);

			expect(store.status).toBe('ready');
			expect(store.loadError).not.toBeNull();
		});
	};
}
