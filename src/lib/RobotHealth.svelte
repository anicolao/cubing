<script lang="ts">
  import { untrack } from 'svelte'
  import { ArrowLeft, Check, Minus, LockKeyhole } from '@lucide/svelte'
  import { claws, oneAxis } from './robotHealth.ts'
  let {
    name,
    enabled,
    signedIn,
    save,
    cancel
  }: {
    name: string
    enabled: string
    signedIn: boolean
    save: (value: string) => Promise<void>
    cancel: () => void
  } = $props()
  let draft = $state(untrack(() => enabled))
  let saving = $state(false)
  let error = $state('')
  async function commit() {
    saving = true
    error = ''
    try {
      await save(draft)
    } catch (e) {
      error = String(e)
    } finally {
      saving = false
    }
  }
  const motors = [
    ['L', 'Left'],
    ['R', 'Right'],
    ['F', 'Front'],
    ['B', 'Back'],
    ['D', 'Bottom'],
    ['U', 'Top']
  ]
  function toggle(f: string) {
    draft = [...claws].filter((m) => (m === f ? !draft.includes(m) : draft.includes(m))).join('')
  }
</script>

<section class="health">
  <div>
    <div class="eyebrow">{name} / Motor settings</div>
    <h2>Robot health</h2>
    <p>
      Choose the claws that can turn freely in both directions. Use the robot’s left and right as you
      face it, regardless of the cube colours.
    </p>
    <div class="summary"><strong>{draft.length} / 5</strong> claws enabled</div>
    <p>
      Disabled claws stay off during wake, mount checks, scrambles and undo. You’ll finish any remaining
      moves by hand.
    </p>
    {#if !draft}<p role="status">All scrambles will be manual. Wake the cubes by hand.</p>
    {:else if oneAxis(draft)}
      <p role="status">With one working axis, mount white up and green front.</p>
    {/if}
  </div>
  <div>
    {#each motors as [f, label]}
      <button
        type="button"
        class="motor"
        disabled={saving || f === 'U'}
        role="switch"
        aria-label={label + ' motor'}
        aria-checked={draft.includes(f)}
        onclick={() => toggle(f)}
      >
        <b>{f}</b>
        {label}
        <span>
          {#if f === 'U'}No claw <LockKeyhole size={15} />{:else if draft.includes(f)}Enabled <Check
              size={17}
            />{:else}Disabled <Minus size={17} />{/if}
        </span>
      </button>
    {/each}
    <div class="actions">
      <button class="link" disabled={saving} onclick={cancel}><ArrowLeft size={16} /> Cancel</button>
      <button class="primary" disabled={saving} onclick={commit}>
        {saving ? 'Saving…' : 'Save health'}
      </button>
    </div>
    {#if error}<p role="alert" class="warning">{error}</p>{/if}
    <small>
      {signedIn ? 'Syncs to your account' : 'Saved on this device'} for {name}. No motors will move.
    </small>
  </div>
</section>

<style>
  .health {
    display: grid;
    grid-template-columns: 1fr 1.1fr;
    border-radius: 18px;
    border: 1px solid var(--line);
    background: var(--panel);
    overflow: hidden;
  }
  .health > div {
    padding: clamp(18px, 4vw, 46px);
  }
  .health > div + div {
    background: #111925;
  }
  .summary {
    color: var(--mint);
    margin: 30px 0 12px;
    display: flex;
    align-items: baseline;
    gap: 10px;
  }
  strong {
    font: 600 32px var(--display);
  }
  .motor {
    width: 100%;
    display: flex;
    gap: 12px;
    justify-content: flex-start;
    padding: 10px 14px;
    background: #1a2230;
    border: 1px solid var(--line);
    margin-bottom: 8px;
  }
  .motor[aria-checked='true'] {
    background: #14312f;
    border-color: #28524d;
  }
  .motor span {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
  }
  .motor[aria-checked='true'] span {
    color: var(--mint);
  }
  .motor b {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    background: #0c1520;
    border-radius: 8px;
    font-family: var(--display);
  }
  .actions {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 22px;
  }
  small {
    display: block;
    color: var(--muted);
    margin-top: 14px;
  }
  @media (max-width: 760px) {
    .health {
      grid-template-columns: 1fr;
    }
    .summary {
      margin-top: 12px;
    }
  }
</style>
