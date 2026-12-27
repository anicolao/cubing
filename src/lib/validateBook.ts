import { validBadgeGoal } from './grading.ts'
import { validFocus } from './focus.ts'
import { validAlgorithm } from './algorithms.ts'
import { readMethod } from './method.ts'
import { checkStep, goals, maxAlternatives, resolve, type Book, type Step } from './book.ts'
function require(ok: unknown, reason: string) {
  if (!ok) throw Error(reason)
}
const text = (x: unknown, n = 120) => typeof x === 'string' && x.length <= n
const title = (x: string, n = 120) => text(x, n) && x.trim()
const key = (x: string) => text(x, 64) && /^[a-zA-Z0-9_-]+$/.test(x)
const color = (x: string) => text(x, 7) && /^#[\da-f]{6}$/i.test(x)
const range = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max
const list = (x: unknown, max = 200) => Array.isArray(x) && x.length <= max
const turns = (x: string[]) =>
  list(x) && x.length && x.every((t) => text(t, 2) && /^[URFDLB]['2]?$/.test(t))

export function validate(b: Book) {
  require(new TextEncoder().encode(JSON.stringify(b)).length <=
    512 * 1024, 'The course is over 512 KiB.')
  require(b.schema === 1 &&
    key(b.id) &&
    key(b.version) &&
    title(b.title, 60) &&
    text(b.credits ?? '', 2000) &&
    text(b.origin ?? '', 160), 'Check course title and credits.')
  readMethod(b.method)
  for (const stage of b.method.stages)
    require(Object.keys(stage).every((k) =>
      ['name', 'mask', 'auf', 'allowed', 'test'].includes(k)
    ), 'Unexpected stage property.')
  require(list(b.chapters, 32) &&
    b.chapters.length &&
    list(b.sets, 40) &&
    list(b.triggers, 40), 'Choose 1–32 chapters and up to 40 sets.')
  const ids = new Set<string>(),
    lessons = new Set<string>()
  function unique(id: string) {
    require(key(id) && !ids.has(id), 'Missing or duplicate item ID.')
    ids.add(id)
  }
  function step(s: Step & { spacedOnly?: string[][] }) {
    unique(s.id)
    require(s.focus === undefined || validFocus(s.focus), 'Choose at least one cubie or facelet.')
    require(s.freeFace === undefined ||
      (text(s.freeFace, 1) && /^[URFDLB]$/.test(s.freeFace)), 'Choose one free face.')
    require(s.flexibleInsert === undefined || typeof s.flexibleInsert === 'boolean', 'Invalid insert setting.')
    require(s.optimalMoves === undefined ||
      (s.goal === 'pair' && s.freeFace === 'U' && range(s.optimalMoves, 200)),
      'Enter the shortest solution length for an F2L case with free U alignment.')
    require(s.showYPrime === undefined || typeof s.showYPrime === 'boolean', 'Invalid rotation setting.')
    require(!s.review || b.sets.some((d) => d.id === s.review), 'Review set missing for ' + s.title)
    require(!('target' in s) &&
      !('start' in s) && !('rotated' in s) &&
      (!('stage' in s) || Number.isInteger(s.stage)), 'Use starting moves and a valid goal.')
    require(title(s.title) &&
      text(s.tip, 2000) &&
      text(s.guide ?? '', 2000) &&
      text(s.group ?? ''), 'Check lesson title and instructions.')
    // Import old private copies into the single editable solution list.
    if (s.spacedOnly !== undefined) {
      require(list(s.spacedOnly, 64) && list(s.alternatives ?? [], 24), 'Invalid legacy alternatives.')
      s.alternatives = [...(s.alternatives ?? []), ...s.spacedOnly]
      delete s.spacedOnly
    }
    require(turns(s.moves) &&
      (!s.setup || turns(s.setup)) &&
      (!s.finish || turns(s.finish)) &&
      list(s.alternatives ?? [], maxAlternatives) &&
      (s.alternatives ?? []).every(turns), 'Enter moves like R U R′ or F2.')
    require([s.route, s.setup, s.finish].filter(Boolean).length <=
      1, 'Choose one source for the scramble.')
    const variants = [s.moves, ...(s.alternatives ?? [])]
    require(s.sources === undefined ||
      (list(s.sources, variants.length) &&
        s.sources.every(
          (a, i) => a === null || (validAlgorithm(a) && variants[i].join(' ') === a.notation)
        )), 'The algorithm source does not match its moves.')
    require(s.goal === 'stage'
      ? Number.isInteger(s.stage)
      : (s.goal === 'mask' && s.stage === undefined) || Object.hasOwn(goals, s.goal), 'Unknown target.')
    require(['solve', 'follow', 'exact', 'unaided'].includes(s.grade ?? 'solve') &&
      range(s.count ?? 1, 100) &&
      [true, false].includes(s.optional ?? false), 'Check completion settings.')
    require(s.requires === undefined ||
      s.requires === '' ||
      lessons.has(s.requires), 'Prerequisites must appear earlier in the course.')
    if (s.route) {
      const r = s.route
      require(text(r.scramble, 800) &&
        text(r.cross, 800) &&
        list(r.clips) &&
        r.clips.every(
          (c) =>
            Number.isInteger(c.at) &&
            c.at >= 0 &&
            range(c.length, 200) &&
            c.at + c.length <= s.moves.length
        ), 'Invalid worked example clips.')
    }
    try {
      checkStep(s, b.method)
    } catch (e) {
      throw Error(s.title + ' · ' + (e as Error).message)
    }
    lessons.add(s.id)
  }
  for (const c of b.chapters) {
    unique(c.id)
    require(title(c.title, 60) &&
      text(c.guide, 2000) &&
      color(c.color) &&
      list(c.steps) &&
      c.steps.length, 'Each chapter needs a title, colour and at least one lesson.')
    c.steps.forEach(step)
  }
  for (const t of b.triggers) {
    require(title(t.title) &&
      Number.isInteger(t.cases) &&
      list(t.steps, 25) &&
      t.steps.length, 'Invalid trigger.')
    for (const s of t.steps) {
      require(title(s.label) && text(s.cue, 2000), 'Check trigger cue.')
      if (s.step) step(s.step)
      else require(lessons.has(s.ref!), 'A trigger still uses a removed lesson.')
    }
  }
  for (const s of b.sets) {
    unique(s.id)
    require(title(s.name) &&
      color(s.color) &&
      range(s.size ?? 20, 100) &&
      range(s.countdown ?? 3, 10), 'Check set name, countdown and session length.')
    require(s.badgeGoal === undefined || validBadgeGoal(s.badgeGoal), 'Choose 1–100 perfect sessions per badge.')
    require(list(s.cards) &&
      s.cards.length &&
      new Set(s.cards).size === s.cards.length &&
      s.cards.every((id) => lessons.has(id)), 'Choose distinct lessons for ' + s.name + '.')
  }
  resolve(b)
  return b
}
