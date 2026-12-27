import { firstRecording, clearHistory } from '../history.ts'
import { test, expect, type Page } from '@playwright/test'
import { story } from './story.ts'
import { emit, simulateRadio } from '../radio.ts'
import { apply, colors, ganTurn, inverse, solved } from '../../src/lib/cube.ts'
import { courses } from '../../src/lib/lessons.ts'
import { quarters } from '../../src/lib/sequence.ts'
import { grip } from '../../src/lib/grip.ts'

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
async function pair(page: Page) {
  await click(page, 'Scan for cubes')
  await click(page, 'GAN iCarry')
}
test('Choose a grip and replay an interrupted attempt after restart', async ({ page }, info) => {
  const s = story(page, info, 'orientation', 'Choose a grip and recover a partial recording')
  await simulateRadio(page)
  await s.step(
    'choose',
    'Choose white up and green front',
    async () => {
      await page.goto('/')
      await click(page, 'Connect cube')
      await page.getByLabel('Up (U)').selectOption('D')
    },
    async () => {
      await expect(page.getByLabel('Front (F)').locator('option')).toHaveCount(4)
      await expect(page.getByText(/Right · Red/)).toBeVisible()
    }
  )
  await s.step(
    'held',
    'Use the white face to advance a lesson',
    async () => {
      await pair(page)
      await emit(page, 'U')
    },
    async () => {
      await expect(page.getByRole('heading', { name: 'Align a yellow edge' })).toBeVisible()
      await expect(page.locator('.transport')).toContainText('1 / 2')
      await expect(page.locator('[data-state]')).toHaveAttribute('data-palette', '342015')
      await expect(page.locator('.last-turn')).toHaveText('U')
    }
  )
  await emit(page, 'R')
  await emit(page, 'U', 120)
  await emit(page, 'F', 320)
  await page.reload()
  await s.step(
    'partial',
    'Recover the two turns without counting a solve',
    async () => {
      await click(page, 'History')
      await click(page, 'Interrupted attempts · 1')
      await page.locator('.record').click()
      await page.getByTitle('Go to move 2', { exact: true }).click()
    },
    async () => {
      await expect(page.getByText(/App closed/)).toBeVisible()
      await expect(page.locator('[data-state]')).toHaveAttribute(
        'data-state',
        apply(['U', 'F'], courses[0][0].start).join('')
      )
      await expect(page.getByText(/Compare results/)).toHaveCount(0)
    }
  )
  s.finish()
  await page.reload()
  await click(page, 'History')
  await click(page, 'Interrupted attempts · 1')
  await expect(page.locator('.record')).toHaveCount(1)
})

test('A mismatched physical start requires a solved reading or explicit calibration', async ({
  page
}) => {
  await simulateRadio(page)
  await page.goto('/')
  await page.evaluate(() =>
    sessionStorage.setItem('sensor-start', JSON.stringify({ solved: [1], position: [2] }))
  )
  await click(page, 'Connect cube')
  await pair(page)
  await click(page, 'Train')
  await click(page, 'Physical')
  await expect(page.getByText(/reports an unsolved position/)).toBeVisible()
  await emit(page, 'D')
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', solved.join(''))
  await emit(page, 'U', 20, [2])
  await click(page, 'Use this position as solved')
  await expect(page.getByText(/Solved reference confirmed/)).toBeVisible()
  await expect(page.locator('.tokens span').first()).toBeVisible()
})

