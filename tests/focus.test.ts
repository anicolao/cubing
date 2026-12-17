import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, labels, move, moveNames, solved, inverse } from '../src/lib/cube.ts'
import { cubies } from '../src/lib/twoPhase.ts'
import {
  atMove,
  appearance,
  suggestedFocus,
  focusSet,
  mixedLabels,
  openSlots,
  firstTwoLayers,
  names,
  paint,
  presets,
  selectPieces,
  slots,
  validFocus,
  canShuffle,
  edgeOrientation,
  orientation,
  algorithmMask
} from '../src/lib/focus.ts'
import { groupAlgorithms, findAlgorithms, validAlgorithm } from '../src/lib/algorithms.ts'
import algorithms from '../src/lib/catalog/algorithms.json' with { type: 'json' }
import { facelets } from '../src/lib/facelets.ts'
import { visibleTiles } from '../src/lib/phase.ts'
import {
  copyBook,
  solution,
  lessonClips,
  lessonFocus,
  defaultDisplay,
  startingMoves,
  checkStep,
  lessonConstraints,
  trainingStart,
  movesFrom,
  satisfies,
  tokens
} from '../src/lib/book.ts'
import { bundled, initialContent } from '../src/lib/lessons.ts'
import { validate } from '../src/lib/validateBook.ts'

test('One row per sequence retains names, independent masks and category search', () => {
  const groups = groupAlgorithms(algorithms)
  assert.equal(groups.length, 182)
  const insert = groups.find((g) => g[0].notation === "R U R'")!
  assert.equal(insert.length, 5)
  assert.ok(insert.every((a) => validFocus(a.focus)))
  assert.equal(
    findAlgorithms(algorithms, 'insert on the right', 'F2L')[0].focus,
    selectPieces((n) => ['DFR', 'FR', 'DR', 'DF', 'DL', 'DB'].includes(n))
  )
  assert.equal(findAlgorithms(algorithms, 'second block', 'Roux')[0].notation, insert[0].notation)
  assert.ok(!validAlgorithm({ ...insert[0], focus: '0'.repeat(20) }))
  const book = copyBook(bundled[0]),
    s = book.chapters[0].steps[0]
  s.focus = 'abc'
  assert.throws(() => validate(book), /cubie/)
  s.focus = presets['All edges']
  const a = algorithms.find((a) => a.notation === s.moves.join(' '))!
  solution(s, 0, s.moves, a)
  validate(book)
  assert.equal(s.sources?.[0]?.focus, a.focus)
  assert.equal(lessonFocus(s, book.method), presets['All edges'])
})
function parity(p: number[]) {
  return p.reduce((odd, x, i) => odd ^ (p.slice(i + 1).filter((y) => y < x).length % 2), 0)
}
test('Scrambled distractions preserve piece identity, twist, flip and permutation constraints', () => {
  const masks = new Set([...algorithms.map((a) => a.focus), ...Object.values(presets)])
  // Restrict edge and corner counts independently, including the two-piece cases.
  for (let c = 0; c <= 8; c++)
    for (let e = 0; e <= 12; e++) {
      if (c + e > 0) masks.add(selectPieces((_, i) => (i < 8 ? i < c : i < 8 + e)))
    }
  for (const mask of masks) {
    for (const random of [() => 0, () => 0.999, Math.random]) {
      const p = mixedLabels(mask, random)
      assert.deepEqual(
        p.toSorted((a, b) => a - b),
        labels
      )
      assert.equal(
        p.some((v, i) => v !== i),
        canShuffle(mask)
      )
      const { c, e } = cubies(p)
      assert.equal(parity(c.from), parity(e.from))
      assert.equal(c.twist.reduce((a, b) => a + b, 0) % 3, 0)
      assert.equal(e.twist.reduce((a, b) => a + b, 0) % 2, 0)
      for (const [i, slot] of slots.entries())
        for (const j of slot)
          if (facelets(mask)[j] === '1') {
            assert.equal(solved[p[j]], solved[j], names[i])
            if (mask.length === 20) assert.equal(p[j], j, names[i])
          }
    }
  }
})
test('A chosen edge and corner stay put while background colours follow every turn and mirror', () => {
  const mask = presets['Front right pair']
  const background = mixedLabels(mask)
  const focus = focusSet(mask)
  const setup = inverse(['R', 'U', "R'"])
  let state = apply(setup)
  let actual = apply(setup, paint(solved, background))
  for (const m of [...moveNames, 'U', 'F2', 'R']) {
    state = move(state, m)
    actual = move(actual, m)
    assert.deepEqual(paint(state, background), actual)
    const visible = visibleTiles(state, focus)
    assert.equal(visible.filter(Boolean).length, 11)
    assert.deepEqual(visibleTiles(actual, focus), visible)
    visible.forEach((on, i) => {
      if (on) assert.equal(actual[i], state[i])
    })
  }
})

