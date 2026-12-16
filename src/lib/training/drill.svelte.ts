import { onDestroy, untrack } from 'svelte'
import { satisfies, evidence, trainingStart, type Content } from '../book.ts'
import { uid } from '../ids.ts'
import { newReview, reviewTurn } from '../review.ts'
import type { Recording } from '../platform/recording.ts'
import type { HistoryState } from '../platform/history.ts'
import { loadDeck } from '../platform/decks.ts'
import { type Turn } from '../session.ts'
import { answersFor, buildDeck, updateDeck, chooseProblem, timedTurn } from '../spaced.ts'

export function drill(
  initial: number,
  content: Content,
  read: () => { records: HistoryState; paired: boolean; blocked: boolean; journal: Recording }
) {
  const algorithmSets = content.sets
  const input = $derived(read())
  const paired = $derived(input.paired)
  const blocked = $derived(input.blocked)
  let stage = $state(initial)
  let set = $derived(algorithmSets[stage])
  let deck = $state.raw(buildDeck([], initial, algorithmSets[initial]))
  let more = $state(false),
    limit = $state(20),
    loading = $state(true),
    error = $state('')
  $effect(() => {
    const { owner, version } = input.records
    void version
    let current = true
    loading = true
    error = ''
    loadDeck(owner, set, limit, run)
      .then((value) => {
        if (!current) return
        if (!run || (value.stats.runs.get(run)?.length ?? 0) >= results.length) deck = value.stats
        more = value.more
        loading = false
      })
      .catch((e) => {
        if (current) error = String(e)
      })
    return () => {
      current = false
    }
  })
  let phase = $state<'setup' | 'countdown' | 'active' | 'solved' | 'paused' | 'report'>('setup')
  let run = $state('')
  let results = $derived(deck.runs.get(run) ?? [])
  let last = $derived(results.at(-1))
  let lesson = $state(0)
  let item = $derived(set.cases[lesson])
  // Follow all valid prefixes so switching to an alternative never prompts an undo.
  let paths = $state.raw([{ answer: [] as string[], review: newReview([]) }])
  const { review, answer } = $derived(
    paths.reduce((best, p) => (p.review.undo.length < best.review.undo.length ? p : best))
  )
  let motion = $state.raw<{ from: number[]; token: string } | null>(null)
  let turns = $state.raw<Turn[]>([])
  let assisted = $state(false)
  let countdown = $state(3)
  let revealed = 0,
    first = 0
  let timer: ReturnType<typeof setTimeout>
  let active = $derived(phase === 'countdown' || phase === 'active')
  function start() {
    if (loading) return
    run = uid()
    prepare()
  }
  function prepare(retry = false) {
    if (!retry) lesson = chooseProblem(deck)
    turns = []
    assisted = false
    motion = null
    const start = (retry ? review.start : trainingStart(item)).slice()
    paths = answersFor(item, start).map((answer) => ({ answer, review: newReview(start) }))
    countdown = set.countdown ?? 3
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
    input.journal.finish('reset')
    clearTimeout(timer)
    phase = results.length ? 'report' : 'setup'
  }
  function pause() {
    if (!active) return
    input.journal.finish('paused')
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
  onDestroy(() => {
    clearTimeout(timer)
    input.journal.finish('reset')
  })

  function turn(token: string, time: number) {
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
    paths = paths.map(({ answer, review }) => ({
      answer,
      review: reviewTurn(review, answer, token, false)
    }))
    const done = satisfies(review.state, item.target ?? item.goal)
    const number = results.length + 1
    const saved = input.journal.track(
      {
        stage,
        lesson,
        physical: false,
        title: item.title,
        turns,
        start: review.start,
        learning: evidence(content.book, set.name, item, 'review', false, set.id),
        spaced: { run, number, assisted }
      },
      done
    )
    if (!saved) return
    // Scheduling and the celebration reflect this turn immediately, even
    // when persisting the recording or receiving a cloud page takes longer.
    deck = updateDeck([saved], set, deck) ?? deck
    phase = 'solved'
    timer = setTimeout(() => {
      if (number === (set.size ?? 20)) showReport(run)
      else prepare()
    }, 1400)
  }

  const display = $derived({
    stage,
    set,
    deck,
    more,
    loading,
    error,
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
  })
  return {
    get display() {
      return display
    },
    older: () => (limit += 20),
    start,
    prepare,
    showReport,
    end,
    pause,
    turn,
    select(index: number) {
      stage = index
    },
    hint() {
      assisted = true
    },
    back() {
      run = ''
      phase = 'setup'
    }
  }
}
