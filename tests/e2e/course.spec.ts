import { firstRecording } from '../history.ts'
import { story } from './story.ts'
import { yPrime } from '../../src/lib/grip.ts'
import { viewState } from '../../src/lib/phase.ts'
import { resolve } from '../../src/lib/book.ts'
import { bundled, courses } from '../../src/lib/lessons.ts'
import { apply, solved, colors } from '../../src/lib/cube.ts'
import { test, expect } from '@playwright/test'
import { simulateRadio, emit } from '../radio.ts'

test('Author with the Bluetooth cube, practise a prerequisite and schedule a custom deck', async ({
  page
}) => {
  await simulateRadio(page)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Connect cube')
  await click('Scan for cubes')
  await click('GAN iCarry')
  await click('Courses')
  await click('New course')
  await page.getByLabel('Course title').fill('My insertions')
  await page.getByLabel('Chapter title').fill('Pairing')
  await page.getByLabel('Lesson title').fill('First insert')
  await click('Record from cube')
  for (const m of ['L', 'D', "L'"]) await emit(page, m)
  await click('Stop recording')
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue("R U R'")
  await page.getByLabel('Completion').selectOption('follow')
  await click('Add lesson')
  await page.getByLabel('Lesson title').fill('Second insert')
  await page.getByLabel('Prerequisite').selectOption({ label: 'First insert' })
  await click('Review sets')
  await click('+ Add review set')
  await page.getByLabel('Problems').fill('4')
  await page.getByLabel('Countdown (s)').fill('1')
  await click('Save draft')
  await click('Open My insertions')
  await click('Case library')
  await click('Second insert')
  await expect(page.getByText(/first to earn credit/)).toBeVisible()
  await click('First insert')
  await click('Practice with guidance')
  for (const m of ['L', 'D', "L'"]) await emit(page, m)
  await click('Learn')
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible()
  await click('Spaced repetition')
  await expect(page.getByRole('button', { name: 'Start 4 problems' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'My insertions' })).toBeVisible()
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible()
})

test('Copy Fridrich on a phone and keep the source intact', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await click('Courses')
  await click('Copy CFOP essentials')
  await page.getByLabel('Course title').fill('My cross')
  await page.getByLabel('Lesson title').fill('A different cross')
  await click('Method')
  await expect(page.getByLabel('Method name')).toHaveValue('CFOP')
  await page.getByLabel('Stage name').fill('My cross stage')
  await expect(page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth)).resolves.toBe(
    true
  )
  await click('Save draft')
  await click('Open My cross')
  await expect(page.getByRole('heading', { name: 'A different cross' })).toBeVisible()
  await click('Courses')
  await click('Open CFOP essentials')
  await expect(page.getByRole('heading', { name: 'Align a white edge' })).toBeVisible()
  await expect(page.locator('body').evaluate((d) => d.scrollWidth <= innerWidth)).resolves.toBe(true)
})

test('Scrub a failing scramble, repair it and compare an alternative against the same start', async ({
  page
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  await page.goto('/')
  await click('Notation')
  const preview = page.getByRole('group', { name: 'Move preview' })
  const cube = preview.locator('[data-state]')
  const position = (moves: string[]) => expect(cube).toHaveAttribute('data-state', apply(moves).join(''))
  await expect(preview).toContainText('mix the other pieces')
  await click('Close')
  await click('Courses')
  await click('New course')
  await click('Custom scramble')
  const field = page.getByLabel('Scramble from solved')
  await field.fill('R U X')
  await expect(preview).toContainText('Check scramble move 3')
  await click('Scramble move 2 · U')
  await position(['R', 'U'])
  await field.fill('R U')
  await expect(button('Save draft')).toBeDisabled()
  await expect(preview).toContainText('target stickers')
  await click('From solved')
  await position([])
  await click('Next turn')
  await position(['R'])
  await click('Lesson start')
  await position(['R', 'U'])
  await click('Last position')
  await position(['R', 'U', 'R', 'U', "R'"])
  await click('Previous turn')
  await position(['R', 'U', 'R', 'U'])
  await click('Use inverse scramble')
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue("U' R'")
  await click('Play scramble')
  await expect(preview).toContainText('Scramble · 2 / 2', { timeout: 3500 })
  await click('Play solution')
  await expect(preview).toContainText('Solution · 2 / 2', { timeout: 3500 })
  await expect(cube).toHaveAttribute('data-state', solved.join(''))
  await click('+ Alternative solution')
  await page.getByLabel('Alternative 1', { exact: true }).fill('U')
  await expect(preview).toContainText('Alternative 1 does not reach')
  await click('Lesson start')
  await position(['R', 'U'])
  await click('Remove alternative')
  await expect(button('Save draft')).toBeEnabled()
  await field.fill('U R2')
  await page.getByLabel('Algorithm', { exact: true }).fill('R2')
  await expect(button('Save draft')).toBeDisabled()
  await page.getByRole('combobox', { name: 'Goal', exact: true }).selectOption('0')
  await expect(button('Save draft')).toBeEnabled()
  await click('Generate from solution')
  await position(['R2'])
})

test('Author an algorithm independently, then pin it to a stage and reuse it in a second course', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('Algorithm library')
  await page.getByLabel('Algorithm category').selectOption({ label: 'Triggers' })
  const search = page.getByLabel('Find an algorithm')
  await search.fill('R′ F R F′')
  await page
    .getByRole('group', { name: 'Algorithm grid' })
    .getByRole('button')
    .filter({ hasText: 'Sledgehammer' })
    .click()
  await expect(page.locator('dialog strong')).toHaveText('Sledgehammer')
  await click('New algorithm')
  await page.getByLabel('Algorithm name').fill('Club edge')
  const field = page.getByLabel('Algorithm', { exact: true })
  await field.pressSequentially('U F2')
  await click('Save algorithm')
  await page.reload()
  await click('Courses')
  await click('New course')
  await click('Method')
  await click('Add algorithm to this stage')
  await click('Fits goal only')
  await search.fill('Club edge')
  await page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button').click()
  await click('Add lesson to New chapter')
  await expect(page.getByRole('combobox', { name: 'Goal', exact: true })).toHaveValue('0')
  await expect(field).toHaveValue('U F2')
  await click('Save draft')
  await click('New course')
  await click('Choose algorithm')
  await page.getByLabel('Algorithm source').selectOption({ label: 'Mine' })
  await page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button').click()
  await click('Use algorithm')
  await expect(field).toHaveValue('U F2')
  await field.fill('F2')
  await click('Save to algorithm library')
  await page.getByLabel('Algorithm name').fill('My variant')
  await click('Save algorithm')
  await click('Cancel')
  await click('Algorithm library')
  await search.fill('Club edge')
  await click('List')
  await expect(page.locator('dialog strong')).toHaveText('Club edge')
  await expect(page.getByRole('group', { name: 'Move preview' })).toContainText('Solution · 0 / 2')
})

