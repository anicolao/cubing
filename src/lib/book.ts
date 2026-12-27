import {
  insertionClips,
  isF2L,
  recognitionFocus,
  everything,
  suggestedFocus,
  paint,
  algorithmMask
} from './focus.ts'
import { partial, union } from './facelets.ts'
import type { Algorithm } from './algorithms.ts'
import {
  apply,
  inverse,
  inverseTurn,
  move,
  reached,
  goalTests,
  stickers,
  pieces,
  type Goal
} from './cube.ts'
import { mask as goalMask, matches, readMethod, type Method, type Stage } from './method.ts'
import { uid } from './ids.ts'

export const goals: Record<Goal, string> = {
  cross: 'White cross',
  pair: 'First two layers',
  edges: 'Yellow cross',
  orient: 'Yellow face',
  corners: 'Aligned corners',
  solve: 'Solved cube'
}
export const maxAlternatives = 88
export type Step = {
  id: string
  title: string
  tip: string
  moves: string[]
  goal: Goal | 'stage' | 'mask'
  stage?: number
  guide?: string
  group?: string
  setup?: string[]
  freeFace?: string
  flexibleInsert?: boolean
  // Shortest F2L solution in face turns after free U alignment.
  optimalMoves?: number
  showYPrime?: boolean
  finish?: string[]
  alternatives?: string[][]
  sources?: (Algorithm | null)[]
  focus?: string
  review?: string
  requires?: string
  optional?: boolean
  grade?: 'solve' | 'follow' | 'exact' | 'unaided'
  count?: number
  route?: { scramble: string; cross: string; clips: { at: number; length: number; added: boolean }[] }
}
export type Chapter = { id: string; title: string; color: string; guide: string; steps: Step[] }
export type ReviewSet = {
  id: string
  name: string
  color: string
  cards: string[]
  size?: number
  countdown?: number
  badgeGoal?: number
}
export type Book = {
  schema: 1
  id: string
  version: string
  title: string
  credits?: string
  origin?: string
  chapters: Chapter[]
  method: Method
  sets: ReviewSet[]
  triggers: {
    title: string
    cases: number
    steps: { cue: string; label: string; ref?: string; step?: Step }[]
  }[]
}
export type Lesson = Omit<Step, 'goal'> & {
  start: number[]
  goal: Goal
  target?: Stage
  rotated?: boolean
}

// A regrip changes the demonstration, never the setup or the list of graded answers.
export const offersYPrime = (step: Step) =>
  step.showYPrime ?? (step.goal === 'pair' && step.freeFace === 'U')

export function demonstrations(step: Step) {
  const answers = listed(step).map((moves, index) => ({
    moves, index, rotated: false
  }))
  if (!offersYPrime(step)) return answers
  const rotated = answers
    .filter(({ moves }) => moves.some((m) => m[0] === 'F') && moves.every((m) => 'FU'.includes(m[0])))
    .map((answer) => ({ ...answer, rotated: true }))
  // Preferences are demonstration indices. Append newly automatic views after the
  // original answers. Explicitly enabled views already occupy the adjacent slots.
  const demos = [...answers, ...rotated]
  return step.showYPrime ? demos.sort((a, b) => a.index - b.index) : demos
}