test('MoYu controls lessons immediately and needs a new solved reference after reconnect', async ({
  page
}) => {
  await simulateRadio(page)
  await page.addInitScript(() => {
    sessionStorage.setItem('sensor-name', 'MHC-1234')
    sessionStorage.setItem('sensor-start', JSON.stringify({ solved: null, position: [0] }))
  })
  await page.goto('/')
  await click(page, 'Connect cube')
  await click(page, 'Scan for cubes')
  await click(page, 'MoYu · MHC-1234')
  await emit(page, 'D', 0, [1])
  await expect(page.locator('.last-turn')).toHaveText('U')
  await expect(page.locator('.transport')).toContainText('1 / 2')
  await click(page, 'Train')
  await click(page, 'Physical')
  const prompt = page.getByText(/reports turns only/)
  await expect(prompt).toBeVisible()
  await emit(page, "D'", 100, [0])
  await expect(prompt).toBeVisible()
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', solved.join(''))
  await click(page, 'Use this position as solved')
  await expect(page.getByText(/Solved reference confirmed/)).toBeVisible()
  const tokens = page.locator('.tokens span')
  await expect(tokens.first()).toBeVisible()
  const setup = quarters(await tokens.allTextContents())
  const moves = [...setup, ...inverse(setup)]
  for (const [i, move] of moves.entries()) {
    await emit(page, ganTurn(move), 200 + i * 125, [Math.min(i + 1, moves.length - i - 1)])
  }
  await expect(page.getByText('Solve recorded')).toBeVisible()
  const row = await firstRecording(page)
  expect(row.turns.map((t) => t.token)).toEqual(inverse(setup))
  expect(row.turns.at(-1)!.time - row.turns[0].time).toBe((setup.length - 1) * 125)
  await page.reload()
  await expect(page.locator('.connected')).toContainText('MHC-1234')
  await click(page, 'Train')
  await click(page, 'Physical')
  await expect(prompt).toBeVisible()
})

test('A nondefault grip preserves the physical seed and recorded frame', async ({ page }) => {
  const g = grip('RB')
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('scramble:', 'v1.club.1'))
  await click(page, 'Connect cube')
  await page.getByLabel('Up (U)').selectOption('R')
  await page.getByLabel('Front (F)').selectOption('B')
  await page.getByTitle('Close', { exact: true }).click()
  await click(page, 'Train')
  await click(page, 'Physical')
  const canonical = "B2 F2 U L2 D B2 U F2 U' R2 B2 D' L2 U R' B R2 F D' F2 U' B2 R'".split(' ')
  await expect(page.locator('.tokens span')).toHaveText(canonical.map(g.relative))
  const scramble = quarters(canonical.map(g.relative))
  for (const token of [...scramble, ...inverse(scramble)])
    await page.keyboard.press((token.length === 2 ? 'Shift+' : '') + token[0].toLowerCase())
  await expect(page.getByText('Solve recorded')).toBeVisible()
  const row = await firstRecording(page)
  expect(row.start).toEqual(apply(canonical))
  expect(row.grip).toBe('RB')
  await click(page, 'Connect cube')
  await page.getByLabel('Up (U)').selectOption('D')
  await page.getByTitle('Close', { exact: true }).click()
  await click(page, 'History')
  await page.locator('.record').click()
  await expect(page.locator('.recording button').first()).toHaveText(inverse(scramble)[0])
})

import { evidence, resolve } from '../../src/lib/book.ts'
import { initialContent, bundled } from '../../src/lib/lessons.ts'
import { buildDeck } from '../../src/lib/spaced.ts'

