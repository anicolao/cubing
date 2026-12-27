<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { ChevronRight, RefreshCw } from '@lucide/svelte'
  import { native } from '../platform/native.ts'
  import type { CubeRadio } from '../platform/radio.svelte.ts'
  let { radio }: { radio: CubeRadio } = $props()
  const { state, detach, pair, discover, cancelScan } = $derived(radio)
  const moyu = (name: string) => /(^|\[)\s*MHC/i.test(name)
  const hasMoyu = $derived([...state.devices, ...state.remembered].some((d) => moyu(d.name)))
</script>

<p>
  {hasMoyu
    ? 'Monster Go, GAN iCarry, GAN i3 and original MoYu WeiLong AI'
    : 'Monster Go, GAN iCarry and GAN i3 · Gen 2 Bluetooth'}. Hold {facing().hold}. Keep that grip
  through the exercise.
</p>
{#if !native}<div class="note">
    Use the Cubing desktop app for Bluetooth. In this preview you can practise with the on-screen turns
    or keyboard.
  </div>
{:else if state.device}
  {#if moyu(state.device.name)}
    <p>
      MoYu reports turns only. Virtual practice works from any position. Confirm a solved cube before
      your first physical scramble.
    </p>
  {/if}
  <button class="primary" onclick={() => detach(false)}>Switch cube</button>
  <button class="outline" onclick={() => detach(true)}>
    Disconnect {state.device.name} and forget
  </button>
{:else}
  <p>
    Start a scan and turn your cube to wake it. Select it as soon as it appears. The app remembers your
    choice.
  </p>
  {#if state.problem}<p class="warning">{state.problem}</p>{/if}
  {#if state.busy}<p>{state.busy}</p>
    {#if state.busy.startsWith('Connecting')}<button class="outline" onclick={() => detach(false)}>
        Cancel connection
      </button>{/if}{:else}
    {#if state.scanning}<p role="status">Scanning for 15 seconds… Turn your cube now.</p>{/if}
    {#if hasMoyu}<p>Align all layers before connecting a MoYu. Look for MHC in its name.</p>{/if}
    {#each state.devices as d}<button class="row" onclick={() => pair(d)}>
        {moyu(d.name) ? 'MoYu · ' : ''}{d.name}
        <ChevronRight />
      </button>{/each}
    <details>
      <summary>Optional Bluetooth address</summary>
      <p>Only for GAN Gen 2 and Monster Go. Leave this blank for MoYu.</p>
      <input aria-label="Bluetooth address" placeholder="AA:BB:CC:DD:EE:FF" bind:value={state.address} />
    </details>
    {#if state.scanning}<button class="outline" onclick={cancelScan}>Stop scanning</button>{:else}
      {#each state.remembered as cube}
        <button class="outline" onclick={() => discover(cube)}>
          Reconnect {cube.name}
        </button>
      {/each}
      <button
        class="primary"
        title="Scan for GAN, Monster Go and MoYu WeiLong AI"
        onclick={() => discover()}
      >
        <RefreshCw size={16} /> Scan for cubes
      </button>{/if}
  {/if}{/if}