// A saved choice identifies a demonstration, including its grip. Menu positions
// can change when a new course edition promotes or inserts a route.
export function remapPreferences(from: Book, to: Book, choices: Record<string, number>) {
  const before = new Map(from.chapters.flatMap(ch => ch.steps).map(s => [s.id, s]))
  const next: Record<string, number> = {}
  for (const step of to.chapters.flatMap(ch => ch.steps)) {
    const old = before.get(step.id)
    if (!old || !Object.hasOwn(choices, step.id)) continue
    const selected = demonstrations(old)[choices[step.id]]
    if (!selected) continue
    const index = demonstrations(step).findIndex(d =>
      d.rotated === selected.rotated && d.moves.join(' ') === selected.moves.join(' ')
    )
    if (index >= 0) next[step.id] = index
  }
  return next
}
export type Deck = ReviewSet & { cases: Lesson[]; course: string }
// Index course moves without saving copies into the learner's private library.
// A case's custom setup and goal stay with the lesson, not the move sequence.
export function courseAlgorithms(book: Book) {
  const rows: Algorithm[] = []
  function add(step: Step, chapter: string) {
    for (const [index, moves] of listed(step).entries()) {
      const source = step.sources?.[index]
      const suffix = index ? ' · Alternative ' + index : ''
      const focus = step.focus ?? source?.focus
      rows.push({
        id: ['course', book.id, book.version, step.id, index].join(':'),
        title: step.title.slice(0, 120 - suffix.length) + suffix,
        category: (step.goal === 'pair' ? 'F2L' : chapter).slice(0, 48),
        notation: moves.join(' '),
        credit: [book.title, chapter, source?.title, source?.credit]
          .filter(Boolean)
          .join(' · ')
          .slice(0, 240),
        ...(focus ? { focus } : {})
      })
    }
  }
  for (const chapter of book.chapters) for (const step of chapter.steps) add(step, chapter.title)
  for (const trigger of book.triggers)
    for (const { step } of trigger.steps) if (step) add(step, 'Triggers')
  return rows
}

export function occurrences(moves: string[], pattern: string[]) {
  return moves.flatMap((_, i) => (pattern.every((m, j) => moves[i + j] === m) ? [i] : []))
}
export function tokens(value: string) {
  return value
    .trim()
    .replace(/[’′]/g, "'")
    .split(/\s+|(?=[URFDLB])/)
    .filter(Boolean)
}
export function startingMoves(step: Step) {
  if (step.route) return tokens(step.route.scramble + ' ' + step.route.cross)
  if (step.setup) return step.setup
  return [...(step.finish ?? []), ...inverse(step.moves)]
}
export const adjustments = (face?: string) => (face ? ['', face, face + '2', face + "'"] : [''])

export function freeOpening(lesson: Pick<Step, 'route' | 'freeFace' | 'moves'>) {
  if (lesson.route || !lesson.freeFace) return 0
  let n = 0
  while (lesson.moves[n]?.[0] === lesson.freeFace) n++
  return n
}

export function endsInInsert(moves: string[]) {
  const open = moves.at(-3)
  return (
    (open === 'R' || open === "F'") && moves.at(-2)?.[0] === 'U' && moves.at(-1) === inverseTurn(open)
  )
}

export function listed(step: Step) {
  return [step.moves, ...(step.alternatives ?? [])]
}

// The cube sends two identical quarter turns for a half turn. Count them
// once even when a lesson writes them separately at a trigger boundary.
export function countedMoves(moves: string[], freeFace?: string) {
  let i = 0
  while (i < moves.length && moves[i][0] === freeFace) i++
  let count = 0
  while (i < moves.length) {
    const t = moves[i++]
    if (!t.endsWith('2') && moves[i] === t) i++
    count++
  }
  return count
}

export function withinSpacedLimit(step: Step, moves: string[]) {
  if (step.optimalMoves === undefined) return true
  const allowance = moves.every((t) => 'RU'.includes(t[0])) ? 3 : 2
  return countedMoves(moves, step.freeFace) <= step.optimalMoves + allowance
}

export function spacedRoutes(step: Step) {
  const routes = listed(step).filter((m) => withinSpacedLimit(step, m))
  // Keep a preferred route when eligible. Otherwise hint with the shortest.
  if (routes[0] !== step.moves)
    routes.sort((a, b) => countedMoves(a, step.freeFace) - countedMoves(b, step.freeFace))
  return routes
}

// Identify a learned F2L position in any U alignment. Ignore only the
// last-layer pieces, so a disturbed cross or another open slot cannot match.
export function pairCheckpoints(lesson: Lesson, courses: Lesson[][]) {
  if (lesson.goal !== 'pair' || lesson.freeFace !== 'U') return []
  const key = (state: number[]) =>
    state.map((v, i) => (pieces[i].some((j) => state[j] === 0) ? '-' : v)).join('')
  const earlier = new Map<string, Lesson>()
  for (const c of courses.flat()) {
    if (c === lesson) break
    if (c.goal === 'pair' && c.freeFace === 'U') earlier.set(key(c.start), c)
  }
  let state = lesson.start
  return lesson.moves.flatMap((turn, i) => {
    state = move(state, turn)
    if (turn[0] === 'U' || i === lesson.moves.length - 1) return []
    let angle = state
    for (let j = 0; j < 4; j++) {
      const known = earlier.get(key(angle))
      if (known) return [{ at: i + 1, lesson: known }]
      angle = move(angle, 'U')
    }
    return []
  })
}

