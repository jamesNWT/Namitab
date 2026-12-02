import { describe, it, expect, vi, assert } from 'vitest';
import { dispatchCommand } from './registry';
import { defaultConfig } from '../config/defaults';
import type { ConfigStoreLike, CommandContext } from './types';
import type { Shortcut } from '../config/schema';

function createContext(overrides: Partial<ConfigStoreLike> = {}): {
	ctx: CommandContext;
	navigate: ReturnType<typeof vi.fn>;
} {
	const navigate = vi.fn();
	const store: ConfigStoreLike = {
		addShortcut: vi.fn<ConfigStoreLike['addShortcut']>(async () => ({
			ok: true,
			value: {} as Shortcut
		})),
		removeShortcut: vi.fn<ConfigStoreLike['removeShortcut']>(async () => ({
			ok: true,
			value: undefined
		})),
		findShortcutByName: vi.fn(() => undefined),
		...overrides
	};
	return { ctx: { navigate, store }, navigate };
}

describe('dispatchCommand', () => {
	it('navigates to the DuckDuckGo URL for -d', async () => {
		const { ctx, navigate } = createContext();
		const result = await dispatchCommand('-d cats', defaultConfig, ctx);
		expect(result.ok).toBe(true);
		expect(navigate).toHaveBeenCalledWith('https://duckduckgo.com/?q=cats');
	});

	it('navigates via the default search engine for a bare query', async () => {
		const { ctx, navigate } = createContext();
		const result = await dispatchCommand('cats', defaultConfig, ctx);
		expect(result.ok).toBe(true);
		expect(navigate).toHaveBeenCalledWith('https://www.google.com/search?q=cats');
	});

	it('returns ok:false for -a with missing args without calling the store', async () => {
		const { ctx } = createContext();
		const result = await dispatchCommand('-a', defaultConfig, ctx);
		expect(result.ok).toBe(false);
		expect(ctx.store.addShortcut).not.toHaveBeenCalled();
	});

	it('calls addShortcut with parsed positional args for -a', async () => {
		const { ctx } = createContext();
		await dispatchCommand('-a foo https://example.com misc', defaultConfig, ctx);
		expect(ctx.store.addShortcut).toHaveBeenCalledWith('foo', 'https://example.com', 'misc');
	});

	it('navigates to a known shortcut for -s', async () => {
		const shortcut: Shortcut = {
			id: '1',
			name: 'foo',
			url: 'https://foo.example',
			category: 'x',
			order: 0
		};
		const { ctx, navigate } = createContext({ findShortcutByName: vi.fn(() => shortcut) });
		const result = await dispatchCommand('-s foo', defaultConfig, ctx);
		expect(result.ok).toBe(true);
		expect(navigate).toHaveBeenCalledWith('https://foo.example');
	});

	it('returns a clean ok:false for -s on an unknown shortcut, without throwing', async () => {
		const { ctx } = createContext();
		const result = await dispatchCommand('-s missing', defaultConfig, ctx);
		expect(result.ok).toBe(false);
	});

	it('returns ok:false for an unknown prefix', async () => {
		const { ctx } = createContext();
		const result = await dispatchCommand('-z whatever', defaultConfig, ctx);
		expect(result.ok).toBe(false);
	});

	it('propagates a store error for -a', async () => {
		const addShortcut = vi.fn<ConfigStoreLike['addShortcut']>(async () => ({
			ok: false,
			error: 'duplicate'
		}));
		const { ctx } = createContext({ addShortcut });
		const result = await dispatchCommand('-a foo https://example.com misc', defaultConfig, ctx);
		assert.isFalse(result.ok);
		expect(result.error).toBe('duplicate');
	});

	it('propagates a store error for -r', async () => {
		const removeShortcut = vi.fn<ConfigStoreLike['removeShortcut']>(async () => ({
			ok: false,
			error: 'key not found'
		}));
		const { ctx } = createContext({ removeShortcut });
		const result = await dispatchCommand('-r foo', defaultConfig, ctx);
		assert.isFalse(result.ok);
		expect(result.error).toBe('key not found');
	});

	it("returns ok: false when -r is called with no name, and doesn't call the store", async () => {
		const { ctx } = createContext();
		const result = await dispatchCommand('-r', defaultConfig, ctx);
		assert.isFalse(result.ok);
		expect(result.error).toContain('usage: -r name');

		// also check trailing whitespace
		const result2 = await dispatchCommand('-r   \t ', defaultConfig, ctx);
		assert.isFalse(result2.ok);
		expect(result2.error).toContain('usage: -r name');

		expect(ctx.store.removeShortcut).not.toHaveBeenCalled();
	});

	it('calls removeShortcut with -r foo', async () => {
		const { ctx } = createContext();
		await dispatchCommand('-r foo', defaultConfig, ctx);
		expect(ctx.store.removeShortcut).toHaveBeenCalledWith('foo');
	});
});
