import type { Config, Shortcut } from './schema';
import type { Result } from '../result';
import { migrateConfig } from './migrate';

export function addShortcut(
	config: Config,
	info: { name: string; url: string; category: string },
	id: string
): Result<Config> {
	const maxOrder = config.shortcuts.reduce((max, sc) => Math.max(max, sc.order), 0);

	const shortcut: Shortcut = {
		id,
		name: info.name,
		url: info.url,
		category: info.category,
		order: maxOrder + 1
	};

	return migrateConfig({ ...config, shortcuts: [...config.shortcuts, shortcut] });
}

export function removeShortcut(config: Config, name: string): Result<Config> {
	const newShortcuts = config.shortcuts.filter((sc) => sc.name !== name);

	if (newShortcuts.length === config.shortcuts.length) {
		return { ok: false, error: `no shortcut with name ${name} in config to remove` };
	}

	return migrateConfig({ ...config, shortcuts: newShortcuts });
}