const only = (...pieces: string[]) => selectPieces((n) => pieces.includes(n))
const pairMask = (edge: string) =>
  only(
    'DF',
    'DL',
    'DB',
    'DR',
    edge,
    ({ FR: 'DFR', FL: 'DLF', BR: 'DRB', BL: 'DBL' } as Record<string, string>)[edge]
  )

test('Library defaults follow the named use of each algorithm', () => {
  for (const a of algorithms) {
    const moves = tokens(a.notation)
    assert.equal(
      a.category === 'OLL'
        ? ['Line', 'Dot', 'L shape'].includes(a.title)
          ? edgeOrientation
          : orientation
        : a.focus,
      suggestedFocus(moves, a.category, { title: a.title, setup: inverse(moves), source: a }),
      a.id
    )
    if (a.category === 'F2L') assert.equal(a.focus, pairMask('FR'), a.title)
  }
  assert.equal(suggestedFocus(["L'", "U'", 'L'], 'F2L'), pairMask('FL'))
})

test('Single-slot triggers isolate the same pair and cross in the library and standalone drills', () => {
  for (const t of initialContent.triggers) {
    const a = algorithms.find((a) => a.title === t.title && a.category === 'Triggers')!
    assert.equal(a.focus, pairMask('FR'), t.title)
    const first = t.steps[0].lesson
    assert.equal(lessonFocus(first, bundled[0].method), a.focus)
    assert.equal(defaultDisplay(first, bundled[0].method), 'masked')
    assert.deepEqual(apply(tokens(a.notation), first.start), solved)
  }
  assert.equal(suggestedFocus(["L'", "U'", 'L'], 'Triggers'), pairMask('FL'))
  for (const moves of [['U'], ['R', 'U', "R'", 'D'], ['R', 'U', "R'", "L'", "U'", 'L']])
    assert.equal(suggestedFocus(moves, 'Triggers'), suggestedFocus(moves))
})

test('Reverse sexy reaches the reverse insert case after its opening U', () => {
  const isolated = (title: string) =>
    initialContent.triggers.find((t) => t.title === title)!.steps[0].lesson
  const insert = isolated('Reverse insert')
  const reverse = isolated('Reverse sexy')
  assert.deepEqual(move(reverse.start, 'U'), insert.start)
  assert.deepEqual(reverse.moves.slice(1), insert.moves)
  assert.equal(reverse.focus, insert.focus)
})

test('Every cross example follows only white edges through setup and every turn', () => {
  const { book, courses } = initialContent
  const expected = only('DF', 'DR', 'DB', 'DL')
  assert.equal(courses[0].length, 4)
  for (const lesson of courses[0]) {
    const source = algorithms.find((a) => a.id === 'sys-fridrich-' + lesson.id)!
    assert.equal(source.focus, expected)
    assert.equal(defaultDisplay(lesson, book.method), 'masked')
    assert.equal(lessonFocus(lesson, book.method), expected)
    assert.equal(lessonFocus({ ...lesson, stage: undefined }, book.method), expected)
    const focus = focusSet(expected)
    const mixed = mixedLabels(expected)
    let state = solved
    for (const turn of [...startingMoves(lesson), ...lesson.moves]) {
      state = move(state, turn)
      const visible = visibleTiles(state, focus)
      assert.equal(visible.filter(Boolean).length, 14)
      const shown = paint(state, mixed)
      for (const slot of slots) {
        const whiteEdge = slot.length === 2 && slot.some((j) => state[j] === 3)
        for (const j of slot) {
          assert.equal(visible[j], whiteEdge, lesson.title)
          if (whiteEdge) assert.equal(shown[j], state[j])
        }
      }
    }
  }
})