test('Record a scramble and save a second solution from the cube without changing the primary', async ({
  page
}) => {
  await simulateRadio(page)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Connect cube')
  await click('Scan for cubes')
  await click('GAN iCarry')
  await click('Courses')
  await click('New course')
  await click('Record scramble')
  for (const m of ['L', 'L']) await emit(page, m)
  await click('Stop recording')
  await expect(page.getByLabel('Scramble from solved')).toHaveValue('R2')
  await click('Use inverse scramble')
  await click('+ Alternative solution')
  await click('Choose algorithm')
  await click('New algorithm')
  await page.getByLabel('Algorithm name').fill('Half turn with a pause')
  await click('Record from cube')
  // R2 can also be executed as R U U′ R.
  for (const m of ['L', 'D', "D'", 'L']) await emit(page, m)
  await click('Stop recording')
  await click('Save algorithm')
  await click('Use as alternative 1')
  await expect(page.getByLabel('Alternative 1', { exact: true })).toHaveValue("R U U' R")
  await page.getByLabel('Preview solution').selectOption({ label: 'Primary' })
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue('R2')
  await click('Save draft')
  await click('Edit')
  await page.getByLabel('Preview solution').selectOption({ label: 'Alternative 1' })
  await expect(page.getByLabel('Alternative 1', { exact: true })).toHaveValue("R U U' R")
  await expect(page.getByLabel('Scramble from solved')).toHaveValue('R2')
})

test('Group aliases, edit whole cubies and practise with a legal mixed background', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.locator('dialog')
  const cube = dialog.locator('[data-state]')
  await page.goto('/')
  await click('Courses')
  await click('Algorithm library')
  await click('List')
  await expect(dialog).toContainText('413 algorithms')
  for (const name of ['Reverse insert', 'Reverse sexy', 'Right insert']) {
    await dialog.getByRole('button', { name: new RegExp('^' + name + ' ') }).click()
    await expect(cube).toHaveAttribute('data-focus', '14,10,12,24,40,6')
  }
  await page.getByLabel('Algorithm use').selectOption({ label: 'Insert on the right · F2L' })
  await expect(cube).toHaveAttribute('data-focus', '14,10,12,24,40,6')
  await dialog.locator('summary').click()
  await click('DFR cubie on Down')
  await expect(page.getByRole('button', { name: 'DFR cubie on Front' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await expect(cube).toHaveAttribute('data-focus', '10,12,24,40,6')
  await click('Save mask')
  await page.reload()
  await click('Courses')
  await click('Algorithm library')
  await click('List')
  await expect(cube).toHaveAttribute('data-focus', '10,12,24,40,6')
  await click('Practice algorithm')
  await dialog.getByLabel('Other cubies').selectOption('scrambled')
  const start = (await cube.getAttribute('data-state'))!
  await expect(cube).not.toHaveAttribute('data-focus', /.+/)
  const turns = ['R', 'U', "R'"]
  const end = apply(turns, Array.from(start, Number))
  expect(end).not.toEqual(solved)
  for (const turn of turns) await dialog.getByRole('button', { name: turn, exact: true }).click()
  await expect(cube).toHaveAttribute('data-state', end.join(''))
  await expect(dialog).toContainText('Solved!')
  await click('Try again')
  await expect(cube).not.toHaveAttribute('data-state', start)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true)
})

test('A picked mask survives reload and randomized virtual practice still awards credit', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('New course')
  await click('Choose algorithm')
  await page.getByLabel('Algorithm category').selectOption({ label: 'F2L' })
  await page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button').first().click()
  await click('Use algorithm')
  await click('Save draft')
  await click('Open New course')
  await page.reload()
  const cube = page.locator('[data-state]')
  await expect(cube).toHaveAttribute('data-focus', '14,10,12,24,40,6')
  await page.getByLabel('Other cubies').selectOption('scrambled')
  await click('Train this case')
  const start = (await cube.getAttribute('data-state'))!
  const moves = ['R', 'U', "R'"]
  for (const turn of moves) await click(turn)
  await expect(cube).toHaveAttribute('data-state', apply(moves, Array.from(start, Number)).join(''))
  await expect(page.getByText('Case complete')).toBeVisible()
  await expect.poll(async () => (await firstRecording(page))?.start.join('')).toEqual(start)
  await click('Retry')
  await expect(cube).not.toHaveAttribute('data-state', start)
  await click('Learn')
  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible()
})

test('Spaced practice keeps one shuffled background for the entire problem', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await page.getByRole('dialog').getByLabel('Other cubies').selectOption('scrambled')
  await click('New course')
  await click('Review sets')
  await click('+ Add review set')
  await page.getByLabel('Countdown (s)').fill('1')
  await page.getByLabel('Problems').fill('2')
  await click('Save draft')
  await click('Open New course')
  await click('Spaced repetition')
  const shuffle = page.getByRole('button', { name: 'Shuffled', exact: true })
  await expect(shuffle).toHaveAttribute('aria-pressed', 'true')
  await click('Start 2 problems')
  const cube = page.locator('[data-state]')
  await expect(cube).toBeVisible({ timeout: 3500 })
  const start = (await cube.getAttribute('data-state'))!
  expect(start).not.toBe(apply(['R', "U'", "R'"]).join(''))
  await expect(cube.locator('.sticker.muted')).toHaveCount(0)
  await expect(shuffle).toHaveCount(0)
  await expect(page.getByRole('button', { name: /masked/i })).toHaveCount(0)
  await expect(cube).toHaveAttribute('data-state', start)
  await click('R')
  await expect(cube).toHaveAttribute('data-state', apply(['R'], Array.from(start, Number)).join(''))
  await click('U')
  await click("R'")
  await expect(page.getByText('Solved!', { exact: true })).toBeVisible()
  await expect.poll(async () => (await firstRecording(page))?.start.join('')).toEqual(start)
  await expect(cube).toBeVisible({ timeout: 4000 })
  await expect(cube).not.toHaveAttribute('data-state', start)
  await expect(cube.locator('.sticker.muted')).toHaveCount(0)
  expect((await firstRecording(page)).spaced?.variant).toBe('shuffled')
})

test('Yellow cross drills show only the four U edge stickers and centres', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('Algorithm library')
  await click('List')
  await page.getByLabel('Algorithm category').selectOption({ label: 'OLL' })
  const dialog = page.locator('dialog')
  const cube = dialog.locator('[data-state]')
  for (const name of ['Dot', 'L shape', 'Line']) {
    await dialog.getByRole('button', { name: new RegExp('^' + name + ' ') }).click()
    await expect(cube.locator('.sticker.muted')).toHaveCount(44)
    await expect(cube.locator('.sticker[fill="' + colors[0] + '"]')).toHaveCount(5)
  }
  await click('Practice algorithm')
  for (const turn of ['F', 'R', 'U', "R'", "U'", "F'"]) {
    await dialog.getByRole('button', { name: turn, exact: true }).click()
    await expect(cube.locator('.sticker.muted')).toHaveCount(44)
    await expect(cube.locator('.sticker[fill="' + colors[0] + '"]')).toHaveCount(5)
  }
  await expect(dialog).toContainText('Solved!')
})

