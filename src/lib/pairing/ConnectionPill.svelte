<script lang="ts">
  import { Bluetooth } from '@lucide/svelte'
  import type { CubeRadio } from '../platform/radio.svelte.ts'
  let { state, robotOpen, open }: { state: CubeRadio['state']; robotOpen: boolean; open: () => void } =
    $props()
  const { device, lastTurn, busy, scanning, quietScan, activity } = $derived(state)
  let signalHelp = $derived(
    'Blue indicates cube data. Mint indicates a turn.' +
      (lastTurn ? ' Last turn received: ' + lastTurn.token : ' No turns received yet.')
  )
</script>

<button
  class="pair"
  disabled={robotOpen}
  class:connected={device}
  onclick={open}
  title={device ? signalHelp : undefined}
>
  <Bluetooth size={17} />{device?.name ??
    (busy
      ? 'Connecting…'
      : scanning && !quietScan
        ? 'Scanning…'
        : robotOpen
          ? 'Robot session'
          : 'Connect cube')}
  {#if device}
    <span class="signal" aria-hidden="true">
      <span class="light">
        {#key activity}<span class="data-light"></span>{/key}
        {#if lastTurn}
          {#key lastTurn}<span class="turn-light"></span>{/key}
        {/if}
      </span>
      <span class="last-turn">{lastTurn?.token ?? '–'}</span>
    </span>
  {/if}
</button>
