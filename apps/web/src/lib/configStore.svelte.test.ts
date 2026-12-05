import { defaultConfig, toStorageEntries, type StorageAdapter } from '@namitab/core';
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
        })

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
        })

		it('sets the config to an existing config', async () => {
			await adapter.set(toStorageEntries({ ...defaultConfig, shortcuts: [exampleShortcutGh] }));
  			await store.load();

			expect(store.config.shortcuts).toBe([exampleShortcutGh]);
		})

        it('status stays as loading while getAll is pending', async () => {
			store.status = 'loading';
            let release!: (v: Record<string, unknown>) => void;
  			vi.spyOn(adapter, 'getAll').mockReturnValue(new Promise((r) => (release = r)));

			const loading = store.load();      // no await yet
			expect(store.status).toBe('loading');
			release({});
			await loading;
			expect(store.status).toBe('ready');
        })

        
    })

	describe('addShortcut', () => {
		it('returns ok: true when adding a new shortcut', async () => {
			const result = await store.addShortcut('foo', 'https://example.com', 'bar');
			assert.isTrue(result.ok);
		});

		it('adds a shortcut to the config', async () => {
			const result = await store.addShortcut('foo', 'https://example.com', 'bar');
			assert.isTrue(result.ok);

			const newShortcutInConfig = store.config.shortcuts.find((sc) => sc.name == 'foo');
			assert.isDefined(newShortcutInConfig);
			expect(newShortcutInConfig).toEqual(result.value);
		});

		it('returns an inforative non-ok result if a shortcut with the same name already exists, and no write happens', async () => {
			vi.spyOn(adapter, 'set');
			
			// this doesn't work because addShortcutTo compares against a config, not the storage entries...
			adapter.storageEntries.set(`shortcut:${exampleShortcutGh.id}`, exampleShortcutGh);

			// can't set the stores's config because its private. need to either mock addShortcutTo, which I don't know 
			// how to do, or call addShortcut twice.

			// id will be different but that doesn't matter for this test
			const result = await store.addShortcut(exampleShortcutGh.name, exampleShortcutGh.url, exampleShortcutGh.category);
			
			assert.isFalse(result.ok);
			expect(result.error).toContain('shortcut names must be unique');
			expect(adapter.set).not.toHaveBeenCalled();
		});
	});

	// describe('removeShortcut', async () => {});

	// describe('findShortcutByName', () => {});
});
