import type { Result } from '../result';
import type { Shortcut } from '../config/schema';

/**
 * Shape the built-in shortcut commands need from a config store. Defined here,
 * at the point of consumption, so `core` doesn't depend on the Svelte-based
 * ConfigStore in apps/web, and tests can fake just this much.
 */
export interface ConfigStoreLike {
	addShortcut(name: string, url: string, category: string): Promise<Result<Shortcut>>;
	removeShortcut(name: string): Promise<Result<void>>;
	findShortcutByName(name: string): Shortcut | undefined;
}

export interface CommandContext {
	navigate(url: string): void;
	store: ConfigStoreLike;
}

export interface Command {
	prefix?: string;
	description: string;
	handler: (args: string, ctx: CommandContext) => Result<void> | Promise<Result<void>>;
}