// Keep the authored start as the skill identity. Only a timed attempt gets a new position.
export function trainingStart(lesson: Lesson, random = Math.random, background?: number[]) {
  const choices = adjustments(lesson.freeFace)
    .map((turn) => (turn ? move(lesson.start, turn) : lesson.start))
    .filter((state) => !satisfies(state, lesson.target ?? lesson.goal))
  const start = lesson.freeFace
    ? (choices[Math.floor(random() * choices.length)] ?? lesson.start)
    : lesson.start
  if (!background) return start
  const mixed = paint(start, background)
  const done = (s: number[]) => satisfies(s, lesson.target ?? lesson.goal)
  // A custom setup or an alternative may put a different piece in a
  // target slot. Never deal a variation that invalidates a listed answer.
  for (const moves of listed(lesson)) {
    let state = mixed
    for (const token of movesFrom(lesson, start, moves)) {
      if (done(state)) return start
      if (token.endsWith('2') && [token[0], token[0] + "'"].some((t) => done(move(state, t))))
        return start
      state = move(state, token)
    }
    if (!done(state)) return start
  }
  return mixed
}

export function adjustedMoves(moves: string[], turn: string) {
  if (!turn) return moves
  if (moves[0]?.[0] !== turn[0]) return [inverseTurn(turn), ...moves]
  const options = adjustments(turn[0])
  const first = options[(options.indexOf(moves[0]) - options.indexOf(turn) + 4) % 4]
  return first ? [first, ...moves.slice(1)] : moves.slice(1)
}

// The saved stickers also identify the adjustment after reload or cloud restore.
export function movesFrom(lesson: Lesson, start: number[], moves = lesson.moves) {
  if (!lesson.freeFace || start === lesson.start) return moves
  const turn = adjustments(lesson.freeFace).find((t) =>
    (t ? move(lesson.start, t) : lesson.start).every((v, i) => start[i] === v)
  )
  // A shuffled attempt stores the actual colours. Recover a valid
  // alignment from its goal instead of comparing the irrelevant stickers.
  const alignment =
    turn ??
    adjustments(lesson.freeFace).find((t) =>
      satisfies(apply(adjustedMoves(moves, t), start), lesson.target ?? lesson.goal)
    )
  return adjustedMoves(moves, alignment ?? '')
}