test('Recognise an algorithm in the grid, practise it and return to the same page', async ({
  page
}, info) => {
  const s = story(page, info, 'algorithm-grid', 'Browse algorithms by starting position')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const grid = dialog.getByRole('group', { name: 'Algorithm grid' })
  const cards = grid.getByRole('button')
  const line = cards.filter({ hasText: 'Line' })
  const checkPage = async () => {
    await expect(grid.locator('[data-face]')).toHaveCount(0)
    await expect(cards.last()).toBeInViewport({ ratio: 1 })
    expect(
      await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight)
    ).toBe(true)
  }
  const checkLine = async () => {
    await expect(line).toContainText("F R U R' U' F'")
    await expect(line.locator('[data-state]')).toHaveAttribute(
      'data-state',
      courses[2][0].start.join('')
    )
    await expect(line.locator('.sticker.muted')).toHaveCount(21)
    await checkPage()
  }
  await s.step(
    'cases',
    'Compare the starting cubes, names and moves in the library',
    async () => {
      await page.goto('/')
      await click('Courses')
      await click('Algorithm library')
      await expect(page.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    },
    async () => {
      await expect(cards.nth(7)).toBeVisible()
      await expect(dialog).toContainText(`1–${await cards.count()} of 413 algorithms`)
      await checkPage()
      expect(await cards.first().innerText()).toBe("Triggers\nR U R'\nRight insert")
      await expect(cards.first().locator('.sticker')).toHaveCount(27)
      await expect(cards.first().locator('[data-state]')).toHaveAttribute(
        'data-state',
        apply(['R', "U'", "R'"]).join('')
      )
      await expect(cards.first().locator('.sticker.muted')).toHaveCount(18)
      await expect(
        cards.filter({ hasText: 'Align a white edge' }).locator('.sticker.muted')
      ).toHaveCount(21)
    }
  )
  await click('Next page')
  const desktopCount = await cards.count()
  const anchor = await cards.first().locator('b').innerText()
  await page.setViewportSize({ width: 568, height: 320 })
  await expect(cards).toHaveCount(3)
  await expect(grid).toContainText(anchor)
  await checkPage()
  await page.setViewportSize({ width: 1240, height: 920 })
  await expect(cards).toHaveCount(desktopCount)
  await expect(cards.first().locator('b')).toHaveText(anchor)
  expect(
    await grid.locator('.notation').evaluateAll((nodes) =>
      nodes.some((n) => {
        const style = getComputedStyle(n)
        return (
          n.scrollWidth > n.clientWidth &&
          n.getAttribute('title') === n.textContent &&
          style.whiteSpace === 'nowrap' &&
          style.textOverflow === 'ellipsis' &&
          style.overflow === 'hidden'
        )
      })
    )
  ).toBe(true)
  const card = cards.last()
  const title = await card.locator('b').innerText()
  const state = await card.locator('[data-state]').getAttribute('data-state')
  await card.click()
  await expect(dialog.locator('strong')).toHaveText(title)
  await expect(dialog.locator('[data-state]')).toHaveAttribute('data-state', state!)
  await expect(dialog.locator('[data-face]')).toHaveCount(3)
  await click('Back to grid')
  await expect(card).toBeFocused()
  await expect(card).toBeInViewport()
  await expect(card.locator('b')).toHaveText(title)
  await s.step(
    'mobile',
    'Find the yellow line among the OLL cases on a phone',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByLabel('Algorithm category').selectOption('OLL')
      await page.getByLabel('Find an algorithm').fill('Line')
      await expect(cards).toHaveCount(1)
      await page.getByLabel('Find an algorithm').clear()
      await expect(cards).toHaveCount(6)
    },
    checkLine
  )
  await line.click()
  await click('Practice algorithm')
  await expect(dialog.locator('[data-state]')).toHaveAttribute(
    'data-state',
    courses[2][0].start.join('')
  )
  await click('Back to grid')
  await checkLine()
  await click('List')
  await expect(dialog.locator('strong')).toHaveText('Line')
  s.finish()
})

test('Hover previews each turn and follows long notation without moving the grid', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('Algorithm library')
  await expect(page.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const grid = page.getByRole('group', { name: 'Algorithm grid' })
  const cards = grid.getByRole('button')
  await cards.first().hover()
  await page.clock.runFor(100)
  await cards.nth(1).hover()
  await page.clock.runFor(330)
  await expect(grid.locator('[data-motion]')).toHaveCount(1)
  await expect(cards.nth(1).locator('[aria-current=step]')).toHaveText('R')
  const geometry = () =>
    cards
      .nth(1)
      .locator('.sticker')
      .evaluateAll((tiles) => tiles.map((el) => el.parentElement!.getAttribute('transform')))
  const before = await geometry()
  await page.clock.runFor(170)
  expect(await geometry()).not.toEqual(before)
  await page.mouse.move(0, 0)
  await expect(grid.locator('[data-motion]')).toHaveCount(0)

  await page.getByLabel('Find an algorithm').fill('N permutation · 1')
  await expect(cards).toHaveCount(1)
  const cube = cards.locator('[data-state]')
  const line = cards.locator('.notation')
  const moves = (await line.innerText()).split(' ')
  const initial = (await cube.getAttribute('data-state'))!
  const focus = await cube.getAttribute('data-focus')
  await cards.hover()
  await page.clock.runFor(500)
  for (const [i, token] of moves.entries()) {
    if (i) await page.clock.runFor(700)
    const word = line.locator('[aria-current=step]')
    await expect(word).toHaveText(token)
    await expect(word).toHaveCSS('font-weight', '700')
    await expect(cube).toHaveAttribute(
      'data-state',
      apply(moves.slice(0, i + 1), Array.from(initial, Number)).join('')
    )
    if (focus) await expect(cube).toHaveAttribute('data-focus', focus)
  }
  await expect
    .poll(() => line.evaluate((n) => n.scrollWidth - n.clientWidth - n.scrollLeft))
    .toBeLessThanOrEqual(1)
  await expect(cube).toHaveAttribute('data-state', solved.join(''))
  await page.clock.runFor(1300)
  await expect(line.locator('[aria-current=step]')).toHaveText(moves.at(-1)!)
  expect(await page.getByRole('dialog').evaluate((d) => d.scrollTop)).toBe(0)
  await page.mouse.move(0, 0)
  await expect(cube).toHaveAttribute('data-state', initial)
  await expect(line.locator('[aria-current=step]')).toHaveCount(0)
  await expect(line).toHaveCSS('text-overflow', 'ellipsis')
  expect(await line.evaluate((n) => n.scrollLeft)).toBe(0)
  await cards.hover()
  await page.clock.runFor(500)
  await expect(line.locator('[aria-current=step]')).toHaveText(moves[0])
  await cards.click()
  await expect(page.getByRole('dialog').locator('[data-state]')).toHaveAttribute('data-state', initial)
})

