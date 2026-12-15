import { describe, it, expect, beforeEach } from 'vitest';
import { fromStorageEntries, migrateConfig } from '../config';
import { MemoryAdapter } from './memoryAdapter';

describe('MemoryAdapter', () => {
	let adapter: MemoryAdapter;

	beforeEach(() => {
		adapter = new MemoryAdapter();
	});

	it('starts empty by default', async () => {
		expect(await adapter.getAll()).toEqual({});
	});

	it('round-trips values through set and getAll', async () => {
		await adapter.set({ 'shortcut:1': { name: 'foo' } });
		expect(await adapter.getAll()).toEqual({ 'shortcut:1': { name: 'foo' } });
	});

	it('overwrites an existing key on set', async () => {
		await adapter.set({ a: 1 });
		await adapter.set({ a: 2 });
		expect(await adapter.getAll()).toEqual({ a: 2 });
	});

	it('omits removed keys from getAll', async () => {
		await adapter.set({ a: 1, b: 2 });
		await adapter.remove(['a']);
		expect(await adapter.getAll()).toEqual({ b: 2 });
	});

	it('is unaffected by mutating a value after it was set', async () => {
		const value = { name: 'foo' };
		await adapter.set({ a: value });
		value.name = 'bar';
		expect(await adapter.getAll()).toEqual({ a: { name: 'foo' } });
	});

	it('is unaffected by mutating a value returned from getAll', async () => {
		await adapter.set({ a: { name: 'foo' } });
		const all = (await adapter.getAll()) as { a: { name: string } };
		all.a.name = 'bar';
		expect(await adapter.getAll()).toEqual({ a: { name: 'foo' } });
	});

	it('does not share storage between instances', async () => {
		await adapter.set({ a: 1 });
		expect(await new MemoryAdapter().getAll()).toEqual({});
	});

	it('fires onChange synchronously on set', async () => {
		let received: [Record<string, unknown>, string[]] | undefined;
		adapter.onChange((changed, removed) => {
			received = [changed, removed];
		});
		await adapter.set({ a: 1 });
		expect(received).toEqual([{ a: 1 }, []]);
	});

	it('fires onChange synchronously on remove', async () => {
		await adapter.set({ a: 1 });
		let received: [Record<string, unknown>, string[]] | undefined;
		adapter.onChange((changed, removed) => {
			received = [changed, removed];
		});
		await adapter.remove(['a']);
		expect(received).toEqual([{}, ['a']]);
	});

	it('notifies every subscribed listener', async () => {
		let calls = 0;
		adapter.onChange(() => calls++);
		adapter.onChange(() => calls++);
		await adapter.set({ a: 1 });
		expect(calls).toBe(2);
	});

	it('stops firing callbacks after unsubscribe', async () => {
		let calls = 0;
		const unsubscribe = adapter.onChange(() => {
			calls++;
		});
		await adapter.set({ a: 1 });
		unsubscribe();
		await adapter.set({ a: 2 });
		expect(calls).toBe(1);
	});

	describe('with starting entries', () => {
		it('reassembles into a valid config', async () => {
			const seeded = new MemoryAdapter(true);
			const result = migrateConfig(fromStorageEntries(await seeded.getAll()));
			expect(result.ok).toBe(true);
		});

		it('includes at least one shortcut', async () => {
			const seeded = new MemoryAdapter(true);
			const keys = Object.keys(await seeded.getAll());
			expect(keys.some((k) => k.startsWith('shortcut:'))).toBe(true);
		});
	});
});
