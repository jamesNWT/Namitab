<script lang="ts">
	import type { ConfigStore } from "$lib";
    import { dispatchCommand, type CommandContext } from "@namitab/core";

    interface Props {
        store: ConfigStore
    }

    let { store }: Props = $props();

    let text = $state('');

    function onkeyup(event: KeyboardEvent) {
        if(event.key === "Enter") {
            const ctx: CommandContext = {navigate: (url:string) => console.log('navigate to: ' + url), store: store};
            const result = dispatchCommand(text, store.config, ctx);

            result.then((r) => {
                if (!r.ok) {
                    console.log('something went wrong: ' + r.error);
                    return;
                }
                text = '';
            });
        }
    }


</script>
<input type="text" bind:value={text} placeholder="something" {onkeyup}/>
