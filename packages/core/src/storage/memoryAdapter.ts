import { defaultConfig, toStorageEntries } from '../config';
import { ChangeListener, StorageAdapter } from './types';

// for testing environments when we want disposable, throwaway storage.
export class MemoryAdapter implements StorageAdapter {
	#storage: Map<string, unknown> = new Map<string, unknown>();
	#listeners = new Set<ChangeListener>();

	constructor(useStartingEntries?: boolean) {
		if (useStartingEntries) {
			const startingEntries = toStorageEntries(startingConfig);
			Object.keys(startingEntries).forEach((k) => {
				this.#storage.set(k, startingEntries[k]);
			});
		}
	}

	async getAll(): Promise<Record<string, unknown>> {
		// Clone on the way in and out so callers can't mutate stored values by reference, matching
		// adapters that serialize (e.g. LocalStorageAdapter via JSON).
		return structuredClone(Object.fromEntries(this.#storage));
	}

	async set(entries: Record<string, unknown>): Promise<void> {
		Object.keys(entries).forEach((k) => {
			this.#storage.set(k, structuredClone(entries[k]));
		});
		this.emit(entries, []);
	}

	async remove(keys: string[]): Promise<void> {
		keys.forEach((k) => {
			this.#storage.delete(k);
		});
		this.emit({}, keys);
	}

	onChange(cb: ChangeListener): () => void {
		this.#listeners.add(cb);
		return () => this.#listeners.delete(cb);
	}

	private emit(changed: Record<string, unknown>, removed: string[]): void {
		for (const listener of this.#listeners) {
			listener(changed, removed);
		}
	}
}

const startingConfig = {
	...defaultConfig,
	shortcuts: [
		{
			id: 'b3eb1fe71b6704d2f658fac32aecdcaa',
			order: 1,
			name: 'gh',
			url: 'https://github.com',
			category: 'dev'
		},
		{
			id: '90c8b466668c0c14eb4707942ea308aa',
			order: 2,
			name: 'yt',
			url: 'https://www.youtube.com',
			category: 'personal'
		}
	]
};
