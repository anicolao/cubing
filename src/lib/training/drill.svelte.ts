import { onDestroy, untrack } from 'svelte'
import { satisfies, evidence, type Content } from '../book.ts'
import { uid } from '../ids.ts'
import { newReview, reviewTurn } from '../review.ts'
import { attempt, type Attempt, type Turn } from '../session.ts'
import { buildDeck, chooseProblem, timedTurn } from '../spaced.ts'

export function drill(
  initial: number,
  content: Content,
  read: () => { records: Attempt[]; paired: boolean; blocked: boolean; save: (a: Attempt) => void }
) {
  const algorithmSets = content.sets
  const input = $derived(read())
  const paired = $derived(input.paired)
  const blocked = $derived(input.blocked)
  let stage = $state(initial)
  let set = $derived(algorithmSets[stage])
  let deck = $derived(buildDeck(input.records, stage, set))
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
  function start() {
    run = uid()
    prepare()
  }
  function prepare(retry = false) {
    if (!retry) lesson = chooseProblem(deck)
    turns = []
    assisted = false
    motion = null
    review = newReview(item.start.slice())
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
    review = reviewTurn(review, item.moves, token, false)
    if (!satisfies(review.state, item.target ?? item.goal)) return
    const number = results.length + 1
    input.save(
      attempt({
        stage,
        lesson,
        physical: false,
        title: item.title,
        turns,
        start: item.start,
        learning: evidence(content.book, set.name, item, 'review', false, set.id),
        spaced: { run, number, assisted }
      })
    )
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
    phase,
    results,
    last,
    item,
    review,
    motion,
    turns,
    assisted,
    countdown
  })
  return {
    get display() {
      return display
    },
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
      phase = 'setup'
    }
  }
}
