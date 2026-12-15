export interface StorageAdapter {
	getAll(): Promise<Record<string, unknown>>;
	set(entries: Record<string, unknown>): Promise<void>;
	remove(keys: string[]): Promise<void>;
	onChange(cb: (changed: Record<string, unknown>, removed: string[]) => void): () => void;
}

export type ChangeListener = (changed: Record<string, unknown>, removed: string[]) => void; // TODO: should this be exported as a type from core?