test('A large profile loads only requested pages and resumes review statistics exactly', async ({
  page
}) => {
  const set = initialContent.sets[0]
  const lesson = set.cases[0]
  const review = evidence(initialContent.book, set.name, lesson, 'review', false, set.id)
  const row = {
    physical: false,
    stage: 0,
    lesson: 0,
    title: lesson.title,
    start: lesson.start,
    learning: review
  }
  const spaced = Array.from({ length: 421 }, (_, i) => ({
    ...row,
    id: String(1000 + i),
    occurredAtMs: i * 1000,
    turns: quarters(lesson.moves).map((token, j) => ({ token, time: 100 + i + 10 * j })),
    spaced: { run: String(Math.floor(i / 20)), number: (i % 20) + 1, assisted: i % 7 === 0 }
  }))
  const ordinary = Array.from({ length: 124 }, (_, i) => ({
    ...row,
    id: String(i),
    title: 'Trial ' + i,
    learning: evidence(initialContent.book, 'Cross', lesson, 'solve'),
    turns: spaced[0].turns
  }))
  await page.addInitScript(() => {
    const calls: string[] = []
    Object.assign(window, { reads: calls })
    const original = IDBIndex.prototype.getAll
    IDBIndex.prototype.getAll = function (...args: Parameters<IDBIndex['getAll']>) {
      const req = original.apply(this, args)
      req.addEventListener('success', () => calls.push(this.name + ':' + req.result.length))
      return req
    }
  })
  const reads = () => page.evaluate(() => (window as unknown as { reads: string[] }).reads)
  await page.goto('/')
  await page.evaluate(
    (rows) => localStorage.setItem('attempts', JSON.stringify(rows)),
    [...spaced, ...ordinary].reverse()
  )
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(50)
  await click(page, 'Show older attempts')
  await expect(page.locator('.record')).toHaveCount(100)
  await click(page, 'Show older attempts')
  await expect(page.locator('.record')).toHaveCount(124)
  await expect(page.locator('.record').last()).toContainText('Trial 0')
  expect(await reads()).toEqual(['kind:50', 'kind:50', 'kind:24'])
  const open = async (n: number) => {
    await click(page, 'Spaced repetition')
    await expect(page.getByText('All sessions · ' + n + ' problems')).toBeVisible()
    await expect(page.locator('.history button')).toHaveCount(21)
    return page.locator('.metrics').first().innerText()
  }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  expect(await reads()).toEqual([])
  await open(421)
  await click(page, 'Show older sessions')
  await expect(page.locator('.history button')).toHaveCount(22)
  const next = {
    ...spaced.at(-1)!,
    id: 'new',
    occurredAtMs: 500000,
    spaced: { run: 'new', number: 1, assisted: false }
  }
  await page.evaluate((a) => localStorage.setItem('attempts', JSON.stringify([a])), next)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  const resumed = await open(422)
  expect((await reads()).filter((r) => r.startsWith('reviews:'))).toEqual(['reviews:1'])
  const fresh = buildDeck([...spaced, next], 0, set)
  expect(resumed).toContain((fresh.average!.recognition! / 1000).toFixed(2) + ' s')
  await clearHistory(page, true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  expect(await open(422)).toEqual(resumed)
  expect((await reads()).filter((r) => r.startsWith('reviews:'))).toEqual([
    'reviews:100',
    'reviews:100',
    'reviews:100',
    'reviews:100',
    'reviews:22'
  ])
})

test('Profile restore finishes before navigation can open a training set', async ({ page }) => {
  await simulateRadio(page, false, true)
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('Opening practice history…')
  await expect(page.getByRole('button', { name: 'Spaced repetition' })).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('resume-history')))
  await click(page, 'Spaced repetition')
  await page.getByRole('button', { name: /Basic F2L/ }).click()
  await expect(page.getByRole('heading', { name: 'Basic F2L' })).toBeVisible()
})