test('F2L keeps exactly the cross, centres and current pair throughout each lesson', () => {
  let inserts = 0,
    routes = 0
  for (const b of bundled)
    for (const s of b.chapters.flatMap((ch) => ch.steps)) {
      if (s.stage === undefined || b.method.stages[s.stage].name !== 'F2L') continue
      assert.equal(defaultDisplay(s, b.method), 'masked')
      const plan = lessonClips(s)
      const mask = lessonFocus(s, b.method)
      const look = appearance(mask, 'masked', plan)
      const shuffled = appearance(mask, 'scrambled', plan, firstTwoLayers)
      let state = apply(startingMoves(s))
      for (const answer of [s.moves, ...(s.alternatives ?? [])]) {
        const end = paint(apply(answer, state), shuffled.background)
        assert.deepEqual(openSlots(end), [], s.title)
      }
      if (s.route) {
        routes++
        assert.deepEqual(
          plan.map((c) => c.at),
          s.route.clips.map((c) => c.at)
        )
        assert.deepEqual(plan.map((c) => c.mask).sort(), ['FR', 'FL', 'BL', 'BR'].map(pairMask).sort())
      } else {
        inserts++
        assert.equal(mask, pairMask('FR'), s.title)
      }
      for (let i = 0; i <= s.moves.length; i++) {
        const focus = atMove(look, i)?.focus!
        const clip = plan.findLast((c) => c.at <= i)
        assert.deepEqual(focus, focusSet(clip?.mask ?? mask))
        const visible = visibleTiles(state, focus)
        assert.equal(visible.filter(Boolean).length, 19, s.title)
        const actual = paint(state, shuffled.background)
        visible.forEach((on, j) => {
          if (on) assert.equal(actual[j], state[j])
        })
        const end = plan.findIndex((c) => c.at === i)
        if (end > 0) assert.ok(plan[end - 1].complete(state))
        if (i < s.moves.length) state = move(state, s.moves[i])
      }
    }
  assert.equal(inserts, 48 + 41)
  assert.equal(routes, 7)
})

test('Only prior solved cubies and net changes in the actual setup are relevant', () => {
  function stage(name: string, n = 3) {
    const piece = slots[names.indexOf(name)].slice(0, n)
    return { name, auf: false, mask: labels.map((j) => (piece.includes(j) ? '1' : '0')).join('') }
  }
  const method = {
    id: 'test',
    name: 'test',
    stages: [stage('DR'), stage('DBL'), stage('DFR', 1), stage('BL'), stage('FL')]
  }
  const moves = ['R', "R'", 'U']
  assert.equal(
    suggestedFocus(moves, '', { method, stage: 3 }),
    selectPieces((n) => n.includes('U') || n === 'DR' || n === 'DBL')
  )
  assert.equal(
    suggestedFocus(moves, '', { setup: ['F'] }),
    only('UFL', 'ULB', 'UBR', 'DLF', 'UR', 'UL', 'UB', 'FL')
  )
  const s = bundled[1].chapters[1].steps[0]
  const a = algorithms.find((a) => a.category === 'F2L' && a.notation === s.moves.join(' '))!
  assert.ok(a)
  assert.equal(lessonFocus({ ...s, sources: [a] }, bundled[1].method), lessonFocus(s, bundled[1].method))
  const custom = { ...s, sources: [{ ...a, id: 'a'.repeat(32), focus: presets['All edges'] }] }
  assert.equal(lessonFocus(custom, bundled[1].method), presets['All edges'])
  assert.equal(
    lessonFocus({ ...custom, focus: presets['White cross'] }, bundled[1].method),
    presets['White cross']
  )
})

