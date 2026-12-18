import { firstRecording, clearHistory } from '../history.ts'
import { test, expect, type Page } from '@playwright/test'
import { story } from './story.ts'
import { emit, simulateRadio } from '../radio.ts'
import { apply, colors, inverse, solved } from '../../src/lib/cube.ts'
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
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('cube', { detail: { kind: 'turn', token: 'U', time: 20, position: [2] } })
    )
  )
  await click(page, 'Use this position as solved')
  await expect(page.getByText(/Solved reference confirmed/)).toBeVisible()
  await expect(page.locator('.tokens span').first()).toBeVisible()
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

import { evidence } from '../../src/lib/book.ts'
import { initialContent } from '../../src/lib/lessons.ts'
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
  await expect(page.getByRole('status')).toContainText('On pace')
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
  await expect(page.getByText('On pace', { exact: true })).toBeVisible()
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
