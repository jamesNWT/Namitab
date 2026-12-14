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
	#adapter: StorageAdapter;
	#stored: Record<string, unknown> = {}; // in-memory snapshot of the "raw" config data in storage
	#config: Config = defaultConfig; // validated config data

	#queue: Promise<unknown> = Promise.resolve(); // chain async calls to this so that mutations
	// are forced to happen sequentially.
	#unsubscribe: () => void;
	#status: 'loading' | 'ready' = 'loading';
	#loadError?: string;

	constructor(adapter: StorageAdapter) {
		this.#adapter = adapter;
		this.#unsubscribe = this.#adapter.onChange(() => {
			this.load();
		});
		// this.#adapter.onChange(() => { this.load(); })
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

	/**
	 * Adds an asynchronous operation to `this.#queue` for serial execution, and allows rejections
	 * to pass through the queue without interupting later operations.
	 * @param op the asynchronous operation to chain
	 * @returns
	 */
	#serialize<T>(op: () => Promise<T>): Promise<T> {
		const run = this.#queue.then(op);
		this.#queue = run.catch(() => {});
		return run;
	}

	/**
	 * Calls adapter.getAll() and stores its result as state on this ConfigStore if possible.
	 * - writes retrived storage entries to `this.#stored`
	 * - calls migrateConfig() on the retrieved entries and stores the result as `this.config`
	 *
	 * sets `this.#loaderror` if something goes wrong.
	 */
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

	/**
	 * Adds a new shortcut to the config.
	 * @param name shortcut's display name
	 * @param url shortcut's url
	 * @param category shortcut's category
	 * @returns { Promise<Result<Shortcut>> } `Promise` containing `Result` containing the new `Shortcut`
	 */
	async addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>> {
		return this.#serialize(() => this.#addShortcut(name, url, category));
	}

	async #addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>> {

		const id = crypto.randomUUID();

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
		return { id: 'foo', name: 'bar', url: 'https://example.com', category: 'misc', order: 1 };
	}

	/**
	 * Write a new config to storage and then update state. If any storage mutation fails, storage
	 * could be only partially written, and we don't update our state.
	 * - calls adapter.set and adapter.remove to update the config in storage
	 * if that succeeds:
	 * - updates this.#stored
	 * - updates this.#config
	 * @param next the config to persist
	 * @returns
	 */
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
}