test('Two-look OLL shows the complete edge pattern and hides every yellow corner', () => {
  const patterns = ['...YYY...', '.Y.YY....', '....Y....']
  const expected = edgeOrientation
  const { courses, book } = initialContent
  for (const [index, lesson] of courses[2].slice(0, 3).entries()) {
    const mask = lessonFocus(lesson, book.method)
    assert.equal(mask, expected, lesson.title)
    assert.equal(defaultDisplay(lesson, book.method), 'masked')
    const focus = focusSet(mask)
    const pattern = (state: number[]) => {
      const tiles = visibleTiles(state, focus)
      return state
        .slice(0, 9)
        .map((face, i) => (tiles[i] && face === 0 ? 'Y' : '.'))
        .join('')
    }
    assert.equal(pattern(lesson.start), patterns[index], lesson.title)
    let state = lesson.start
    for (const turn of lesson.moves) {
      state = move(state, turn)
      const visible = visibleTiles(state, focus)
      for (const slot of slots) {
        for (const j of slot)
          assert.equal(visible[j], slot.length === 2 && state[j] === 0, lesson.title + ' ' + turn)
      }
    }
    assert.equal(pattern(state), '.Y.YYY.Y.')
    const mixed = paint(lesson.start, mixedLabels(mask))
    assert.equal(pattern(mixed), patterns[index])
    const visible = visibleTiles(solved, focus)
    const end = apply(lesson.moves, mixed)
    visible.forEach((on, j) => {
      if (on) assert.equal(end[j], solved[j])
    })
  }
})

test('Recognition follows the lesson goal across the catalog, copies and stage targets', () => {
  const { courses, book } = initialContent
  for (const lesson of [...courses[2], ...courses[3]]) {
    const source = algorithms.find((a) => a.id === 'sys-fridrich-' + lesson.id)!
    const expected =
      lesson.goal === 'edges'
        ? edgeOrientation
        : lesson.goal === 'orient'
          ? orientation
          : lesson.goal === 'corners'
            ? selectPieces((n) => n.length === 3 || !n.includes('U'))
            : presets['All pieces']
    assert.equal(
      suggestedFocus(tokens(source.notation), source.category, { source }),
      expected,
      lesson.title
    )
    assert.equal(lessonFocus({ ...lesson, title: 'Renamed' }, book.method), expected, lesson.title)
    assert.equal(
      lessonFocus(
        { ...lesson, sources: [source], goal: 'stage', stage: source.category === 'OLL' ? 2 : 3 },
        book.method
      ),
      expected,
      lesson.title
    )
    if (lesson.goal === 'corners') {
      for (const rng of [() => 0, () => 0.999, Math.random]) {
        const start = paint(lesson.start, mixedLabels(algorithmMask(expected, 'PLL'), rng))
        assert.notDeepEqual(start, lesson.start)
        assert.deepEqual(start.slice(0, 9), solved.slice(0, 9))
      }
    }
  }
})

test('Every F2L library insert protects all four slots even with a custom visibility mask', () => {
  const entries = algorithms.filter((a) => a.category === 'F2L')
  assert.equal(entries.length, 47)
  for (const a of entries) {
    const answer = a.notation.split(' ')
    const start = apply(inverse(answer))
    assert.deepEqual(openSlots(start), ['FR'], a.title)
    for (const mask of [a.focus!, presets['Front right pair']]) {
      const { background } = appearance(mask, 'scrambled', [], firstTwoLayers)
      assert.ok(background)
      const painted = paint(start, background)
      assert.deepEqual(openSlots(painted), ['FR'])
      const end = apply(answer, painted)
      assert.deepEqual(openSlots(end), [])
      for (const [i, slot] of slots.entries())
        if (firstTwoLayers[i] === '1') for (const j of slot) assert.equal(end[j], solved[j])
    }
  }
  assert.deepEqual(openSlots(apply(["L'", 'U', 'L'])), ['FL'])
  assert.ok(openSlots(apply(['D'])).includes('Cross'))
})

test('Spaced masking includes every piece checked by a stage-wide test', () => {
  for (const test of ['edges', 'corners'] as const) {
    const visible = visibleTiles(solved, focusSet(presets['White cross'], test))
    for (const slot of slots) {
      const tested = slot.length === (test === 'edges' ? 2 : 3)
      const cross = slot.length === 2 && slot.some((j) => solved[j] === 3)
      for (const j of slot) assert.equal(visible[j], tested || cross)
    }
  }
})