test('Spaced OLL replays the dealt U2 and credits an alternative alignment after reload', async ({
  page
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.5
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  const open = async () => {
    await click(page, 'Spaced repetition')
    await page.getByRole('button', { name: /2-look OLL/ }).click()
  }
  await open()
  await click(page, 'Start 20 problems')
  await page.clock.runFor(3000)
  const line = courses[2][0]
  const start = apply(['U2'], line.start)
  const cube = page.locator('[data-state]')
  const mask = page.getByRole('button', { name: 'Masked', exact: true })
  await expect(cube).toHaveAttribute('data-state', start.join(''))
  await expect(cube.locator('.sticker:not(.muted)')).toHaveCount(54)
  await expect(mask).toHaveCount(0)
  await click(page, 'End session')
  await mask.click()
  await click(page, 'Start 20 problems')
  await page.clock.runFor(3000)
  await expect(cube.locator('.sticker.muted')).toHaveCount(16)
  await expect(cube.locator('.sticker[fill="' + colors[0] + '"]')).toHaveCount(5)
  await expect(cube.locator('.sticker[fill="' + colors[3] + '"]')).toHaveCount(9)
  await expect(cube).toHaveAttribute('data-state', start.join(''))
  await page.clock.runFor(620)
  // Line also works directly from U2. A written U2 alignment is unnecessary.
  await page.keyboard.press('f')
  await expect(mask).toHaveCount(0)
  await expect(cube).toHaveAttribute('data-state', apply(['F'], start).join(''))
  await expect(cube.locator('.sticker.muted')).toHaveCount(16)
  for (const t of line.moves.slice(1)) await click(page, t)
  await expect(page.getByRole('status')).toContainText('Correct')
  await click(page, 'End session')
  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible()
  const saved = await firstRecording(page)
  expect(saved.start).toEqual(start)
  expect(saved.spaced?.variant).toBe('masked')
  expect(saved.turns.map((t) => t.token)).toEqual(line.moves)
  expect(saved.turns[0].time).toEqual(620)
  await page.reload()
  await open()
  await page.getByRole('button', { name: /1 \/ 20 problems/ }).click()
  await page.locator('.columns section').first().locator('summary').first().click()
  await expect(page.locator('.columns section').first()).toContainText('Expected F R U')
  await expect(page.getByText('Correct', { exact: true })).toBeVisible()
  await click(page, 'Choose set')
  await click(page, 'Start 20 problems')
  await page.clock.runFor(3000)
  await click(page, 'Hint · counts as failure')
  await expect(page.getByRole('status')).toContainText('Next U2')
})

test('Badge totals include sessions across history pages and survive projection loss', async ({
  page
}) => {
  const set = initialContent.sets[0]
  const lesson = set.cases[0]
  const learning = evidence(initialContent.book, set.name, lesson, 'review', false, set.id)
  const attempts = Array.from({ length: 441 }, (_, i) => ({
    id: 'old-' + i,
    occurredAtMs: 4000 + i,
    title: lesson.title,
    stage: 0,
    lesson: 0,
    start: lesson.start,
    physical: false,
    learning,
    turns: quarters(lesson.moves).map((token, j) => ({ token, time: i + 10 * j })),
    spaced: {
      run: i === 0 ? 'partial' : String(Math.floor((i - 1) / 20)),
      number: i === 0 ? 1 : 1 + ((i - 1) % 20),
      size: 20,
      assisted: i > 140,
      variant: i <= 100 ? undefined : i <= 120 ? 'both' : 'masked',
      grading: 'correctness'
    }
  }))
  await page.goto('/')
  await page.evaluate(
    (rows) => localStorage.setItem('attempts', JSON.stringify(rows)),
    attempts.reverse()
  )
  for (const recover of [false, true]) {
    if (recover) await clearHistory(page, true)
    await page.reload()
    await click(page, 'Spaced repetition')
    await click(page, 'Correctness only')
    const badge = page.getByRole('button', { name: 'Full colour', exact: true })
    await expect(badge).toContainText('Earned')
    await expect(page.getByRole('button', { name: 'Masked', exact: true })).toContainText('2 / 5')
    await expect(page.getByRole('button', { name: 'Shuffled', exact: true })).toContainText('0 / 5')
    await page.getByLabel('Perfect sessions per badge').fill('6')
    await expect(badge).toContainText('5 / 6')
    await click(page, 'Show older sessions')
    await expect(badge).toContainText('5 / 6')
    await page.getByLabel('Perfect sessions per badge').fill('5')
    await page.getByRole('button', { name: /Basic F2L/ }).click()
    await click(page, 'Correctness only')
    await expect(badge).toContainText('0 / 5')
  }
})

test('Changing stickers keeps the loaded deck ready for an immediate cube start', async ({ page }) => {
  await page.goto('/')
  await click(page, 'Spaced repetition')
  await page.getByRole('button', { name: /Full F2L/ }).click()
  const start = page.getByRole('button', { name: 'Start 20 problems' })
  await expect(start).toBeEnabled()
  await start.evaluate((button) => {
    new MutationObserver(() => button.setAttribute('data-interrupted', 'true')).observe(button, {
      attributes: true,
      attributeFilter: ['disabled']
    })
  })
  for (const choice of ['Masked', 'Full colour', 'Shuffled']) {
    await click(page, choice)
    await expect(start).toBeEnabled()
    await expect(start).not.toHaveAttribute('data-interrupted', 'true')
  }
})

test('Moving back to ten F2L cases uses the larger set and retired sets without importing their reports', async ({
  page
}) => {
  const book = bundled.find((b) => b.id === 'alex-f2l')!
  const set = resolve(book).sets[5]
  const now = Date.parse('2026-01-01T00:00:00Z')
  await page.clock.install({ time: new Date(now) })
  await page.clock.pauseAt(new Date(now + 1000))
  await page.addInitScript(() => {
    Math.random = () => 0
  })
  // The old set used a different order. Every case was seen, including
  // both additions to the smaller set. Only 16m needed help.
  const attempts = set.cases.map((l, i) => ({
    id: 'larger-' + i,
    occurredAtMs: now - 20000 + i,
    title: l.title,
    stage: 5,
    lesson: 11 - i,
    physical: false,
    start: l.start,
    learning: evidence(book, set.name, l, 'review', false, i === 8 ? 'retired' : set.id),
    turns: quarters(l.moves).map((token, j) => ({ token, time: 300 + 100 * j })),
    spaced: {
      run: 'prior',
      number: i + 1,
      assisted: i === 5,
      variant: 'masked',
      grading: 'correctness',
      badgeGoal: 5
    }
  }))
  await page.goto('/')
  await page.evaluate(
    (rows) => localStorage.setItem('attempts', JSON.stringify(rows)),
    attempts.reverse()
  )
  for (const recover of [false, true]) {
    if (recover) await clearHistory(page, true)
    await page.reload()
    if (!recover) {
      await click(page, 'Courses')
      await click(page, "Open Alex's F2L")
    }
    await click(page, 'Spaced repetition')
    await page.getByLabel('Algorithm set').selectOption('4')
    await expect(page.getByText('All sessions · 0 problems')).toBeVisible()
    await expect(page.getByText('Past sessions')).toHaveCount(0)
    await click(page, 'Masked')
    await click(page, 'Start 20 problems')
    await page.clock.runFor(3000)
    await expect(page.locator('[data-state]')).toHaveAttribute('data-state', set.cases[5].start.join(''))
    await click(page, 'End session')
    await click(page, 'Full colour')
    await click(page, 'Start 20 problems')
    await page.clock.runFor(3000)
    await expect(page.locator('[data-state]')).toHaveAttribute('data-state', set.cases[8].start.join(''))
    await click(page, 'End session')
  }
})

test('A saved report groups repeated misses and links to the right lesson or standalone trigger', async ({
  page
}) => {
  const attempts = [1, 4].flatMap((stage) => {
    const set = initialContent.sets[stage]
    return [1, 2, 2, 0].map((lesson, i) => {
      const l = set.cases[lesson]
      return {
        id: 'miss-' + stage + '-' + i,
        occurredAtMs: 10000 + i,
        title: l.title,
        physical: false,
        stage,
        lesson,
        start: l.start,
        learning: evidence(initialContent.book, set.name, l, 'review', false, set.id),
        turns: quarters(l.moves).map((token, j) => ({ token, time: 300 + 100 * j })),
        spaced: {
          run: 'run-' + stage,
          number: i + 1,
          assisted: i !== 3,
          grading: 'correctness',
          variant: 'plain',
          badgeGoal: 5
        }
      }
    })
  })
  await page.goto('/')
  await page.evaluate(
    (rows) => localStorage.setItem('attempts', JSON.stringify(rows)),
    attempts.reverse()
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  for (const stage of [1, 4]) {
    const set = initialContent.sets[stage]
    await click(page, 'Spaced repetition')
    await page
      .getByRole('group', { name: 'Algorithm set' })
      .getByRole('button')
      .filter({ hasText: set.name })
      .click()
    await page.getByRole('button', { name: /4 \/ 20 problems/ }).click()
    const list = page.getByRole('group', { name: 'Cases to revisit' }).getByRole('button')
    await expect(list).toHaveCount(2)
    await expect(list.first()).toContainText(set.cases[2].title)
    await expect(list.first()).toContainText('2 misses')
    await expect(list.last()).toContainText('1 miss')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await list.first().click()
    await expect(page.locator('article h2')).toHaveText(set.cases[2].title)
  }
})

test('Physical averages span history pages and survive a rebuild without counting drills or interruptions', async ({
  page
}) => {
  const physical = Array.from({ length: 101 }, (_, i) => ({
    id: 'solve-' + i,
    title: 'Physical solve',
    physical: true,
    start: solved,
    stage: 0,
    lesson: 0,
    turns: [
      { token: 'R', time: 200 },
      { token: "R'", time: 200 + i * 1000 }
    ]
  }))
  const lesson = initialContent.courses[0][0]
  const virtual = {
    ...physical[0],
    id: 'drill',
    physical: false,
    learning: evidence(initialContent.book, 'Cross', lesson, 'solve')
  }
  const partial = { ...physical[0], id: 'partial', interrupted: 'disconnect' }
  await page.goto('/')
  await page.evaluate(
    (attempts) => localStorage.setItem('attempts', JSON.stringify(attempts)),
    [partial, virtual, ...physical.reverse()]
  )
  await page.reload()
  await page.setViewportSize({ width: 390, height: 844 })
  await click(page, 'History')
  const averages = page.getByRole('region', { name: 'Physical solve averages' })
  const check = () => expect(averages.locator('dd')).toHaveText(['98.00 s', '94.50 s', '50.50 s'])
  await expect(averages.locator('dt')).toHaveText(['Ao5', 'Ao12', 'Ao100'])
  await expect(page.locator('.record')).toHaveCount(50)
  await check()
  await click(page, 'Show older attempts')
  await check()
  await page.keyboard.press('u')
  await page.keyboard.press('Shift+u')
  await expect(page.getByText('Follow the scramble')).toBeVisible()
  await check()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  // Simulate an existing profile from before the physical time index.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('cubing-history')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['profiles', 'decks'], 'readwrite')
          const profiles = tx.objectStore('profiles')
          const profile = profiles.get('')
          profile.onsuccess = () => {
            delete profile.result.physicalTimes
            profiles.put(profile.result, '')
            tx.objectStore('decks').clear()
          }
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error)
          db.close()
        }
      })
  )
  await page.reload()
  await click(page, 'History')
  await check()
  await clearHistory(page, true)
  await page.reload()
  await click(page, 'History')
  await check()
})

