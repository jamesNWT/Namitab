import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import type { StorageAdapter } from '@namitab/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigStore } from '$lib';
import CommandLine from './commandLine.svelte';

function emptyAdapter(): StorageAdapter {
	return {
		getAll: async () => ({}),
		set: async () => {},
		remove: async () => {},
		onChange: () => () => {}
	};
}

async function submit(text: string) {
	const input = screen.getByRole('textbox');
	await fireEvent.input(input, { target: { value: text } });
	await fireEvent.keyUp(input, { key: 'Enter' });
}

describe('CommandLine', () => {
	let store: ConfigStore;

	beforeEach(async () => {
		store = new ConfigStore(emptyAdapter());
		await store.load();
		render(CommandLine, { store });
	});

	it('dispatches the command and clears the input on success', async () => {
		await submit('-a gh https://github.com dev');

		await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
		expect(store.findShortcutByName('gh')).toMatchObject({
			url: 'https://github.com',
			category: 'dev'
		});
	});

	it('reports the error and keeps the input when the command fails', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});

		await submit('-r missing');

		await waitFor(() => expect(log).toHaveBeenCalledWith(expect.stringContaining('missing')));
		expect(screen.getByRole('textbox')).toHaveValue('-r missing');
		log.mockRestore();
	});

	it('does not dispatch until Enter is pressed', async () => {
		const input = screen.getByRole('textbox');
		await fireEvent.input(input, { target: { value: '-a gh https://github.com dev' } });
		await fireEvent.keyUp(input, { key: 'v' });

		expect(input).toHaveValue('-a gh https://github.com dev');
		expect(store.config.shortcuts).toEqual([]);
	});
});
