import {
	type ConfigStoreLike,
	type Shortcut,
	type Result,
	type StorageAdapter,
	addShortcut as addShortcutTo,
	type Config,
	diffStorageEntries,
	toStorageEntries,
    defaultConfig,
    fromStorageEntries,
    migrateConfig
} from '@namitab/core';

export class ConfigStore implements ConfigStoreLike {
	private adapter: StorageAdapter;
    #stored: Record<string, unknown> = {}; // in-memory snapshot of the "raw" config data in storage
	#config: Config = defaultConfig;       // validated config data

    status: 'loading' | 'ready' = 'loading';
    loadError?: string;

	constructor(adapter: StorageAdapter) {
		this.adapter = adapter;
	}

    get config(): Config {return this.#config;}

    async load() {
        this.loadError = undefined;

        try {
            this.#stored = await this.adapter.getAll();

            if (Object.keys(this.#stored).length > 0) {
				const result = migrateConfig(fromStorageEntries(this.#stored));
            
				if (result.ok) {
					this.#config = result.value;
				} else {
					this.loadError = result.error;
				}
            }
			
        } catch (e) {
            this.loadError = e instanceof Error ? e.message : String(e);
        } finally {
			this.status = 'ready';
		}
    }

	async addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>> {
		
        const id = crypto.randomUUID();

        const result = addShortcutTo(this.config, { name: name, url: url, category: category }, id);
		
        if (result.ok) {
			const next: Config = result.value;

			// Attempt write to storage.
			try {
				await this.persist(next);
			} catch (e) {
				return {ok: false, error: e instanceof Error ? e.message : String(e)}
			}

			// only after the adapter sets the new config do we update our in-memory state.
            this.#stored = toStorageEntries(next);
			this.#config = next;

			// Get the Shortcut to return out of the new state, but this seems inelegant
			const newShortcut = this.config.shortcuts.find((sc) => sc.id === id);
			if (newShortcut === undefined) {
				return { ok: false, error: 'added shortcut missing from result' };
			}
			return { ok: true, value: newShortcut };
		}
		return result;
	}

	async removeShortcut(name: string): Promise<Result<void>> {
		return { ok: true, value: undefined };
	}

	findShortcutByName(name: string): Shortcut | undefined {
		return { id: 'foo', name: 'bar', url: 'https://example.com', category: 'misc', order: 1 };
	}

	private async persist(next: Config) {
		const diff = diffStorageEntries(this.#stored, toStorageEntries(next));

		await this.adapter.set(diff.set);
		await this.adapter.remove(diff.remove);
	}
}
