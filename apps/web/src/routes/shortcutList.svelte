<script lang="ts">
	import type { Config } from "@namitab/core";

    interface Props {
        config: Config
    }

    let {config: config}: Props = $props();

</script>

{#each config.shortcuts as sc (sc.name)}
    <li>{sc.category}: {sc.name}</li>
{/each}