test('U U′ on the cube advances after a physical solve and in History, preserving setup and timed turns', async ({
  page
}) => {
  await simulateRadio(page)
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.setItem('scramble:', 'v1.club.1')
    sessionStorage.setItem('sensor-start', JSON.stringify({ solved: [0], position: [0] }))
  })
  await click(page, 'Connect cube')
  await page.getByLabel('Up (U)').selectOption('D')
  await pair(page)
  await click(page, 'Train')
  await click(page, 'Physical')
  const g = grip('DF')
  let time = 0
  const play = async (moves: string[]) => {
    for (const t of moves) await emit(page, ganTurn(g.absolute(t)), (time += 150), [0])
  }
  const gesture = ['U', "U'"]
  const tokens = page.locator('.tokens span')
  await expect(tokens.first()).toBeVisible()
  const scramble = await tokens.allTextContents()
  await play(gesture)
  await expect(tokens).toHaveText(scramble)
  const setup = quarters(scramble)
  await play(setup)
  const solve = [...gesture, ...inverse(setup)]
  await play(solve)
  await expect(page.getByText('Solve recorded')).toBeVisible()
  await expect(page.locator('.stats')).toContainText(solve.length + ' turns')
  await play(['U', 'R', "R'", "U'"])
  await expect(page.getByText('Solve recorded')).toBeVisible()
  await play(gesture)
  await expect(page.getByText('Follow the scramble')).toBeVisible()
  await expect(page.locator('article .eyebrow').first()).toHaveText('club · #2')
  await expect(page.locator('.stats')).toContainText('0 turns')
  const second = await tokens.allTextContents()
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(1)
  await play(gesture)
  await expect(tokens).toHaveText(second)
  expect((await firstRecording(page)).turns.map((t) => t.token)).toEqual(solve.map(g.absolute))
})
