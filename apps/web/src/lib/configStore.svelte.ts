import {
	type ConfigStoreLike,
	type Shortcut,
	type Result,
	type StorageAdapter,
	addShortcut as addShortcutTo,
	removeShortcut as removeShortcutFrom,
	type Config,
	diffStorageEntries,
	toStorageEntries,
	defaultConfig,
	fromStorageEntries,
	migrateConfig
} from '@namitab/core';

/**
 * Class for accessing/mutating the Config and keeping it in sync with storage.
 */
export class ConfigStore implements ConfigStoreLike {
	// accessible
	#status = $state<'loading' | 'ready'>('loading');
	#loadError?: string = $state();
	#config = $state<Config>(defaultConfig);

	// internal state
	#adapter: StorageAdapter;
	#stored: Record<string, unknown> = {}; // in-memory snapshot of the "raw" config data in storage
	#queue: Promise<unknown> = Promise.resolve(); // chain async calls to this so that mutations are forced to happen sequentially
	#unsubscribe: () => void;

	constructor(adapter: StorageAdapter) {
		this.#adapter = adapter;
		this.#unsubscribe = this.#adapter.onChange(() => {
			this.load();
		});
	}

	destroy() {
		this.#unsubscribe();
	}

	get config(): Config {
		return this.#config;
	}

	get status(): string {
		return this.#status;
	}

	get loadError(): string | undefined {
		return this.#loadError;
	}

	// Adds an asynchronous operation to `this.#queue` for serial execution, and allows rejections
	// to pass through the queue without interupting later operations.
	#serialize<T>(op: () => Promise<T>): Promise<T> {
		const run = this.#queue.then(op);
		this.#queue = run.catch(() => {});
		return run;
	}

	async load() {
		return this.#serialize(() => this.#load());
	}

	async #load() {
		const next = await this.#read();

		this.#stored = next.stored;
		this.#config = next.config;
		this.#loadError = next.error;
		this.#status = 'ready';
	}

	async #read(): Promise<{
		stored: Record<string, unknown>;
		config: Config;
		error?: string;
	}> {
		let entries: Record<string, unknown>;

		try {
			entries = await this.#adapter.getAll();
		} catch (e) {
			return {
				stored: {},
				config: this.#config,
				error: e instanceof Error ? e.message : String(e)
			};
		}

		if (Object.keys(entries).length === 0) {
			return { stored: entries, config: defaultConfig };
		}
		const result = migrateConfig(fromStorageEntries(entries));

		return result.ok
			? { stored: entries, config: result.value }
			: { stored: entries, config: this.#config, error: result.error };
	}

	async addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>> {
		return this.#serialize(() => this.#addShortcut(name, url, category));
	}

	async #addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>> {
		const id = this.generateRandomId();

		const resultAdd = addShortcutTo(this.config, { name: name, url: url, category: category }, id);

		if (!resultAdd.ok) {
			return resultAdd;
		}

		const resultPersist = await this.persist(resultAdd.value);

		if (!resultPersist.ok) {
			return resultPersist;
		}

		const newShortCut = this.#config.shortcuts.find((sc) => sc.id === id);

		if (newShortCut === undefined) {
			return { ok: false, error: 'shortcut added but not found in new config' };
		}

		return { ok: true, value: newShortCut };
	}

	async removeShortcut(name: string): Promise<Result<void>> {
		return this.#serialize(() => this.#removeShortcut(name));
	}

	async #removeShortcut(name: string): Promise<Result<void>> {
		const resultRemove = removeShortcutFrom(this.config, name);
		if (!resultRemove.ok) {
			return resultRemove;
		}
		return await this.persist(resultRemove.value);
	}

	findShortcutByName(name: string): Shortcut | undefined {
		return this.#config.shortcuts.find((sc) => sc.name === name);
	}

	private async persist(next: Config): Promise<Result<void>> {
		if (this.#status === 'loading') {
			return { ok: false, error: "config hasn't finished loading" };
		}
		if (this.#loadError) {
			return {
				ok: false,
				error: `refused to mutate storage because it failed to load: ${this.#loadError}`
			};
		}

		const nextEntries = toStorageEntries(next);
		const diff = diffStorageEntries(this.#stored, nextEntries);

		try {
			if (Object.keys(diff.set).length > 0) await this.#adapter.set(diff.set);
			if (diff.remove.length > 0) await this.#adapter.remove(diff.remove);

			// update state only after storage writes all succeed, so that stored doesn't ever
			// hold something we don't know for sure is in storage.
			this.#stored = nextEntries;
			this.#config = next;
		} catch (e) {
			return { ok: false, error: e instanceof Error ? e.message : String(e) };
		}

		return { ok: true, value: undefined };
	}

	private generateRandomId(): string {
		const bytes = new Uint8Array(16);
  		crypto.getRandomValues(bytes);

  		return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
	}
}