export function solution(step: Step, index: number, moves: string[], source?: Algorithm) {
  if (index === 0) step.moves = moves
  else {
    const variants = [...(step.alternatives ?? [])]
    variants[index - 1] = moves
    step.alternatives = variants
  }
  if (source || step.sources) {
    const sources = [...(step.sources ?? [])]
    while (sources.length <= index) sources.push(null)
    sources[index] = source ? { ...source } : null
    if (sources.some(Boolean)) step.sources = sources
    else delete step.sources
  }
}
export function lessonClips(s: Step, index = 0) {
  return !index && !s.focus && s.route && s.goal === 'pair'
    ? insertionClips(startingMoves(s), s.moves, s.route.clips)
    : []
}
export function f2lLesson(s: Step, method: Method) {
  return isF2L(s.goal, s.stage === undefined ? undefined : method.stages[s.stage])
}
export function defaultDisplay(s: Step, method: Method) {
  const target = s.stage === undefined ? undefined : method.stages[s.stage]
  const group = recognitionFocus(s.goal, target)
  return s.goal === 'mask' ||
    s.focus ||
    s.sources?.[0] ||
    isF2L(s.goal, target) ||
    (target && !target.test && partial(target.mask)) ||
    (group && group !== everything)
    ? 'masked'
    : 'original'
}
export function lessonFocus(s: Step, method: Method, index = 0, clips = lessonClips(s, index)) {
  if (clips.length) return clips[0].mask
  if (s.goal === 'mask') index = 0
  const a = s.sources?.[index]
  if (s.focus) return s.focus
  // Personal masks are explicit. System defaults depend on the destination
  // course, including edited stages and the position of a custom setup.
  if (a?.focus && !a.id.startsWith('sys-')) return a.focus
  const moves = index ? s.alternatives![index - 1] : s.moves
  return suggestedFocus(moves, (s.goal === 'solve' || s.goal === 'mask') && a ? a.category : s.goal, {
    setup: startingMoves(s),
    method,
    stage: s.stage,
    source: a ?? undefined,
    title: a?.title
  })
}
export function lessonConstraints(step: Step & { target?: Stage }, method: Method, focus: string) {
  if (step.goal === 'mask') {
    const source = step.sources?.[0]
    return algorithmMask(focus, source?.category, source?.title)
  }
  const stage = step.target ?? (step.stage === undefined ? undefined : method.stages[step.stage])
  const target = stage?.mask ?? (step.goal === 'stage' ? focus : goalMask(goalTests[step.goal]))
  return union(focus, target)
}
export function materialize(step: Step, method: Method): Lesson {
  const start = apply(startingMoves(step))
  if (step.goal === 'mask') {
    const focus = lessonFocus(step, method)
    return {
      ...step,
      start,
      focus,
      goal: 'solve',
      target: { name: 'Selected facelets', mask: lessonConstraints(step, method, focus), auf: false }
    }
  }
  if (step.goal === 'stage' || step.stage !== undefined) {
    const target = method.stages[step.stage!]
    if (!target) throw Error('Choose a method stage.')
    return { ...step, start, goal: step.goal === 'stage' ? 'solve' : step.goal, target }
  }
  return { ...step, goal: step.goal, start }
}
export function satisfies(state: number[], goal: Goal | Stage) {
  return typeof goal === 'string' ? reached(state, goal) : matches(state, goal)
}
export function checkStep(step: Step, method: Method) {
  const lesson = materialize(step, method)
  const goal = lesson.target ?? lesson.goal
  const name = typeof goal === 'string' ? goals[goal] : goal.name
  const test = (state: number[]) => satisfies(state, goal)
  if (test(lesson.start))
    throw Error('The start already meets the goal “' + name + '”. Change the scramble or goal.')
  for (const [index, moves] of listed(step).entries()) {
    const label = index ? 'Alternative ' + index : 'Solution'
    let state = lesson.start
    for (const [i, m] of moves.entries()) {
      if (test(state))
        throw Error(label + ' reaches “' + name + '” after move ' + i + ', before the last move.')
      if (m.endsWith('2') && [m[0], m[0] + "'"].some((t) => test(move(state, t))))
        throw Error(label + ' reaches “' + name + '” halfway through move ' + (i + 1) + ' (' + m + ').')
      state = move(state, m)
    }
    if (!test(state)) {
      const missing = stickers.filter(
        ({ face, pos }, i) =>
          state[i] !== face &&
          (typeof goal === 'string' ? goalTests[goal](pos, face) : goal.mask[i] === '1')
      ).length
      const why =
        typeof goal !== 'string' && (goal.auf || goal.test)
          ? 'Check the stage target.'
          : missing + ' target stickers are out of place.'
      throw Error(label + ' does not reach “' + name + '” after move ' + moves.length + '. ' + why)
    }
  }
  if (!spacedRoutes(step).length)
    throw Error('Choose at least one demonstration within the Spaced move limit.')
  return lesson
}
export function resolve(book: Book, preferences: Record<string, number> = {}) {
  const lookup = new Map<string, Lesson>()
  function add(step: Step) {
    const lesson = materialize(step, book.method)
    const demo = demonstrations(step)[preferences[step.id] ?? 0]
    if (demo?.rotated) lesson.rotated = true
    const index = demo?.index ?? 0
    const alternative = step.alternatives?.[index - 1]
    if (alternative) {
      lesson.focus = lessonFocus(step, book.method, index)
      // Changing the demonstrated solution must never change the case setup.
      lesson.setup = startingMoves(step)
      // Keep the original available to the trainer when another demonstration is selected.
      lesson.alternatives = [step.moves, ...step.alternatives!.filter((m) => m !== alternative)]
      lesson.moves = alternative
    }
    lookup.set(step.id, lesson)
    return lesson
  }
  const stages = book.chapters
  const courses = stages.map((c) => c.steps.map(add))
  const triggers = book.triggers.map((t) => {
    const lessons = t.steps.map((s) => (s.step ? add(s.step) : lookup.get(s.ref!)!))
    const first = lessons[0]
    const moves = first.moves
    // The standalone drill shares the library's trigger context. Referenced
    // lessons and subsequent examples keep their own stage and mask.
    if (
      t.steps[0].step &&
      first.goal === 'solve' &&
      !first.target &&
      !first.focus &&
      !first.sources?.[0]
    )
      first.focus = suggestedFocus(moves, 'Triggers', { setup: startingMoves(first) })
    return {
      ...t,
      moves,
      steps: t.steps.map(({ label, cue }, i) => {
        const lesson = lessons[i]
        const stage = courses.findIndex((cs) => cs.includes(lesson))
        return {
          lesson,
          label,
          cue,
          offsets: i ? occurrences(lesson.moves, moves) : [],
          source: stage < 0 ? null : { stage, index: courses[stage].indexOf(lesson) }
        }
      })
    }
  })
  const sets: Deck[] = book.sets.map((s) => ({
    ...s,
    course: book.id,
    cases: s.cards.map((id) => lookup.get(id)!)
  }))
  return { book, stages, courses, triggers, sets }
}
export type Content = ReturnType<typeof resolve>
export function copyBook(source: Book): Book {
  return {
    ...structuredClone(source),
    id: uid(),
    version: uid(),
    origin: source.id + '@' + source.version,
    title: source.title.slice(0, 55) + ' copy'
  }
}
export function newStep(): Step {
  return { id: uid(), title: 'New lesson', tip: '', moves: ['R', 'U', "R'"], goal: 'mask' }
}
export function newChapter(): Chapter {
  return { id: uid(), title: 'New chapter', color: '#57e5bd', guide: '', steps: [newStep()] }
}
export function reviewIndex(sets: ReviewSet[], lesson: Step) {
  const preferred = sets.findIndex((s) => s.id === lesson.review)
  return preferred < 0
    ? Math.max(
        0,
        sets.findIndex((s) => s.cards.includes(lesson.id))
      )
    : preferred
}
export function newBook(method: Method): Book {
  return {
    id: uid(),
    version: uid(),
    schema: 1,
    title: 'New course',
    method: readMethod(method),
    chapters: [newChapter()],
    sets: [],
    triggers: []
  }
}

