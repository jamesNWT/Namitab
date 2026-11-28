import { describe, it, expect, assert } from 'vitest';
import { defaultConfig } from './defaults';
import { addShortcut, removeShortcut } from './mutations';
import type { Config } from './schema';
import { Shortcut } from './schema';

const exampleShortcutA = {
	id: 'a',
	name: 'gh',
	url: 'https://github.com',
	category: 'dev',
	order: 1
};

const exampleShortcutB = {
    id: 'b',
    name: 'yt',
    url: 'https://www.youtube.com',
    category: 'personal',
    order: 99
}

const exampleConfig: Config = {
	...defaultConfig,
	shortcuts: [exampleShortcutA]
};

const exampleInfo = { name: 'gh', url: 'https://github.com', category: 'dev' };

describe('addShortcut', () => {
	it('Does not mutate the passed-in config object', () => {
		const snapshot = structuredClone(defaultConfig);
		addShortcut(defaultConfig, exampleInfo, 'abc');

		expect(snapshot).toEqual(defaultConfig);
	});

	it('Adds a new shortcut to the config', () => {
		const res = addShortcut(defaultConfig, exampleInfo, 'abc');
		assert.isTrue(res.ok);
		expect(res.value.shortcuts.length).toEqual(1);
		expect(res.value.shortcuts[0].id).toEqual('abc');
		expect(res.value.shortcuts[0].name).toEqual('gh');
		expect(res.value.shortcuts[0].url).toEqual('https://github.com');
		expect(res.value.shortcuts[0].order).toEqual(1);
	});

	it('Returns an informative result when a shortcut with an existing name tries to be added', () => {
		const res = addShortcut(
			exampleConfig,
			{ name: exampleShortcutA.name, url: 'https://www.google.com', category: 'anything' },
			'anything'
		);
		assert.isFalse(res.ok);
		expect(res.error).toContain('shortcut names must be unique');
	});

    it('adds a new shortcut with order (max existing order)+1 even if there are gaps', () => {
        const twoShortcutConfig = {...exampleConfig, shortcuts: [...exampleConfig.shortcuts, exampleShortcutB]};
        const newName = 'claude';

        const res = addShortcut(
            twoShortcutConfig,
            { name: newName, url: 'https://claude.ai/new', category: 'dev'},
            'c'
        );


        assert.isTrue(res.ok);

        expect(res.value.shortcuts.length).toEqual(3);

        const newShortcut = res.value.shortcuts.find(sc => sc.name == newName);

        assert.isDefined(newShortcut);

        expect(newShortcut.order).toEqual(100);


    });
});

describe('removeShortcut', () => {
    it('Does not mutate the passed-in config object', () => {
        const snapshot = structuredClone(exampleConfig);
        removeShortcut(exampleConfig, 'gh');
        expect(snapshot).toEqual(exampleConfig);
    });

    it('Removes the shortcut with the given name', () => {
        const res = removeShortcut(exampleConfig, 'gh');
        assert.isTrue(res.ok);
        expect(res.value.shortcuts.length).toEqual(0);
    })

    it('Returns an informative result when a name that doesn\'t exist is specified', () => {
        const badName = 'something';
        const res = removeShortcut(exampleConfig, badName);
        assert.isFalse(res.ok);
        expect(res.error).toContain(`no shortcut with name ${badName}`);
    })
})
