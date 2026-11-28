import type { Config } from './schema';
import type { Result } from './../result';
import type { Shortcut } from './schema';
import { migrateConfig } from './migrate';

export function addShortcut(
	config: Config,
	info: { name: string; url: string; category: string },
	id: string
): Result<Config> {
	const maxOrder = config.shortcuts.reduce(
		(prevMax, current) => {
			return prevMax && prevMax.order > current.order ? prevMax : current;
		},
		{ order: 0 }
	).order;

	const shortcut: Shortcut = {
		id: id,
		name: info.name,
		url: info.url,
		category: info.category,
		order: maxOrder + 1
	};

	return migrateConfig({ ...config, shortcuts: [...config.shortcuts, shortcut] });
}

export function removeShortcut(config: Config, name: string): Result<Config> {
	const priorLen = config.shortcuts.length;

	const newShortcuts = config.shortcuts.filter((sc) => sc.name !== name);

	if (priorLen == newShortcuts.length) {
		return { ok: false, error: `no shortcut with name ${name} in config to remove` };
	}

	return migrateConfig({...config, shortcuts: newShortcuts});
}
