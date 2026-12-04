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

        const resultAdd = addShortcutTo(this.config, { name: name, url: url, category: category }, id);
		
        if(!resultAdd.ok) { return resultAdd; }

		const resultPersist = await this.persist(resultAdd.value);

		if (!resultPersist.ok) { return resultPersist; }

		const newShortCut = this.#config.shortcuts.find(sc => sc.id === id);

		if(newShortCut === undefined) { return { ok: false, error: 'shortcut added but not found in new config' }; }

		return { ok: true, value: newShortCut }; 
	}

	async removeShortcut(name: string): Promise<Result<void>> {
		return { ok: true, value: undefined };
	}

	findShortcutByName(name: string): Shortcut | undefined {
		return { id: 'foo', name: 'bar', url: 'https://example.com', category: 'misc', order: 1 };
	}

	// write next and make it current, or do nothing and return ok: false
	private async persist(next: Config): Promise<Result<void>> {
		const nextEntries = toStorageEntries(next);
		const diff = diffStorageEntries(this.#stored, nextEntries);

		try {
			await this.adapter.set(diff.set);
			await this.adapter.remove(diff.remove);

			this.#stored  = nextEntries;
			this.#config = next;
		} catch (e) {
			return {ok: false, error: e instanceof Error ? e.message : String(e)}
		}

		return { ok: true, value: undefined};
	}
}
