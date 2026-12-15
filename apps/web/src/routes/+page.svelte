<script lang="ts">
	import { ConfigStore } from '$lib';
	import { LocalStorageAdapter, MemoryAdapter, type StorageAdapter } from '@namitab/core';
	import CommandLine from '$lib/components/CommandLine.svelte';
	import ShortcutList from '$lib/components/ShortcutList.svelte';

	const adapter: StorageAdapter = chooseStorageAdapter();

	const store = new ConfigStore(adapter);

	store.load();

	// stand-in for functionality I assume will become clear later.
	function chooseStorageAdapter(): StorageAdapter {
		if (window.location.href.includes('?storage=memory') && import.meta.env.DEV) {
			return new MemoryAdapter(true);
		}
		return new LocalStorageAdapter();
	}
</script>

{#if store.loadError}
	<p>Failed to load: {store.loadError}</p>
{/if}
<h1>Welcome to NamiTab</h1>
<CommandLine {store} />
<ShortcutList config={store.config} />
<p>Visit <a href="https://svelte.dev/docs/kit">svelte.dev/docs/kit</a> to read the documentation</p>
