<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { ArrowLeft, ChevronRight, CircleCheck, Play, Sparkles, Zap } from '@lucide/svelte'
  import Badge from './Badge.svelte'
  import Cube from './Cube.svelte'
  import { faces, reached } from './cube.ts'
  import { uid } from './native.ts'
  import { newReview, reviewTurn } from './review.ts'
  import type { Attempt, Turn } from './session.ts'
  import {
    algorithmSets,
    buildDeck,
    chooseProblem,
    sessionSize,
    timedTurn,
    type Result
  } from './spaced.ts'

  let {
    records,
    initial,
    paired,
    blocked,
    save
  }: {
    records: Attempt[]
    initial: number
    paired: boolean
    blocked: boolean
    save: (a: Attempt) => void
  } = $props()
  let stage = $state(untrack(() => initial))
  let set = $derived(algorithmSets[stage])
  let deck = $derived(buildDeck(records, stage))
  let runs = $derived([...deck.runs.entries()].reverse())
  let phase = $state<'setup' | 'countdown' | 'active' | 'solved' | 'paused' | 'report'>('setup')
  let run = $state('')
  let results = $derived(deck.runs.get(run) ?? [])
  let last = $derived(results.at(-1))
  let lesson = $state(0)
  let item = $derived(set.cases[lesson])
  let review = $state.raw(newReview([]))
  let motion = $state.raw<{ from: number[]; token: string } | null>(null)
  let turns = $state.raw<Turn[]>([])
  let assisted = $state(false)
  let countdown = $state(3)
  let revealed = 0,
    first = 0
  let timer: ReturnType<typeof setTimeout>
  let active = $derived(phase === 'countdown' || phase === 'active')
  const seconds = (ms?: number) => (ms === undefined ? '—' : (ms / 1000).toFixed(2) + ' s')
  const outcome = (r: Result) =>
    r.failed
      ? r.attempt.spaced.assisted
        ? 'Assisted'
        : 'Wrong moves'
      : r.slowRecognition && r.slowExecution
        ? 'Both slow'
        : r.slowRecognition
          ? 'Slow recognition'
          : r.slowExecution
            ? 'Slow execution'
            : 'On pace'
  const correct = $derived(results.filter((r) => !r.failed))
  const recognitionCount = $derived(deck.cards.reduce((n, c) => n + c.slowRecognition, 0))
  const executionCount = $derived(deck.cards.reduce((n, c) => n + c.slowExecution, 0))
  const mean = (field: 'recognition' | 'execution') =>
    correct.length ? correct.reduce((sum, r) => sum + r[field], 0) / correct.length : undefined
  const lastAttempt = (row: Result[]) =>
    new Date(row.at(-1)!.attempt.occurredAtMs!).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    })

  function start() {
    run = uid()
    prepare()
  }
  function prepare(retry = false) {
    if (!retry) lesson = chooseProblem(deck)
    turns = []
    assisted = false
    motion = null
    review = newReview(item.start)
    countdown = 3
    phase = document.hidden ? 'paused' : 'countdown'
    if (phase === 'paused') return
    function tick() {
      if (--countdown) timer = setTimeout(tick, 1000)
      else {
        phase = 'active'
        revealed = performance.now()
      }
    }
    timer = setTimeout(tick, 1000)
  }
  function showReport(id: string) {
    clearTimeout(timer)
    run = id
    phase = 'report'
  }
  function end() {
    clearTimeout(timer)
    phase = results.length ? 'report' : 'setup'
  }
  function pause() {
    if (!active) return
    clearTimeout(timer)
    phase = 'paused'
  }
  $effect(() => {
    if (blocked) pause()
  })
  $effect(() => {
    // A change of input source invalidates the current timing.
    void paired
    untrack(pause)
  })
  onDestroy(() => clearTimeout(timer))

  export function turn(token: string, time: number) {
    if (blocked) return
    if (paired && phase === 'paused' && token === 'R') return prepare(true)
    if (paired && (phase === 'setup' || phase === 'report')) {
      if (token === 'R') start()
      if (phase === 'setup' && token === 'U') stage = (stage + 1) % algorithmSets.length
      return
    }
    if (phase !== 'active') return
    const now = performance.now()
    if (!turns.length) first = time
    turns = [...turns, timedTurn(token, time, first, turns[0]?.time ?? Math.round(now - revealed))]
    motion = { from: review.state, token }
    review = reviewTurn(review, item.moves, token, false)
    if (!reached(review.state, item.goal)) return
    const number = results.length + 1
    save({
      id: uid(),
      occurredAtMs: Date.now(),
      stage,
      lesson,
      physical: false,
      title: item.title,
      turns,
      start: item.start,
      spaced: { run, number, assisted }
    })
    phase = 'solved'
    timer = setTimeout(() => {
      if (number === sessionSize) showReport(run)
      else prepare()
    }, 1400)
  }
