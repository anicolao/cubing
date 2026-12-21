<script lang="ts">
  import { Check, Eye, Timer, Trophy, CircleCheck, EyeOff, Shuffle } from '@lucide/svelte'
  import { grades, variants, validBadgeGoal, type Grading, type Variant } from '../grading.ts'

  let {
    mode,
    allowed,
    goal,
    counts,
    choice = $bindable(),
    select,
    changeGoal
  }: {
    mode: Grading
    allowed: (mode: Grading) => boolean
    goal: number
    counts: Record<Variant, number>
    choice: Variant
    select: (mode: Grading) => void
    changeGoal: (n: number) => void
  } = $props()
  const choices = [
    { key: 'correctness', label: 'Correctness', icon: Check },
    { key: 'recognition', label: 'Recognition', icon: Eye },
    { key: 'execution', label: 'Execution', icon: Timer },
    { key: 'combined', label: 'Combined', icon: Trophy }
  ] as const
  const badges = [
    { key: 'masked', icon: EyeOff },
    { key: 'plain', icon: Eye },
    { key: 'shuffled', icon: Shuffle }
  ] as const
  const hints = {
    correctness: 'Use a listed solution without a hint. Take as long as you need.',
    recognition: 'Meet your target from reveal to first turn. Finish at your own speed.',
    execution: 'Study the case as long as you like. Meet your TPS target after alignment.',
    combined: 'Meet both personal goals on each correct attempt.'
  }
</script>

<div class="heading">
  <strong>Grading</strong>
  <label>
    Perfect sessions per badge
    <input
      type="number"
      min="1"
      max="100"
      value={goal}
      oninput={(e) => {
        const value = e.currentTarget.valueAsNumber
        if (validBadgeGoal(value)) changeGoal(value)
      }}
      onblur={(e) => (e.currentTarget.value = String(goal))}
    />
  </label>
</div>
<div class="modes" role="group" aria-label="Grading">
  {#each choices as { key, label, icon: Icon }}
    <button
      disabled={!allowed(key)}
      aria-label={grades[key]}
      aria-pressed={mode === key}
      onclick={() => select(key)}
    >
      <Icon size={17} />{label}
    </button>
  {/each}
</div>
<p>
  {hints[mode]}
  {mode === 'correctness' ? 'No times are graded.' : 'Wrong moves and hints count as misses.'}
</p>
<strong>Sticker badges</strong>
<div class="modes badges" role="group" aria-label={grades[mode] + ' badges'}>
  {#each badges as { key, icon: Icon }}
    {@const earned = counts[key] >= goal}
    <button
      aria-label={variants[key]}
      aria-pressed={choice === key}
      aria-describedby={'goal-' + key}
      title={counts[key] + ' of ' + goal + ' perfect sessions' + (earned ? ' · Badge earned' : '')}
      onclick={() => (choice = key)}
      class:earned
    >
      <span class="medal"><Icon size={18} strokeWidth={2.3} /></span>
      <span class="name">{variants[key]}</span>
      <small id={'goal-' + key}>
        {#if earned}<CircleCheck size={12} /> Earned{:else}{counts[key]} / {goal}{/if}
      </small>
    </button>
  {/each}
</div>
<p>
  Masked greys out unrelated stickers. Shuffled varies their colours on each deal. Your choice stays
  fixed for the session.
</p>

<style>
  .heading,
  label,
  small,
  .medal {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .heading {
    justify-content: space-between;
    flex-wrap: wrap;
    margin-top: 16px;
  }
  label,
  small {
    color: var(--muted);
    font-size: 12px;
    font-weight: 500;
  }
  input {
    width: 56px;
    border-radius: 7px;
    border: 1px solid #414c60;
    background: #101620;
    color: var(--text);
    padding: 6px;
    font-size: 14px;
    text-align: center;
  }
  .modes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    margin: 10px 0;
    container-type: inline-size;
  }
  .badges {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  button {
    flex-direction: column;
    padding: 9px 2px;
    font-size: 12px;
    gap: 6px;
    border: 1px solid var(--line);
    background: #101620;
    color: #c2cbda;
  }
  .name {
    margin: auto 0;
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  button:hover:not(:disabled) {
    border-color: #8996a8;
  }
  button[aria-pressed='true'] {
    color: var(--mint);
    background: #19312f;
    border-color: var(--mint);
  }
  .medal {
    justify-content: center;
    border-radius: 50%;
    width: 34px;
    height: 34px;
    border: 2px solid #596274;
    color: #a2adbe;
    background: #293141;
    margin-bottom: 2px;
  }
  .earned .medal {
    color: #583c07;
    border-color: #ffe7a1;
    background: linear-gradient(145deg, #ffeaab, #efac33);
    box-shadow: 0 2px 12px #eeb84830;
  }
  .earned small {
    color: #ffda7c;
    gap: 3px;
  }
  p {
    color: #bbc6d6;
    font-size: 13px;
    line-height: 1.55;
    margin: 10px 0;
  }
  @container (width < 372px) {
    button {
      font-size: clamp(10px, 3.1cqw, 12px);
    }
  }
  @media (max-width: 460px) {
    .modes:not(.badges) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .modes:not(.badges) button {
      flex-direction: row;
    }
  }
</style>