test('Grid thumbnails use the lesson scramble when choosing a solution', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('New course')
  await click('Custom scramble')
  await page.getByLabel('Scramble from solved').fill('U F2')
  await click('Choose algorithm')
  await expect(page.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const cards = page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button')
  await expect(cards.nth(2)).toBeVisible()
  for (const index of [0, 1, 2])
    await expect(cards.nth(index).locator('[data-state]')).toHaveAttribute(
      'data-state',
      apply(['U', 'F2']).join('')
    )
  await page.getByLabel('Find an algorithm').fill('Reverse insert')
  await expect(cards).toHaveCount(1)
  await cards.click()
  await click('Use algorithm')
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue("R U' R'")
  await expect(page.getByLabel('Scramble from solved')).toHaveValue('U F2')
})

test('Learn, guided practice and training keep the same case. Algorithms opens the grid directly', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Case library')
  await page.getByLabel('Find a case').fill('Sune')
  await click('Sune')
  for (const [tab, title] of [
    ['Practice', 'Guided practice'],
    ['Train', 'Timed drill'],
    ['Learn', 'CFOP essentials']
  ]) {
    await click(tab)
    await expect(page.locator('nav [aria-current=page]')).toHaveText(tab)
    await expect(page.locator('h1')).toHaveText(title)
    await expect(page.getByRole('heading', { name: 'Sune', exact: true })).toBeVisible()
  }
  await click('Algorithms')
  await expect(page.getByRole('group', { name: 'Algorithm grid' })).toBeVisible()
  await click('Close')
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Learn')
  await click('Train')
  await click('Spaced repetition')
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Train')
})

test('Try turns from any editor position without overwriting recorded moves', async ({ page }) => {
  await simulateRadio(page)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  for (const b of ['Connect cube', 'Scan for cubes', 'GAN iCarry', 'Courses', 'New course', 'Next turn'])
    await click(b)
  const cube = page.locator('dialog [data-state]')
  const anchor = (await cube.getAttribute('data-state'))!
  await emit(page, 'D')
  await expect(cube).toHaveAttribute('data-state', apply(['U'], Array.from(anchor, Number)).join(''))
  await click('Undo turn')
  await expect(cube).toHaveAttribute('data-state', anchor)
  await page.keyboard.press('r')
  await expect(cube).toHaveAttribute('data-state', apply(['R'], Array.from(anchor, Number)).join(''))
  await click('Reset preview')
  await expect(cube).toHaveAttribute('data-state', anchor)
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue("R U R'")
  await click('Record from cube')
  await emit(page, 'D')
  await expect(cube).toHaveAttribute('data-state', apply(['U']).join(''))
  await click('Stop recording')
  await click('Record scramble')
  await emit(page, 'L')
  await expect(cube).toHaveAttribute('data-state', apply(['R']).join(''))
  await click('Stop recording')
  await expect(page.getByLabel('Scramble from solved')).toHaveValue('R')
})

test('F2L free solutions can differ from the written moves but must repair any disturbed slot', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Algorithms')
  await page.getByLabel('Algorithm category').selectOption('F2L')
  await page.getByLabel('Find an algorithm').fill('Insert on the right')
  await page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button').first().click()
  await click('Practice algorithm')
  await click('Any solution')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Other cubies').selectOption('scrambled')
  const turn = async (t: string) => dialog.getByRole('button', { name: t, exact: true }).click()
  // Solve FR while ejecting the hidden FL pair. The case must stay open.
  for (const t of ['R', "L'", 'U', 'L', "R'"]) await turn(t)
  await expect(dialog.getByRole('status')).toHaveText('To finish · FL')
  for (const t of ["L'", "U'", 'L']) await turn(t)
  await expect(dialog.getByRole('status')).toHaveText('Solved!')
  await click('Exact moves')
  await turn("L'")
  await expect(dialog.getByRole('status')).toContainText('Undo with')
})

test('Preview a free face in the editor, then train the saved lesson with a matching hint', async ({
  page
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.25
  })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Courses')
  await click('New course')
  await page.getByLabel('Course title').fill('Free face test')
  const face = page.getByRole('combobox', { name: 'Free face', exact: true })
  await expect(face).toHaveValue('')
  await face.selectOption('B')
  const base = apply(['R', "U'", "R'"])
  const expected = apply(['B'], base)
  const preview = page.locator('dialog [data-state]')
  for (const turn of ['B', 'B2', "B'", '']) {
    await page.getByLabel('Preview adjustment').selectOption(turn)
    await expect(preview).toHaveAttribute('data-state', (turn ? apply([turn], base) : base).join(''))
    await click('Last position')
    await expect(preview).toHaveAttribute('data-state', solved.join(''))
  }
  await expect(page.getByLabel('Algorithm', { exact: true })).toHaveValue("R U R'")
  await click('Save draft')
  await click('Open Free face test')
  await page.reload()
  const cube = page.locator('[data-state]')
  await expect(cube).toHaveAttribute('data-state', base.join(''))
  await click('Train')
  await expect(cube).toHaveAttribute('data-state', expected.join(''))
  await click('Show solution')
  await expect(page.locator('.tokens span')).toHaveText(["B'", 'R', 'U', "R'"])
  await click('Practice')
  await expect(cube).toHaveAttribute('data-state', base.join(''))
})