</script>

<svelte:document
  onvisibilitychange={() => {
    if (document.hidden) pause()
  }}
/>

{#snippet stats()}
  <section class="panel">
    <div class="eyebrow">All sessions · {deck.count} {deck.count === 1 ? 'problem' : 'problems'}</div>
    <h2>{set.name}</h2>
    {#if deck.count}
      <div class="metrics">
        <span>Recognition <b>{seconds(deck.average?.recognition)}</b></span>
        <span>Execution <b>{seconds(deck.average?.execution)}</b></span>
        <span>Failures <b>{deck.cards.reduce((n, c) => n + c.failures, 0)}</b></span>
      </div>
      <div class="breakdown">
        <span>Slow recognition <b>{recognitionCount}</b></span>
        <span>Slow execution <b>{executionCount}</b></span>
      </div>
      <div class="grid header">
        <span>Case</span><span>Failed</span><span>Recognize</span><span>Execute</span>
      </div>
      {#each deck.cards as card, i}
        <details>
          <summary class="grid">
            <strong>{set.cases[i].title}</strong>
            <span class:error={card.failures > 0}>{card.failures}/{card.count}</span>
            <span>{seconds(card.average?.recognition)}</span>
            <span>{seconds(card.average?.execution)}</span>
          </summary>
          <div class="detail">
            Slow recognition · {card.slowRecognition} <br />Slow execution · {card.slowExecution}
            <p>{set.cases[i].moves.join(' ')}</p>
          </div>
        </details>
      {/each}
      <p>
        Times are exponential moving averages of correct attempts. Each new result carries 20% of the
        weight. Expand a case for slow counts.
      </p>
    {:else}
      <p>Each case starts fresh. Your first correct solve sets the pace for this set.</p>
      {#each set.cases as c}
        <details>
          <summary>{c.title}</summary>
          <div class="detail">{c.moves.join(' ')}</div>
        </details>
      {/each}
    {/if}
  </section>
{/snippet}

{#if phase === 'setup'}
  <div class="sets" role="group" aria-label="Algorithm set">
    {#each algorithmSets as s, i}
      <button style:--accent={s.color} aria-pressed={stage === i} onclick={() => (stage = i)}>
        {#if i === 4}<Zap size={32} />{:else}<Badge stage={i} />{/if}
        <span><strong>{s.name}</strong><small>{s.cases.length} cases</small></span>
      </button>
    {/each}
  </div>
  <div class="columns">
    <div>
      <section class="panel">
        <div class="eyebrow">Virtual cube · 20 problems</div>
        <h2>Recognize the case</h2>
        <p>
          Wait for the countdown, then perform the algorithm from the lesson. Keep yellow up and green in
          front.
        </p>
        <p>
          <b>Recognition</b> runs until your first turn. <b>Execution</b> runs from your first turn to your
          last.
        </p>
        <p>
          Wrong moves and hints count as failures. Those cases return first, followed by cases where
          either time was slower than your set average.
        </p>
        <button class="primary" disabled={blocked} onclick={start}>
          <Play size={16} /> Start 20 problems
        </button>
        {#if paired}<p>U changes set · R starts</p>{/if}
      </section>
      {#if runs.length}
        <section class="panel history">
          <h3>Past sessions</h3>
          {#each runs as [id, row]}
            <button onclick={() => showReport(id)}>
              <span>{lastAttempt(row)}<small>{row.length} / {sessionSize} problems</small></span>
              {row.filter((r) => !r.failed).length} correct <ChevronRight size={15} />
            </button>
          {/each}
        </section>
      {/if}
    </div>
    {@render stats()}
  </div>
{:else if phase === 'report'}
  <div class="barline">
    <button class="outline" onclick={() => (phase = 'setup')}><ArrowLeft size={16} /> Choose set</button>
    <button class="primary" disabled={blocked} onclick={start}>Train again {paired ? '· R' : ''}</button>
  </div>
  <div class="columns">
    <section class="panel">
      <div class="eyebrow">Session review · {results.length} / {sessionSize}</div>
      <h2>{set.name}</h2>
      <div class="metrics">
        <span>Correct <b>{correct.length} / {results.length}</b></span>
        <span>Recognition <b>{seconds(mean('recognition'))}</b></span>
        <span>Execution <b>{seconds(mean('execution'))}</b></span>
      </div>
      <div class="breakdown">
        <span>Failures <b class="error">{results.length - correct.length}</b></span>
        <span>Slow recognition <b>{correct.filter((r) => r.slowRecognition).length}</b></span>
        <span>Slow execution <b>{correct.filter((r) => r.slowExecution).length}</b></span>
      </div>
      <p>
        Session means use correct attempts. Each time is compared with the set average before that
        problem. Expand a row to compare moves.
      </p>
      <div class="grid header"><span>Problem</span><span>Recognize</span><span>Execute</span></div>
      {#each results as r}
        <details>
          <summary class="grid">
            <strong>
              {r.attempt.spaced.number} · {r.attempt.title}
              <small class:error={r.failed} class:slow={r.slowRecognition || r.slowExecution}>
                {outcome(r)}
              </small>
            </strong>
            <span class:slow={r.slowRecognition}>{seconds(r.recognition)}</span>
            <span class:slow={r.slowExecution}>{seconds(r.execution)}</span>
          </summary>
          <div class="detail">
            <b>Expected</b>
            {set.cases[r.attempt.lesson].moves.join(' ')}<br />
            <b>Yours</b>
            {r.attempt.turns.map((t) => t.token).join(' ')}
            <p>
              Prior pace · {seconds(r.prior?.recognition)} recognition · {seconds(r.prior?.execution)} execution
            </p>
          </div>
        </details>
      {/each}
    </section>
    {@render stats()}
  </div>
{:else}
  <section class="panel exercise">
    <div class="barline">
      <div>
        <div class="eyebrow">{set.name}</div>
        <h2>Problem {results.length + Number(phase !== 'solved')} of {sessionSize}</h2>
      </div>
      <button class="outline" onclick={end}>End session</button>
    </div>
    <div class="track" aria-hidden="true">
      {#each Array(sessionSize) as _, i}
        {@const r = results[i]}
        <i class:done={r} class:missed={r?.failed} class:late={r?.slowExecution || r?.slowRecognition}
        ></i>
      {/each}
    </div>
    <div class="arena">
      {#if phase === 'countdown'}
        <div role="status" class="center">
          <div class="eyebrow">Get ready</div>
          {#key countdown}<strong class="number">{countdown}</strong>{/key}
        </div>
      {:else if phase === 'paused'}
        <div class="center" role="status">
          <h2>Session paused</h2>
          <p>Completed problems are saved. Restart this case with a fresh countdown.</p>
          <button class="primary" disabled={blocked} onclick={() => prepare(true)}>
            Restart problem{paired ? ' · R' : ''}
          </button>
        </div>
      {:else if phase === 'solved' && last}
        <div role="status" class="center">
          <div class="celebrate"><Sparkles /><CircleCheck size={60} /><Sparkles /></div>
          <h2>Solved!</h2>
          <strong>
            {item.title} ·
            <span class:error={last.failed} class:slow={last.slowRecognition || last.slowExecution}>
              {outcome(last)}
            </span>
          </strong>
          <p>{seconds(last.recognition)} recognition · {seconds(last.execution)} execution</p>
        </div>
      {:else if phase === 'active'}
        <Cube state={review.state} {motion} />
      {/if}
    </div>
    {#if phase === 'active'}
      <div class="helper">
        {#if assisted || review.undo.length}
          <span role="status" class:error={review.undo.length > 0}>
            {#if review.undo.length}Undo with <b>{review.undo.at(-1)}</b>
            {:else}{item.title} · Next <b>{review.half || item.moves[review.cursor]}</b>{/if}
          </span>
        {:else}
          <span>{turns.length ? turns.map((t) => t.token).join(' ') : 'Find the algorithm'}</span>
        {/if}
        {#if !assisted}<button class="outline" onclick={() => (assisted = true)}>
            Hint · counts as failure
          </button>{/if}
      </div>
      {#if !paired}
        <div class="keys">
          {#each ['', "'"] as suffix}
            {#each faces as face}
              <button onclick={() => turn(face + suffix, performance.now())}>{face + suffix}</button>
            {/each}
          {/each}
        </div>
        <p class="key-note">Face keys turn clockwise · Shift reverses direction</p>
      {/if}
    {/if}
  </section>
{/if}

<style>
  .sets,
  .columns,
  .metrics,
  .grid,
  .track,
  .keys {
    display: grid;
    gap: 12px;
  }
  .sets {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    margin-bottom: 20px;
  }
  .sets button {
    padding: 14px;
    justify-content: start;
    color: var(--accent);
    text-align: left;
    background: #141a25;
    border: 1px solid var(--line);
    border-radius: 14px;
  }
  .sets button:hover,
  .sets button[aria-pressed='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, #121a22);
  }
  .sets strong {
    color: var(--text);
    font: 600 18px var(--display);
    letter-spacing: -0.03em;
  }
  .sets :global(svg) {
    width: 40px;
    height: 40px;
  }
  small {
    display: block;
    color: var(--muted);
    font-weight: 500;
    font-size: 12px;
    margin-top: 4px;
  }
  .columns {
    grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
    align-items: start;
    gap: 20px;
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 18px;
    padding: 26px;
    font-variant-numeric: tabular-nums;
  }
  .panel + .panel {
    margin-top: 16px;
  }
  .columns > .panel {
    margin-top: 0;
  }
  h2 {
    margin: 9px 0 16px;
  }
  p,
  .detail {
    color: #bbc6d6;
    line-height: 1.6;
    margin: 12px 0;
  }
  p b,
  .detail b {
    color: var(--text);
  }
  .panel .primary {
    margin-top: 8px;
    width: 100%;
  }
  .history button {
    width: 100%;
    text-align: left;
    font-size: 13px;
    padding: 14px 0;
    border-bottom: 1px solid var(--line);
  }
  .history button span {
    margin-right: auto;
  }
  .barline,
  .helper,
  .celebrate {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .barline {
    margin-bottom: 16px;
  }
  .metrics {
    grid-template-columns: repeat(3, 1fr);
    background: #101620;
    border-radius: 12px;
    padding: 16px;
    font-size: 12px;
    color: var(--muted);
  }
  .metrics b {
    display: block;
    color: var(--text);
    font: 600 22px var(--display);
    margin-top: 4px;
  }
  .breakdown {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin-top: 14px;
    color: #bbc6d6;
    font-size: 12px;
  }
  .breakdown b:not(.error) {
    color: #ffd675;
  }
  .grid {
    grid-template-columns: minmax(0, 1fr) 86px 76px;
    align-items: center;
    font-size: 13px;
  }
  .grid:has(> :nth-child(4)) {
    grid-template-columns: minmax(0, 1fr) 50px 78px 67px;
  }
  .grid > span:not(:first-child) {
    text-align: right;
  }
  .header {
    color: var(--muted);
    font-size: 12px;
    margin: 20px 0 8px;
  }
  details {
    border-top: 1px solid var(--line);
  }
  summary {
    cursor: pointer;
    padding: 13px 0;
  }
  summary::marker,
  summary:hover,
  .celebrate,
  .grid small {
    color: var(--mint);
  }
  .grid strong {
    font-weight: 550;
    overflow-wrap: anywhere;
  }
  .detail {
    margin-top: 0;
    background: #101620;
    border-radius: 8px;
    padding: 12px;
    font-size: 13px;
    overflow-wrap: anywhere;
  }
  .detail p {
    margin-bottom: 0;
  }
  .error,
  .grid small.error {
    color: #ff9687;
  }
  .slow,
  .grid small.slow {
    color: #ffd675;
  }
  .barline h2 {
    margin: 4px 0 0;
    font-size: 23px;
  }
  .track {
    grid-template-columns: repeat(20, 1fr);
    gap: 5px;
  }
  i {
    height: 5px;
    background: #39455b;
    border-radius: 3px;
  }
  .done {
    background: var(--mint);
  }
  .missed {
    background: #ff9687;
  }
  .late {
    background: #ffd675;
  }
  .arena {
    margin: 16px 0;
    display: grid;
    place-items: center;
    height: clamp(250px, 42dvh, 490px);
    background:
      radial-gradient(ellipse, #23354a88, transparent 68%),
      radial-gradient(circle, #35415780 0.85px, transparent 1px) 0 0/20px 20px,
      #111824;
    border-radius: 14px;
  }
  .arena :global(svg[data-state]) {
    min-height: 0;
    max-height: 100%;
  }
  .center {
    text-align: center;
    padding: 14px;
  }
  .center h2 {
    font-size: 38px;
  }
  .number {
    display: block;
    font: 700 112px var(--display);
  }
  .celebrate {
    justify-content: center;
  }
  .celebrate :global(svg:first-child) {
    transform: rotate(-18deg);
  }
  .helper {
    justify-content: center;
    min-height: 44px;
    flex-wrap: wrap;
  }
  .helper span {
    overflow-wrap: anywhere;
  }
  .keys {
    margin: 10px auto 0;
    max-width: 380px;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
  }
  .keys button {
    background: #232e41;
    border: 1px solid #344056;
    height: 36px;
  }
  .keys button:hover {
    background: #374764;
  }
  .key-note {
    text-align: center;
    font-size: 12px;
    margin: 8px 0 0;
  }
  @media (prefers-reduced-motion: no-preference) {
    .number,
    .celebrate {
      animation: pop 0.32s ease-out;
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.75);
      opacity: 0.25;
    }
    70% {
      transform: scale(1.05);
    }
  }
  @media (max-width: 1000px) {
    .sets button {
      padding: 12px 9px;
    }
    .sets strong {
      font-size: 15px;
    }
    .sets :global(svg) {
      width: 26px;
      height: 26px;
    }
    .panel {
      padding: 16px;
    }
    .columns {
      gap: 12px;
    }
  }
  @media (max-width: 900px) {
    .columns {
      grid-template-columns: 100%;
    }
    .sets {
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
  }
  @media (max-width: 590px) {
    .sets {
      grid-template-columns: repeat(2, 1fr);
    }
    .panel {
      padding: 13px;
    }
    .grid {
      font-size: 12px;
      grid-template-columns: minmax(0, 1fr) 68px 58px;
      gap: 6px;
    }
    .grid:has(> :nth-child(4)) {
      grid-template-columns: minmax(0, 1fr) 38px 63px 54px;
    }
    .header {
      font-size: 11px;
    }
    .metrics {
      padding: 11px;
      gap: 6px;
      font-size: 11px;
    }
    .metrics b {
      font-size: 17px;
    }
    .arena {
      height: clamp(215px, 33dvh, 320px);
    }
    .barline h2 {
      font-size: 18px;
    }
    .barline button {
      padding: 10px;
      font-size: 12px;
    }
    .track {
      gap: 3px;
    }
    .helper {
      font-size: 12px;
    }
  }
</style>