// These inputs determine whether a previous success is evidence for this exercise.
export function skill(lesson: Lesson) {
  const t = lesson.target
  return JSON.stringify([
    lesson.id,
    lesson.start.join(''),
    lesson.moves.join(' '),
    t ? [t.mask, t.auf, t.test] : lesson.goal,
    lesson.grade ?? 'solve'
  ])
}
export type Evidence = {
  step: string
  course: string
  version: string
  chapter: string
  skill: string
  set?: string
  goal: Goal | Stage
  kind: 'follow' | 'solve' | 'review'
  passed: boolean
}
export function evidence(
  book: Book,
  chapter: string,
  l: Lesson,
  kind: Evidence['kind'],
  passed = true,
  set?: string
): Evidence {
  return {
    step: l.id,
    course: book.id,
    version: book.version,
    chapter,
    skill: skill(l),
    goal: l.target ?? l.goal,
    kind,
    passed,
    ...(set ? { set } : {})
  }
}
export function achievements(
  content: Content,
  records: { learning?: Evidence; interrupted?: string }[]
) {
  const counts = new Map<string, number>()
  for (const { learning: e, interrupted } of records)
    if (!interrupted && e?.course === content.book.id && e.kind !== 'review' && e.passed)
      counts.set(e.skill, (counts.get(e.skill) ?? 0) + 1)
  return courseProgress(content, counts)
}
export function courseProgress(content: Content, counts = new Map<string, number>()) {
  const done = new Set<string>()
  for (const step of content.courses.flat())
    if ((counts.get(skill(step)) ?? 0) >= (step.count ?? 1)) done.add(step.id)
  const required = content.courses.flat().filter((l) => !l.optional)
  const next = required.find((s) => !done.has(s.id) && (!s.requires || done.has(s.requires)))
  return { counts, done, next, complete: required.length > 0 && required.every((s) => done.has(s.id)) }
}
