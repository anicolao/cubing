<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import { focusSet } from '../focus.ts'
  import TurnPad from '../ui/TurnPad.svelte'
  import { untrack } from 'svelte'
  import { ArrowLeft, ChevronRight, CircleCheck, Play, Sparkles, Zap } from '@lucide/svelte'
  import Badge from '../ui/Badge.svelte'
  import Cube from '../ui/Cube.svelte'
  import type { Recording } from '../platform/recording.ts'
  import GradePicker from './GradePicker.svelte'
  import {
    grades,
    variants,
    variantOf,
    type Variant,
    defaultBadgeGoal,
    gradingOf,
    timed,
    times,
    validBadgeGoal,
    type TrainingOptions
  } from '../grading.ts'
  import { drill } from './drill.svelte.ts'
  import type { HistoryState } from '../platform/history.ts'
  import { seconds } from '../session.ts'
  import type { Content } from '../book.ts'
  import { answersFor, listed, matchedAnswer, perfectSession, type Result } from '../spaced.ts'
  interface Props {
    training?: Record<string, TrainingOptions>
    configure: (id: string, options: TrainingOptions) => void
    initialShuffle: boolean
    content: Content
    records: HistoryState
    initial: number
    paired: boolean
    shared?: boolean
    blocked: boolean
    journal: Recording
  }
  let {
    training,
    configure,
    initialShuffle,
    content,
    records,
    initial,
    paired,
    shared = false,
    blocked,
    journal
  }: Props = $props()
  let choice = $state<Variant>(untrack(() => (initialShuffle ? 'shuffled' : 'plain')))
  const algorithmSets = $derived(content.sets)
  const session = drill(
    untrack(() => initial),
    untrack(() => content),
    () => ({
      records,
      grading: (id) => gradingOf(training?.[id]),
      setGrading: (id, grading) => configure(id, { ...training?.[id], grading }),
      variant: choice,
      paired: shared || paired,
      blocked,
      journal
    })
  )
  const { start, prepare, showReport, end, pause, back, hint } = session
  export const turn = session.turn
  export function active() {
    return phase === 'active' || phase === 'countdown'
  }
  const {
    stage,
    mode,
    variant,
    set,
    deck,
    loading,
    error,
    more,
    phase,
    results,
    last,
    item,
    review,
    answer,
    motion,
    turns,
    assisted,
    countdown
  } = $derived(session.display)
  const focus = $derived(
    variant === 'masked' ? focusSet(session.constraints, item.target?.test) : undefined
  )
  const freeFace = $derived(
    set.cases.every((c) => c.freeFace === set.cases[0].freeFace) ? set.cases[0].freeFace : undefined
  )
  const previous = $derived(algorithmSets[stage - 1])
  const additions = $derived(
    previous && previous.cards.every((id, i) => set.cards[i] === id)
      ? set.cases.slice(previous.cards.length)
      : []
  )
  const options = $derived(training?.[set.id])
  const goal = $derived(
    validBadgeGoal(options?.badgeGoal) ? options.badgeGoal : (set.badgeGoal ?? defaultBadgeGoal)
  )
  const selected = $derived(gradingOf(options))
  const grade = $derived(phase === 'report' ? gradingOf(results[0]?.attempt.spaced) : mode)
  const stickers = $derived(phase === 'report' ? variantOf(results[0]?.attempt.spaced) : variant)
  const credit = $derived(deck.perfect[grade][stickers])
  const recognition = $derived(timed(grade, 'recognition'))
  const execution = $derived(timed(grade, 'execution'))
  function timingLabel(sample?: Partial<Pick<Result, 'recognition' | 'execution'>>) {
    return times
      .filter((field) => timed(grade, field))
      .map((field) => seconds(sample?.[field]) + ' ' + field)
      .join(' · ')
  }
  const sessionSize = $derived(set.size ?? 20)
  const reportSize = $derived(results[0]?.attempt.spaced.size ?? sessionSize)
  const perfect = $derived(perfectSession(results, reportSize))
  const runs = $derived([...deck.runs.entries()].reverse())
  function outcome(r: Result) {
    if (r.failed) return r.attempt.spaced.assisted ? 'Assisted' : 'Wrong moves'
    if (gradingOf(r.attempt.spaced) === 'correctness') return 'Correct'
    if (r.slowRecognition) return r.slowExecution ? 'Both slow' : 'Slow recognition'
    return r.slowExecution ? 'Slow execution' : 'On pace'
  }
  const correct = $derived(results.filter((r) => !r.failed))
  const hasRecognition = $derived(deck.average?.recognition !== undefined)
  const hasExecution = $derived(deck.average?.execution !== undefined)
  const recognitionCount = $derived(deck.cards.reduce((n, c) => n + c.slowRecognition, 0))
  const executionCount = $derived(deck.cards.reduce((n, c) => n + c.slowExecution, 0))
  const mean = (field: 'recognition' | 'execution') =>
    correct.length ? correct.reduce((sum, r) => sum + r[field], 0) / correct.length : undefined
  const lastAttempt = (row: Result[]) =>
    new Date(row.at(-1)!.attempt.occurredAtMs!).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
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
        {#if hasRecognition}<span>Recognition <b>{seconds(deck.average?.recognition)}</b></span>{/if}
        {#if hasExecution}<span>Execution <b>{seconds(deck.average?.execution)}</b></span>{/if}
        <span>Failures <b>{deck.cards.reduce((n, c) => n + c.failures, 0)}</b></span>
      </div>
      <div class="breakdown">
        {#if hasRecognition}<span>Slow recognition <b>{recognitionCount}</b></span>{/if}
        {#if hasExecution}<span>Slow execution <b>{executionCount}</b></span>{/if}
      </div>
      <div class="grid header">
        <span>Case</span><span>Failed</span>{#if hasRecognition}<span>
            Recognize
          </span>{/if}{#if hasExecution}<span>Execute</span>{/if}
      </div>
      {#each deck.cards as card, i}
        <details>
          <summary class="grid">
            <strong>{facing().cue(set.cases[i].title)}</strong>
            <span class:error={card.failures > 0}>{card.failures}/{card.count}</span>
            {#if hasRecognition}<span>{seconds(card.average?.recognition)}</span>{/if}
            {#if hasExecution}<span>{seconds(card.average?.execution)}</span>{/if}
          </summary>
          <div class="detail">
            {#if hasRecognition}Slow recognition · {card.slowRecognition}
              <br />{/if}{#if hasExecution}Slow execution · {card.slowExecution}{/if}
            <p>
              {listed(set.cases[i])
                .map((m) => m.join(' '))
                .join(' or ')}
            </p>
          </div>
        </details>
      {/each}
      {#if hasRecognition || hasExecution}<p>
          Only graded times from correct attempts update the averages. Each new time carries 20% of the
          weight. Expand a case for slow counts.
        </p>{/if}
    {:else}
      <p>Each case starts fresh. The first correct attempt for each timed skill sets its pace.</p>
      {#each set.cases as c}
        <details>
          <summary>{facing().cue(c.title)}</summary>
          <div class="detail">
            {listed(c)
              .map((m) => m.join(' '))
              .join(' or ')}
          </div>
        </details>
      {/each}
    {/if}
  </section>
{/snippet}

{#if phase === 'setup'}
  {#if error}<p role="alert">{error}</p>{/if}
  {#if algorithmSets.length > 6}
    <label class="set-picker">
      Algorithm set
      <select
        class="full-select"
        value={stage}
        onchange={(e) => session.select(Number(e.currentTarget.value))}
      >
        {#each algorithmSets as s, i}
          <option value={i}>
            {s.name} · {s.cases.length}
            {s.cases.length === 1 ? 'case' : 'cases'}
          </option>
        {/each}
      </select>
    </label>
  {:else}
    <div class="sets" role="group" aria-label="Algorithm set">
      {#each algorithmSets as s, i}
        <button style:--accent={s.color} aria-pressed={stage === i} onclick={() => session.select(i)}>
          {#if content.triggers.some((t) => t.steps[0].lesson.id === s.cards[0])}<Zap
              size={32}
            />{:else}<Badge
              target={content.book.method.id === 'cfop' ? undefined : s.cases[0].target}
              stage={Math.max(
                0,
                content.courses.findIndex((c) => c.includes(s.cases[0]))
              )}
            />{/if}
          <span>
            <strong>{s.name}</strong><small>
              {s.cases.length}
              {s.cases.length === 1 ? 'case' : 'cases'}
            </small>
          </span>
        </button>
      {/each}
    </div>
  {/if}
  <div class="columns">
    <div>
      <section class="panel">
        <div class="eyebrow">Virtual cube · {sessionSize} problems</div>
        <h2>Recognize the case</h2>
        {#if additions.length}
          <p>
            Review {previous.cards.length}
            {previous.cards.length === 1 ? 'case' : 'cases'} from <b>{previous.name}</b> plus
            <b>{additions.map((c) => facing().cue(c.title)).join(' and ')}</b>.
          </p>
        {/if}
        <p>
          {#if freeFace}
            Turn <b>{freeFace}</b> as many times as you need to line up the case, then perform a listed
            solution.
            {#if set.cases.every((c) => c.flexibleInsert)}
              Any U turns inside the final three-move insert count if they solve the pair.
            {/if}
          {:else if set.cases.some((c) => c.freeFace || c.alternatives?.length)}
            Perform any listed solution.{#if set.cases.some((c) => c.freeFace)}
              Adjust the free face first if needed.{/if}
          {:else}
            Wait for the countdown, then perform the algorithm from the lesson.
          {/if} Keep {facing().hold}.
        </p>
        <GradePicker
          mode={selected}
          {goal}
          counts={deck.perfect[selected]}
          bind:choice
          select={(grading) => configure(set.id, { ...options, grading })}
          changeGoal={(badgeGoal) => configure(set.id, { ...options, badgeGoal })}
        />
        <button class="primary" disabled={blocked || loading} onclick={start}>
          <Play size={16} /> Start {sessionSize} problems
        </button>
        {#if paired}<p>U changes set · F changes grading · R starts</p>{/if}
      </section>
      {#if runs.length}
        <section class="panel history">
          <h3>Past sessions</h3>
          {#each runs as [id, row]}
            <button onclick={() => showReport(id)}>
              <span>
                {lastAttempt(row)}<small>
                  {row.length} / {row[0].attempt.spaced.size ?? sessionSize} problems · {grades[
                    gradingOf(row[0].attempt.spaced)
                  ]} · {variants[variantOf(row[0].attempt.spaced)]}
                </small>
              </span>
              {#if perfectSession(row, row[0].attempt.spaced.size ?? sessionSize)}<span class="gold">
                  Perfect
                </span>{:else}{row.filter((r) => !r.failed).length} correct{/if}
              <ChevronRight size={15} />
            </button>
          {/each}
          {#if more}<button onclick={session.older}>Show older sessions</button>{/if}
        </section>
      {/if}
    </div>
    {@render stats()}
  </div>
{:else if phase === 'report'}
  <div class="barline casebar">
    <button class="outline" onclick={back}><ArrowLeft size={16} /> Choose set</button>
    <button class="primary" disabled={blocked || loading} onclick={start}>
      Train again {paired ? '· R' : ''}
    </button>
  </div>
  <div class="columns">
    <section class="panel">
      <div class="eyebrow">Session review · {results.length} / {reportSize}</div>
      <h2>{set.name}</h2>
      <div class="grade" class:gold={perfect}>
        <span>{grades[grade]} · {variants[stickers]}{perfect ? ' · Perfect session' : ''}</span>
        <span>
          {credit >= goal ? 'Badge earned' : 'Badge progress'} · {credit} / {goal}
        </span>
      </div>
      <div class="metrics">
        <span>Correct <b>{correct.length} / {results.length}</b></span>
        {#if recognition}<span>Recognition <b>{seconds(mean('recognition'))}</b></span>{/if}
        {#if execution}<span>Execution <b>{seconds(mean('execution'))}</b></span>{/if}
      </div>
      <div class="breakdown">
        <span>Failures <b class="error">{results.length - correct.length}</b></span>
        {#if recognition}<span>
            Slow recognition <b>{correct.filter((r) => r.slowRecognition).length}</b>
          </span>{/if}
        {#if execution}<span>
            Slow execution <b>{correct.filter((r) => r.slowExecution).length}</b>
          </span>{/if}
      </div>
      <p>
        {#if recognition || execution}Session means use correct attempts. Each graded time is compared
          with the set average before that problem.{:else}Only correct, unassisted solutions count.{/if} Expand
        a row to compare moves.
      </p>
      <div class="grid header">
        <span>Problem</span>{#if recognition}<span>Recognize</span>{/if}{#if execution}<span>
            Execute
          </span>{/if}
      </div>
      {#each results as r}
        {@const problem = set.cases[r.attempt.lesson]}
        {@const accepted = matchedAnswer(problem, r.attempt.start, r.attempt.turns)}
        <details>
          <summary class="grid">
            <strong>
              {r.attempt.spaced.number} · {facing().cue(r.attempt.title)}
              <small class:error={r.failed} class:slow={r.slowRecognition || r.slowExecution}>
                {outcome(r)}
              </small>
            </strong>
            {#if recognition}<span class:slow={r.slowRecognition}>{seconds(r.recognition)}</span>{/if}
            {#if execution}<span class:slow={r.slowExecution}>{seconds(r.execution)}</span>{/if}
          </summary>
          <div class="detail">
            <b>Expected</b>
            {(accepted ?? answersFor(problem, r.attempt.start)[0]).join(' ')}<br />
            <b>Yours</b>
            {r.attempt.turns.map((t) => t.token).join(' ')}
            {#if recognition || execution}
              <p>Prior pace · {timingLabel(r.prior)}</p>
            {/if}
          </div>
        </details>
      {/each}
    </section>
    {@render stats()}
  </div>
{:else}
  <section class="panel exercise">
    <div class="barline casebar">
      <div>
        <div class="eyebrow">{set.name}{mode !== 'combined' ? ' · ' + grades[mode] : ''}</div>
        <h2>Problem {results.length + Number(phase !== 'solved')} of {sessionSize}</h2>
      </div>
      <small>{variants[variant]}</small>
      <button class="outline" onclick={end}>End session</button>
    </div>
    <div
      style:grid-template-columns={'repeat(' + sessionSize + ',1fr)'}
      class="track"
      aria-hidden="true"
    >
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
          <div class="celebrate casebar"><Sparkles /><CircleCheck size={60} /><Sparkles /></div>
          <h2>Solved!</h2>
          <strong>
            {facing().cue(item.title)} ·
            <span class:error={last.failed} class:slow={last.slowRecognition || last.slowExecution}>
              {outcome(last)}
            </span>
          </strong>
          {#if recognition || execution}<p>{timingLabel(last)}</p>{/if}
        </div>
      {:else if phase === 'active'}
        <Cube state={review.state} {motion} {focus} />
      {/if}
    </div>
    {#if phase === 'active'}
      <div class="helper casebar">
        {#if assisted || review.undo.length}
          <span role="status" class:error={review.undo.length > 0}>
            {#if review.undo.length}Undo with <b>{review.undo.at(-1)}</b>
            {:else}{facing().cue(item.title)} · Next
              <b>{review.half || answer[review.cursor]}</b>{/if}
          </span>
        {:else}
          <span>{turns.length ? turns.map((t) => t.token).join(' ') : 'Find the algorithm'}</span>
        {/if}
        {#if !assisted}<button class="outline" onclick={hint}> Hint · counts as failure </button>{/if}
      </div>
      {#if !paired}
        <TurnPad rows {turn} />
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
  .track {
    display: grid;
    gap: 12px;
  }
  .set-picker {
    display: grid;
    gap: 6px;
    margin-bottom: 20px;
  }
  .sets {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    margin-bottom: 20px;
  }
  .sets button {
    padding: 14px;
    border-radius: 14px;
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
  .history button span:first-child {
    margin-right: auto;
  }
  .barline,
  .helper,
  .celebrate {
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
  .grade {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    color: var(--mint);
    margin-bottom: 12px;
    font-weight: 600;
    gap: 4px;
    font-size: 13px;
  }
  .gold {
    color: #ffda7c;
  }
  .grid:not(:has(> :nth-child(3))) {
    grid-template-columns: minmax(0, 1fr) 80px;
  }
  .metrics:has(> :only-child) {
    grid-template-columns: 1fr;
  }
  .metrics:has(> :nth-child(2):last-child) {
    grid-template-columns: 1fr 1fr;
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
  @media (max-width: 1150px) {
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
  @media (max-width: 1000px) {
    .columns {
      grid-template-columns: 100%;
    }
    .sets {
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
  }
  @media (max-width: 590px) {
    .exercise .barline {
      flex-wrap: wrap;
      row-gap: 4px;
    }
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