test('Spaced practice accepts both listed insertions and rejects an unlisted solve', async ({
  page
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Courses')
  await click('New course')
  await page.getByLabel('Course title').fill('Alternative drills')
  const primary = courses[1].find((c) => c.title.startsWith('F2L 5a ·'))!.moves
  const other = courses[1].find((c) => c.title.startsWith('F2L 5b ·'))!.moves
  await page.getByRole('combobox', { name: 'Goal', exact: true }).selectOption('pair')
  await page.getByLabel('Algorithm', { exact: true }).fill(primary.join(' '))
  await click('+ Alternative solution')
  await page.getByLabel('Alternative 1', { exact: true }).fill(other.join(' '))
  await click('Review sets')
  await click('+ Add review set')
  await page.getByLabel('Problems').fill('3')
  await page.getByLabel('Countdown (s)').fill('1')
  await click('Save draft')
  await click('Open Alternative drills')
  await page.getByLabel('Preferred algorithm').selectOption('1')
  await click('Spaced repetition')
  await click('Start 3 problems')
  for (const [i, steps] of [primary, other, ['D', "D'", ...primary]].entries()) {
    await page.clock.runFor(1000)
    for (const t of steps) {
      for (const turn of t.endsWith('2') ? [t[0] + "'", t[0] + "'"] : [t]) {
        await click(turn)
        if (i < 2) await expect(page.getByText(/Undo with/)).toHaveCount(0)
      }
    }
    await expect(page.getByRole('status')).toContainText(i === 2 ? 'Wrong moves' : 'Correct')
    await page.clock.runFor(1400)
  }
  await expect(page.getByText('2 / 3', { exact: true })).toBeVisible()
  await click('Learn')
  await page.getByLabel('Preferred algorithm').selectOption('0')
  await click('Spaced repetition')
  await page.getByRole('button', { name: /3 \/ 3 problems/ }).click()
  await expect(page.getByText('2 / 3', { exact: true })).toBeVisible()
})

test('Author one required facelet, reload it and solve by placing a different yellow edge', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('New course')
  await page.getByLabel('Algorithm', { exact: true }).fill('R')
  await expect(page.getByRole('combobox', { name: 'Goal', exact: true })).toHaveValue('mask')
  const dialog = page.getByRole('dialog')
  await dialog.locator('summary').filter({ hasText: 'Edit mask' }).click()
  await click('Facelets')
  await click('Clear')
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled()
  await click('Up sticker 6')
  await expect(dialog).toContainText('1 of 48 facelets')
  await expect(dialog.getByRole('button', { name: 'Right sticker 2' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await click('Save draft')
  await click('Open New course')
  await page.reload()
  const cube = page.locator('[data-state]')
  await expect(cube.locator('.sticker.muted')).toHaveCount(47)
  await click('Train this case')
  await click('U')
  await expect(page.getByText('Case complete')).toBeVisible()
  await expect(cube).toHaveAttribute('data-state', apply(["R'", 'U']).join(''))
})

test('Sune recognition varies side colours, protects F2L and grades the visible scrambled cube', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('Algorithm library')
  const dialog = page.getByRole('dialog')
  await page.getByLabel('Algorithm category').selectOption('OLL')
  await click('List')
  await dialog
    .getByRole('button', { name: /^Sune / })
    .first()
    .click()
  const cube = dialog.locator('[data-state]')
  await expect(cube.locator('.sticker.muted')).toHaveCount(40)
  await expect(cube.locator('.sticker[fill="' + colors[0] + '"]')).toHaveCount(9)
  await click('Practice algorithm')
  await click('Any solution')
  await dialog.getByLabel('Other stickers').selectOption('scrambled')
  const start = Array.from((await cube.getAttribute('data-state'))!, Number)
  const sune = courses[2][3]
  expect(start).not.toEqual(sune.start)
  expect(start.map((c) => c === 0)).toEqual(sune.start.map((c) => c === 0))
  const turn = (t: string) => dialog.getByRole('button', { name: t, exact: true }).click()
  await turn('D')
  for (const m of sune.moves) for (const q of m.endsWith('2') ? [m[0], m[0]] : [m]) await turn(q)
  await expect(dialog.getByRole('status')).toContainText('remaining')
  await turn("D'")
  await expect(dialog.getByRole('status')).toHaveText('Solved!')
  const end = apply(sune.moves, start)
  expect(end).not.toEqual(solved)
  expect(end.slice(0, 9)).toEqual(solved.slice(0, 9))
  await expect(cube).toHaveAttribute('data-state', end.join(''))
})

test("Alex's F2L opens the current pair's cumulative set and accepts repeated U turns", async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.addInitScript(() => {
    Math.random = () => 0.25
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await click('Courses')
  await click("Open Alex's F2L")
  const sets = page.getByRole('combobox', { name: 'Algorithm set' })
  await click('Spaced repetition')
  await expect(sets.locator('option')).toHaveCount(22)
  await expect(sets.locator('option:checked')).toHaveText('01 · Joins · 2 cases')
  await click('Start 20 problems')
  await page.clock.runFor(3000)
  const right = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[0][0]
  const start = apply(['U'], right.start)
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', start.join(''))
  await page.clock.runFor(420)
  const moves = ['U', 'U', 'U', ...right.moves]
  for (const move of moves) {
    await click(move)
    await expect(page.getByText(/Undo with/)).toHaveCount(0)
  }
  await expect(page.getByRole('status')).toContainText('Correct')
  await click('End session')
  const saved = await firstRecording(page)
  expect(saved.start).toEqual(start)
  expect(saved.turns.map((t) => t.token)).toEqual(moves)
  expect(saved.turns[0].time).toBe(420)
  await click('Choose set')
  await click('Learn')
  await page.getByLabel('Join & Insert lesson').selectOption('2')
  await click('Spaced repetition')
  await expect(sets.locator('option:checked')).toHaveText('02 · Inserts · 4 cases')
  await expect(page.getByText('Review 2 cases from')).toContainText(
    '11 · Right Insert and 11m · Front Insert'
  )
  await expect(page.getByText(/as many times as you need/)).toContainText('Turn U')
  // Choose the third card (Right Insert) and deal it with a U2 offset.
  await page.evaluate(() => {
    const draws = [0.7, 0.7, 0.1, 0.7, 0.5]
    Math.random = () => draws.shift() ?? 0.5
  })
  await click('Start 20 problems')
  await page.clock.runFor(3000)
  const insert = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[0][2]
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply(['U2'], insert.start).join('')
  )
  for (const t of ['R', 'U', 'U', "R'"]) {
    await click(t)
    await expect(page.getByText(/Undo with/)).toHaveCount(0)
  }
  await expect(page.getByRole('status')).toContainText('Correct')
  // The two new insertions come first. Of the joins, only Front Join is
  // unseen because Right Join was practised in the previous set.
  const expanded = resolve(bundled.find((b) => b.id === 'alex-f2l')!).sets[1]
  for (const index of [3, 1]) {
    await page.clock.runFor(4400)
    await expect(page.locator('[data-state]')).toHaveAttribute(
      'data-state',
      apply(['U2'], expanded.cases[index].start).join('')
    )
    if (index === 3) for (const move of ['U', "F'", 'U', 'F']) await click(move)
  }
  await click('End session')
  await expect(page.getByText('2 / 2', { exact: true })).toBeVisible()
  await expect(page.getByText('All sessions · 2 problems')).toBeVisible()
  await click('Choose set')
  await page.setViewportSize({ width: 390, height: 844 })
  await sets.selectOption('21')
  await expect(sets.locator('option:checked')).toContainText('41 cases')
  await expect(page.getByRole('button', { name: 'Start 20 problems' })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('Compare two Joins and two U2s for 10 and 10m, including the back-right grip', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Courses', exact: true }).click()
  await page.getByRole('button', { name: "Open Alex's F2L" }).click()
  await page.locator('.stages button').filter({ hasText: 'Corner in slot' }).click()
  const routes = page.getByRole('group', { name: 'Preferred algorithm' })
  const route = (name: string) => routes.getByRole('region', { name, exact: true })
  await expect(routes.getByRole('region')).toHaveCount(6)
  await expect(route('F/U · Two Joins').locator('.tokens button')).toHaveText("F' U' F U F' U' F".split(' '))
  await expect(route('F/U · Two U2s').locator('.adjustment')).toContainText('Free')
  await expect(route('y′ · Two U2s').locator('.tokens button')).toHaveText("U R' U2 R U2 R' U' R".split(' '))
  await routes.getByRole('button', { name: 'y′ · Two Joins', exact: true }).click()
  await expect(page.getByRole('heading', { name: '10 · UR edge → Back-right Join' })).toBeVisible()
  await page.getByLabel('Corner in slot lesson').selectOption('1')
  await expect(routes.getByRole('region')).toHaveCount(4)
  await expect(route('R/U · Two Joins').locator('.tokens button')).toHaveText("R U R' U' R U R'".split(' '))
  await expect(route('R/U · Two U2s').locator('.tokens button')).toHaveText("U' R U2 R' U2 R U R'".split(' '))
})

test("Case 21 teaches a y′ regrip for virtual controls and Bluetooth", async ({ page }) => {
  await simulateRadio(page)
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click("Open Alex's F2L")
  await page.locator('.stages button').filter({ hasText: 'Apart on top' }).click()
  const routes = page.getByRole('group', { name: 'Preferred algorithm' })
  const mixed = routes.getByRole('region', { name: 'Mixed · R → F' })
  const front = routes.getByRole('region', { name: 'F/U only' })
  const rotated = routes.getByRole('region', { name: 'y′ then R/U' })
  await expect(routes.getByRole('region')).toHaveCount(7)
  const joinFirst = routes.getByRole('region', { name: 'F/U · Join first' })
  await expect(joinFirst.locator('.tokens button')).toHaveText("U2 F' U' F U' F' U F".split(' '))
  await expect(joinFirst.locator('.adjustment')).toContainText('Free')
  await expect(joinFirst).toContainText('7 moves')
  await expect(routes.getByRole('region', { name: 'y′ · Join first' }).locator('.tokens button'))
    .toHaveText("U2 R' U' R U' R' U R".split(' '))
  await page.getByLabel('Apart on top lesson').selectOption('1')
  await expect(routes.getByRole('region')).toHaveCount(4)
  await click('R/U · Join first')
  await click('Practice with guidance')
  await expect(page.locator('.sequence .tokens span')).toHaveText("U2 R U R' U R U' R'".split(' '))
  await expect(page.locator('.moves')).toContainText('0 / 7 moves')
  await click('Learn this case')
  await page.getByLabel('Apart on top lesson').selectOption('0')
  await expect(mixed.locator('.tokens button')).toHaveText("U2 R U R' F' U' F".split(' '))
  await expect(mixed).toContainText('6 moves')
  await expect(mixed.locator('.adjustment')).toContainText('Free')
  await expect(front.locator('.tokens button')).toHaveText("F' U F U2 F' U' F".split(' '))
  const moves = "R' U R U2 R' U' R".split(' ')
  await expect(rotated.locator('.tokens button')).toHaveText(moves)
  for (const route of [mixed, front, rotated]) await expect(route.locator('p')).toBeVisible()
  const lesson = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[2][0]
  const cube = page.locator('.visual [data-state]')
  await click('Play F/U only')
  await page.clock.runFor(750)
  await expect(cube).toHaveAttribute('data-state', apply(["F'"], lesson.start).join(''))
  await expect(front.locator('.tokens .current')).toHaveText("F'")
  await click('Pause F/U only')
  await page.clock.runFor(1000)
  await expect(cube).toHaveAttribute('data-state', apply(["F'"], lesson.start).join(''))
  await click('Play F/U only')
  await page.clock.runFor(750)
  await expect(cube).toHaveAttribute('data-state', apply(["F'", 'U'], lesson.start).join(''))
  await mixed.getByTitle('Go to move 2', { exact: true }).click()
  await page.clock.runFor(1500)
  await expect(cube).toHaveAttribute('data-state', apply(['U2', 'R'], lesson.start).join(''))
  await expect(front.locator('.tokens .current')).toHaveCount(0)
  await rotated.getByRole('button', { name: /Play Back-right Join/ }).click()
  await page.clock.runFor(2300)
  await expect(rotated.locator('.tokens .current')).toHaveText('R')
  await expect(page.locator('.transport')).toContainText('7 / 7')
  await click('Mixed · R → F')
  await click('y′ then R/U')
  const title = '21 · UL edge → Back-right Join or Insert'
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByLabel('Apart on top lesson').locator('option:checked')).toHaveText(title)
  await expect(rotated.getByRole('button', { name: 'y′ then R/U', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(rotated.getByRole('group', { name: 'Back-right Join' })).toBeVisible()
  const start = viewState(lesson.start, yPrime.view)
  await expect(cube).toHaveAttribute('data-state', start.join(''))
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1240, height: 920 })
  await click('Case library')
  await page.getByLabel('Find a case').fill("y′ R′ U R U2 R′ U′ R")
  const card = page.getByRole('button', { name: title })
  await expect(card.locator('.notation')).toHaveText("y' " + moves.join(' '))
  await expect(card.locator('[data-state]')).toHaveAttribute('data-state', start.join(''))
  await card.click()
  await rotated.getByTitle('Go to move 1', { exact: true }).click()
  await expect(cube).toHaveAttribute('data-state', apply(["R'"], start).join(''))
  await click('Practice with guidance')
  await expect(routes).toHaveCount(0)
  const status = page.locator('.review-controls')
  await expect(status).toContainText("Next R'")
  await page.keyboard.press('r')
  await expect(status).toContainText("Undo with R'")
  await click('Reset to start')
  for (const key of ['Shift+r', 'u', 'r', 'u', 'u', 'Shift+r', 'Shift+u', 'r'])
    await page.keyboard.press(key)
  await expect(status).toContainText('Sequence complete')
  await click('Reset to start')
  await click('Connect cube')
  await click('Scan for cubes')
  await click('GAN iCarry')
  // GAN reports D for the trainer's U and F for the original front, now on the right.
  for (const m of ["F'", 'D', 'F', 'D', 'D', "F'", "D'", 'F']) await emit(page, m)
  await expect(status).toContainText('Sequence complete')
})

test('A cached Alex course upgrades on restart and keeps the selected route and training settings', async ({ page }) => {
  const alex = bundled.find((b) => b.id === 'alex-f2l')!
  const active = structuredClone(alex)
  active.version = '5'
  active.chapters[5].steps[2].alternatives = active.chapters[5].steps[2].alternatives!.slice(0, 11)
  const selected = active.chapters[5].steps[2].alternatives![10]
  await page.addInitScript((book) => {
    if (localStorage.getItem('course-library:')) return
    localStorage.setItem('course-library:', JSON.stringify({
      active: book.id, drafts: [], installed: [book],
      places: { [book.id]: {
        version: book.version, step: 'case-15', preferences: { 'case-15': 11 },
        training: { 'through-15': { grading: 'correctness', badgeGoal: 7 } }
      } }
    }))
  }, active)
  await page.goto('/')
  const moves = page.locator('.moves .sequence .tokens button')
  await expect(moves).toHaveText(selected)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Compare routes')
  const filters = page.getByRole('group', { name: 'Filter routes by grip' })
  await filters.getByRole('button', { name: 'y′' }).click()
  const shortest = page.locator('.routes section').first()
  await expect(shortest).toContainText('7 moves')
  const rotated = "U2 R2 U2 R U R' U R2".split(' ')
  await expect(shortest.locator('.tokens button')).toHaveText(rotated)
  await shortest.locator('.choose').click()
  await click('Show selected route')
  await expect(moves).toHaveText(rotated)
  await page.reload()
  await expect(moves).toHaveText(rotated)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('course-library:')!))
  expect(saved.installed[0].version).toBe(alex.version)
  expect(saved.places[alex.id].training['through-15'].badgeGoal).toBe(7)
  await page.getByLabel('Longer cases lesson').selectOption('7')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Compare routes')
  await filters.getByRole('button', { name: 'R/U' }).click()
  await click('R/U · Three Joins')
  await click('Show selected route')
  await expect(moves).toHaveText("R U R' U' R U R' U' R U R'".split(' '))
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test("Alex's longer cases pause at learned positions and keep free alignment separate", async ({
  page
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Courses', exact: true }).click()
  await page.getByRole('button', { name: "Open Alex's F2L" }).click()
  await expect(page.getByRole('heading', { name: '18m · Right Join' })).toBeVisible()
  await page.getByLabel('Join & Insert lesson').selectOption('2')
  await expect(page.locator('.adjustment')).toContainText('Free')
  await page.getByTitle('Go to move 1', { exact: true }).click()
  await expect(page.locator('.transport')).toContainText('0 / 3')
  await page.locator('.stages button').filter({ hasText: 'Longer cases' }).click()
  await page.getByLabel('Longer cases lesson').selectOption('2')
  await page.getByLabel('Preferred algorithm').selectOption('11')
  await page.getByRole('button', { name: /After 3 · 21 ·/ }).click()
  await expect(page.locator('.transport')).toContainText('3 / 10')
  const lesson = resolve(bundled.find((b) => b.id === 'alex-f2l')!, { 'case-15': 11 }).courses[5][2]
  const position = (count: number) =>
    expect(page.locator('[data-state]')).toHaveAttribute(
      'data-state',
      apply(lesson.moves.slice(0, count), lesson.start).join('')
    )
  await position(4)
  const join = page.getByRole('group', { name: 'Right Join', exact: true })
  await expect(join.locator('.tokens button')).toHaveText(['R', 'U', "R'"])
  await join.getByRole('button', { name: 'Play Right Join · 6–8' }).click()
  await position(5)
  await page.clock.runFor(3200)
  await position(8)
  await join.getByTitle('Go to move 7').click()
  await position(7)
  await page.getByLabel('Longer cases lesson').selectOption('3')
  await page.getByRole('button', { name: 'Compare routes', exact: true }).click()
  const picks = page.locator('.routes section')
  await expect(picks.locator('.head small')).toHaveText(['7 moves', '8 moves', '9 moves'])
  await expect(picks.locator('.pick')).toHaveText([/Start here/, /Short insert finish/, /Try for speed/])
  await picks.last().locator('.choose').click()
  await page.getByRole('button', { name: 'Show selected route' }).click()
  await expect(page.getByText(/9 counted moves/)).toBeVisible()
  await expect(page.locator('.checkpoint')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  for (const name of ['Beside each other', 'Apart on top', 'Corner in slot', 'Edge in slot']) {
    await page.locator('.stages button').filter({ hasText: name }).click()
    await expect(page.getByLabel(name + ' lesson')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  }
})

test('Case grid searches alternatives, keeps the original setup and follows the preferred solution on a phone', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await click('Courses')
  await click("Open Alex's F2L")
  await click('Case library')
  const grid = page.getByRole('group', { name: 'Case grid' })
  await expect(grid.getByRole('button')).toHaveCount(6)
  await click('Next page')
  await expect(page.getByRole('dialog')).toContainText('7–12 of 41 cases')
  await page.getByLabel('Case chapter').selectOption({ label: 'Longer cases' })
  const query = page.getByLabel('Find a case')
  await query.fill('no such case')
  await expect(page.getByRole('status')).toContainText('No matching cases')
  const lesson = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[5][2]
  const alternate = lesson.alternatives![0].join(' ')
  await query.fill(alternate.replaceAll(' ', '').replaceAll("'", '′'))
  const card = grid.getByRole('button', { name: lesson.title, exact: true })
  await expect(card.locator('[data-state]')).toHaveAttribute('data-state', lesson.start.join(''))
  await expect(card.locator('.notation')).toHaveText(lesson.moves.join(' '))
  await click('List')
  await click(lesson.title)
  await page.getByLabel('Preferred algorithm').selectOption('1')
  await click('Case library')
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(card.locator('.notation')).toHaveText(alternate)
  await expect(card.locator('[data-state]')).toHaveAttribute('data-state', lesson.start.join(''))
  expect(
    await page
      .locator('dialog')
      .evaluate((d) => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight)
  ).toBe(true)
})

test('Triggers keep their source examples and spaced set while another course is active', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('Open Roux foundations')
  await page.locator('.stages button').filter({ hasText: 'CMLL' }).click()
  const original = await page.locator('article h2').innerText()
  await click('Triggers')
  await click('Sledgehammer')
  await click('Practice with guidance')
  for (const move of ["R'", 'F', 'R', "F'"]) await click(move)
  await expect(page.locator('.progress')).toContainText('1 / 18')
  await click('Learn this case')
  await click('Next example')
  await click('Next example')
  await click('Train this case')
  await expect(page.locator('article h2')).toHaveText('Diagonal corners')
  await click('Learn')
  await expect(page.locator('article h2')).toHaveText(original)
  await click('Triggers')
  await click('Spaced repetition')
  await expect(
    page.getByRole('group', { name: 'Algorithm set' }).locator('[aria-pressed=true]')
  ).toContainText('Triggers')
  await click('Cases')
  await expect(page.locator('article h2')).toHaveText(original)
  await click('Courses')
  await click("Open Alex's F2L")
  await click('Triggers')
  await expect(page.locator('.progress')).toContainText('1 / 18')
  await click('Cases')
  await expect(page.locator('article .tray .caption')).toHaveText('Right Join')
})

test('Pin an alternative from another course, then reuse the saved lesson from a new draft', async ({
  page
}) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('Courses')
  await click('New course')
  await page.getByLabel('Course title').fill('Joint practice')
  await click('Choose algorithm')
  const source = page.getByLabel('Algorithm source')
  await source.selectOption({ label: "Alex's F2L" })
  const title = '15 · UR edge → Front half turns · Alternative 1'
  await page.getByLabel('Find an algorithm').fill(title)
  const cards = page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button')
  await cards.filter({ has: page.getByText(title, { exact: true }) }).click()
  await click('Use algorithm')
  const field = page.getByLabel('Algorithm', { exact: true })
  const moves = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[5][2].alternatives![0].join(
    ' '
  )
  await expect(field).toHaveValue(moves)
  await page.getByLabel('Lesson title').fill('Club setup')
  await click('Save draft')
  await click('New course')
  await click('Choose algorithm')
  await source.selectOption({ label: 'Joint practice' })
  await expect(cards).toHaveCount(1)
  await expect(cards).toContainText('Club setup')
  await cards.click()
  await click('Use algorithm')
  await expect(field).toHaveValue(moves)
})

test('A perfect session earns only the chosen badge and keeps its grading in history', async ({
  page
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const click = (name: string) => button(name).click()
  await page.goto('/')
  await click('Courses')
  await click('New course')
  await click('Review sets')
  await click('+ Add review set')
  await page.getByLabel('Countdown (s)').fill('1')
  await page.getByLabel('Problems').fill('2')
  const goal = page.getByLabel('Perfect sessions per badge')
  await goal.fill('2')
  await click('Save draft')
  await click('Open New course')
  await click('Spaced repetition')
  await expect(goal).toHaveValue('2')
  await expect(button('Combined')).toBeDisabled()
  await expect(button('Correctness only')).toHaveAttribute('aria-pressed', 'true')
  await click('Correctness only')
  const badges = page.getByRole('group', { name: 'Correctness only badges' }).getByRole('button')
  await expect(badges).toHaveCount(3)
  for (const [i, name] of ['Masked', 'Full colour', 'Shuffled'].entries())
    await expect(badges.nth(i)).toHaveAccessibleName(name)
  await click('Masked')
  await click('Start 2 problems')
  await expect(button('Full colour')).toHaveCount(0)
  for (const wait of [100, 2000]) {
    await page.clock.runFor(1000 + wait)
    await click('R')
    await page.clock.runFor(wait)
    await click('U')
    await click("R'")
    await expect(page.getByRole('status')).toContainText('Correct')
    await expect(page.getByRole('status')).not.toContainText(/recognition|execution/)
    await page.clock.runFor(1400)
  }
  await expect(page.locator('.grade')).toContainText('Perfect session')
  await expect(page.locator('.grade')).toContainText('1 / 2')
  await expect(page.locator('.columns section').first()).toContainText('TPS · 2 samples')
  await click('Choose set')
  await expect(button('Masked')).toContainText('1 / 2')
  await goal.fill('1')
  await expect(button('Masked')).toContainText('Earned')
  for (const name of ['Full colour', 'Shuffled']) await expect(button(name)).toContainText('0 / 1')
  await click('Review goals')
  await expect(page.getByLabel('Execution (TPS)')).toHaveValue('1')
  await click('Accept goals')
  await click('Execution only')
  await expect(button('Masked')).toContainText('0 / 1')
  await click('Full colour')
  await expect(button('Execution only')).toBeDisabled()
  await click('Masked')
  await click('Start 2 problems')
  for (let i = 0; i < 2; i++) {
    await page.clock.runFor(5000)
    for (const m of ['R', 'U', "R'"]) {
      await page.clock.runFor(100)
      await click(m)
    }
    await expect(page.getByRole('status')).toContainText('10.00 TPS')
    await expect(page.getByRole('status')).not.toContainText('recognition')
    await page.clock.runFor(1400)
  }
  await expect(page.locator('.grade')).toContainText('Badge earned')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await click('Spaced repetition')
  await expect(goal).toHaveValue('1')
  await click('Masked')
  await expect(button('Execution only')).toHaveAttribute('aria-pressed', 'true')
  await click('Correctness only')
  await expect(button('Masked')).toContainText('Earned')
  await click('Execution only')
  expect(await page.locator('body').evaluate((d) => d.scrollWidth <= innerWidth)).toBe(true)
  await click('Change goals')
  await page.getByLabel('Execution (TPS)').fill('3')
  await click('Review changes')
  await click('Confirm restart')
  await expect(page.getByText(/ms recognition · 3 TPS/)).toBeVisible()
  await expect(button('Masked')).toContainText('0 / 1')
  await page.getByText('Previous challenges').click()
  await expect(page.locator('.goals details')).toContainText('1 TPS · 1 / 1 · Earned')
  await page.getByRole('button', { name: /2 \/ 2 problems · Execution only/ }).click()
  await expect(page.locator('.grade')).toContainText('Badge earned')
  await expect(page.getByText('Targets · 1 TPS')).toBeVisible()
  await click('Choose set')
  await page.getByRole('button', { name: /2 \/ 2 problems · Correctness only/ }).click()
  await expect(page.locator('.grade')).toContainText('Correctness only')
  await click('Train again')
  await expect(page.locator('.exercise')).toContainText('Correctness only')
  await expect(page.locator('.exercise')).toContainText('Masked')
  await page.clock.runFor(1000)
  await expect(page.locator('[data-state] .sticker.muted').first()).toBeVisible()
})

test('9m teaches and grades the direct double insert', async ({ page }) => {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await click('Courses')
  await click("Open Alex's F2L")
  await page.locator('.stages button').filter({ hasText: 'Corner in slot' }).click()
  await page.getByLabel('Corner in slot lesson').selectOption('3')
  const answer = "R U2 R' F' U2 F"
  await expect(page.locator('.moves .sequence .tokens button')).toHaveText(answer.split(' '))
  await click('Spaced repetition')
  const set = page.getByRole('combobox', { name: 'Algorithm set' })
  await expect(set.locator('option:checked')).toContainText('13 · Corner')
  // Pick the last of 26 new cards, then deal its written setup.
  await page.evaluate(() => {
    let draw = 0
    Math.random = () => ++draw < 26 ? 0.5 : 0
  })
  await click('Start 20 problems')
  await page.clock.runFor(3000)
  const c = resolve(bundled.find((b) => b.id === 'alex-f2l')!).courses[3][3]
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', c.start.join(''))
  for (const token of "R U U R' F' U U F".split(' ')) {
    await click(token)
    await expect(page.getByText(/Undo with/)).toHaveCount(0)
  }
  await expect(page.getByRole('status')).toContainText('Correct')
  await click('End session')
  await page.locator('details').filter({ hasText: answer }).first().locator('summary').first().click()
  await expect(page.getByText(answer, { exact: false }).first()).toBeVisible()
})

test('A cached v7 course applies the move limit to a solved three-Join route', async ({ page }) => {
  const alex = structuredClone(bundled.find((b) => b.id === 'alex-f2l')!)
  alex.version = '7'
  const routes = alex.chapters[5].steps[7].alternatives!
  const index = routes.findIndex((m) => m.join(' ') === "R U R' U' R U R' U' R U R'")
  routes.splice(13, 0, ...routes.splice(index, 1))
  await page.addInitScript((book) => {
    localStorage.setItem('course-library:', JSON.stringify({
      active: book.id, drafts: [], installed: [book],
      places: { [book.id]: { version: book.version, step: 'case-5', preferences: { 'case-5': 14 } } }
    }))
    Math.random = () => 0
  }, alex)
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await expect(page.locator('.moves .count')).toContainText('Too long for Spaced')
  await click('Spaced repetition')
  await expect(page.getByText(/within two moves of optimal/)).toBeVisible()
  await click('Start 20 problems')
  await page.clock.runFor(3000)
  for (const t of "R U R' U' R U R' U' R U R'".split(' ')) await click(t)
  await expect(page.getByRole('status')).toContainText('Too long · 11 moves')
  await click('End session')
  const row = page.locator('details').filter({ hasText: 'Too long · 11 moves' })
  await row.locator('summary').click()
  await expect(row).toContainText('R2 U R2 U R2 U2 R2')
})