test('Each OLL deal preserves the yellow pattern and F2L, with legal variation in side colours', () => {
  const { book, courses } = initialContent
  for (const [i, lesson] of courses[2].entries()) {
    const mask = lessonFocus(lesson, book.method)
    const fixed = lessonConstraints(lesson, book.method, mask)
    const goal = lesson.target ?? lesson.goal
    const focus = focusSet(mask)
    for (let turn = 0; turn < 4; turn++) {
      const offset = () => turn / 4
      const start = trainingStart(lesson, offset)
      const visible = visibleTiles(start, focus)
      assert.equal(visible.filter(Boolean).length, i < 3 ? 10 : 14)
      for (const [j, on] of visible.entries()) if (on && j % 9 !== 4) assert.equal(start[j], 0)
      for (const rng of [() => 0, () => 0.999, Math.random]) {
        const mixed = trainingStart(lesson, offset, mixedLabels(fixed, rng))
        assert.notDeepEqual(mixed, start, lesson.title)
        assert.deepEqual(openSlots(mixed), [])
        assert.deepEqual(visibleTiles(mixed, focus), visible)
        // Spaced practice keeps every F2L sticker visible alongside the recognition cue.
        const protectedTiles = visibleTiles(mixed, focusSet(fixed))
        assert.deepEqual(
          protectedTiles,
          visible.map((on, j) => on || solved[j] === 3 || (j >= 9 && j % 9 >= 3))
        )
        assert(!satisfies(mixed, goal))
        assert(satisfies(apply(movesFrom(lesson, mixed), mixed), goal))
        assert(satisfies(apply(movesFrom(lesson, start), mixed), goal))
      }
    }
  }
})

test('A one-sticker mask follows just that sticker, and the goal accepts an interchangeable colour', () => {
  const mask = labels.map((i) => (i === 5 ? '1' : '0')).join('')
  const b = copyBook(bundled[0])
  const step = { id: 'test', title: 'UR', tip: '', focus: mask, goal: 'mask' as const, moves: ['R'] }
  const start = apply(["R'"])
  const [j] = labels.filter((j) => visibleTiles(start, focusSet(mask))[j] && j % 9 !== 4)
  assert.equal(start[j], 0)
  assert.equal(visibleTiles(start, focusSet(mask)).filter(Boolean).length, 7)
  const lesson = checkStep(step, b.method)
  assert(!satisfies(start, lesson.target!))
  assert(satisfies(apply(['U']), lesson.target!))
  assert(!satisfies(apply(['R']), lesson.target!))
  assert.throws(() => checkStep({ ...step, setup: ['U'] }, b.method), /already meets/)
  assert.throws(() => checkStep({ ...step, setup: ["R'"], moves: ['D'] }, b.method), /does not reach/)
})

test('Partial masks enforce permutation parity even when two interchangeable edges are left', () => {
  const bits = facelets(presets['All pieces']).split('')
  const relax = (slot: string) => {
    bits[slots[names.indexOf(slot)][1]] = '0'
  }
  relax('UR')
  relax('UF')
  assert(!canShuffle(bits.join('')))
  relax('UL')
  const mask = bits.join('')
  assert(canShuffle(mask))
  for (const rng of [() => 0, () => 0.999]) {
    const p = mixedLabels(mask, rng)
    assert.equal(cubies(p).e.from.filter((v, i) => v !== i).length, 3)
    assert.equal(parity(cubies(p).e.from), 0)
    for (const j of labels) if (mask[j] === '1') assert.equal(solved[p[j]], solved[j])
  }
})

test('Every system OLL edition can vary its side colours without disturbing recognition or F2L', () => {
  const entries = algorithms.filter((a) => a.category === 'OLL')
  assert.equal(entries.length, 92)
  for (const source of entries) {
    const moves = tokens(source.notation),
      setup = inverse(moves)
    const mask = suggestedFocus(moves, source.category, { setup, source })
    const fixed = algorithmMask(mask, source.category)
    const base = apply(setup)
    const mixed = paint(base, mixedLabels(fixed))
    assert.notDeepEqual(mixed, base, source.title)
    assert.deepEqual(openSlots(mixed), [], source.title)
    assert.deepEqual(
      visibleTiles(mixed, focusSet(mask)),
      visibleTiles(base, focusSet(mask)),
      source.title
    )
    const finish = apply(moves, mixed)
    for (const i of labels) if (fixed[i] === '1') assert.equal(finish[i], solved[i], source.title)
  }
})
