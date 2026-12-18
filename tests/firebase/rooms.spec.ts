import { admin } from './emulator.mjs'
import { value } from '../../scripts/content.mjs'
import { firstRecording, clearHistory } from '../history.ts'
import { test, expect, type Page } from '@playwright/test'
import { emit, simulateRadio } from '../radio.ts'
import { randomUUID } from 'node:crypto'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function signIn(p: Page, email: string) {
  await click(p, 'Sign in')
  await p.getByLabel('Emulator account').fill(email)
  await click(p, 'Sign in with Google')
  await click(p, 'Back up and continue')
  await expect(p.getByText(/Rooms online/)).toBeVisible()
}
async function login(p: Page, email: string) {
  await signIn(p, email)
  await expect(p.getByText(/Backed up/)).toBeVisible()
}
test('Restore a local solve, practise together, then watch without control', async ({
  page: host,
  browser
}, info) => {
  const guest = await browser.newPage({ baseURL: info.project.use.baseURL })
  const account = randomUUID() + '@example.test'
  for (const p of [host, guest]) {
    p.on('pageerror', (e) => console.log(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 140))
    })
    await p.goto('/')
  }
  await click(host, 'Train')
  for (const t of ['U', 'F', 'F']) await click(host, t)
  await login(host, account)
  await login(guest, randomUUID() + '@example.test')
  await host.getByLabel('Room name').fill('Saturday practice')
  await click(host, 'Public')
  await click(host, 'Open room')
  await guest.getByRole('button', { name: /Saturday practice/ }).click()
  await expect(host.locator('.room-bar')).toContainText('2 in room')
  await click(host, 'U')
  await expect(guest.getByRole('status')).toHaveText('Next F2')
  await click(guest, 'F')
  await click(host, 'F')
  for (const p of [host, guest]) await expect(p.getByRole('status')).toHaveText('Case complete')
  await click(guest, 'Reset for everyone')
  await expect(host.getByRole('status')).toHaveText('Next U')
  await guest.getByLabel('Shared lesson').selectOption({ label: 'Cross III · Route 1' })
  await expect(host.getByRole('heading', { name: 'Cross III · Route 1' })).toBeVisible()
  await click(host, 'B')
  await expect(guest.getByRole('status')).toHaveText('Next U2')
  await guest.getByLabel('Shared lesson').selectOption('2-3')
  await expect(host.getByRole('heading', { name: 'Sune' })).toBeVisible()
  await click(guest, 'Free practice')
  await expect(host.getByRole('status')).toHaveText('Try the case together')
  await Promise.all([click(guest, 'U'), click(host, 'R')])
  for (const p of [host, guest]) await expect(p.getByText(/Recent turns · (U R|R U)$/)).toBeVisible()
  await host.screenshot({ path: info.outputPath('practice.png') })
  await click(host, 'End room')
  await expect(guest.getByRole('button', { name: 'Leave room' })).toHaveCount(0)
  await click(host, 'Rooms')
  await click(host, 'Watch only')
  await click(host, 'Open room')
  await click(guest, 'Rooms')
  await expect(guest.getByText('No public rooms open.')).toBeVisible()
  await guest.getByLabel('Host email').fill(account)
  await click(guest, 'Find room')
  await click(host, 'Train')
  await click(host, 'U')
  await expect(guest.getByText('1 turn')).toBeVisible()
  await expect(guest.getByRole('button', { name: 'U', exact: true })).toHaveCount(0)
  await expect(guest.locator('[data-state]')).toHaveAttribute(
    'data-state',
    (await host.locator('[data-state]').getAttribute('data-state'))!
  )
  await click(guest, 'Leave room')
  await click(guest, 'Rooms')
  await click(guest, 'Sign out')
  await login(guest, account)
  await click(guest, 'Close')
  await click(guest, 'History')
  await expect(guest.locator('.record')).toHaveCount(1)
  await click(guest, 'Rooms')
  await click(guest, 'Sign out')
  await click(guest, 'History')
  await expect(guest.locator('.record')).toHaveCount(0)
  await guest.close()
})

test('Publish a local method and recover a second solver’s stage analysis', async ({
  page: author,
  browser
}, info) => {
  const solver = await browser.newPage({ baseURL: info.project.use.baseURL })
  const id = randomUUID()
  const authorEmail = id + '@example.test'
  const solverEmail = randomUUID() + '@example.test'
  const name = 'Split ' + id.slice(0, 8)
  const openMethods = async (p: Page) => {
    await click(p, 'Train')
    await p.getByTitle('Choose or edit a method').click()
  }
  for (const p of [author, solver]) await p.goto('/')
  await openMethods(author)
  await click(author, 'Duplicate')
  await author.getByLabel('Method name').fill(name)
  await author.getByLabel('Stage name').fill('My cross')
  await click(author, 'R U F')
  await click(author, 'Save method')
  await click(author, 'Use for training')
  await login(author, authorEmail)
  await click(author, 'Close')
  await openMethods(author)
  await expect(author.getByRole('heading', { name })).toBeVisible()
  await click(author, 'Publish')
  await click(author, 'Confirm publication')
  const field = author.getByLabel('Method ID', { exact: true })
  await expect(field).toHaveValue(/^[a-f0-9]{32}$/)
  const ref = await field.inputValue()
  await click(author, 'Use for training')
  await login(solver, solverEmail)
  await click(solver, 'Close')
  await openMethods(solver)
  await expect(solver.getByRole('button', { name: new RegExp(name) })).toHaveCount(1)
  await solver.getByLabel('Find method').fill(ref)
  await click(solver, 'Find by ID')
  await expect(solver.getByLabel('Method ID', { exact: true })).toHaveValue(ref)
  await expect(solver.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)
  await click(solver, 'Use for training')
  for (const t of ['U', 'F', 'F']) await click(solver, t)
  await expect(solver.locator('.splits')).toContainText('My cross')
  await click(solver, 'Rooms')
  await expect(solver.getByText(/Backed up/)).toBeVisible()
  await click(author, 'Rooms')
  await click(author, 'Sign out')
  await login(author, solverEmail)
  await click(author, 'Close')
  await click(author, 'History')
  await expect(author.locator('.record')).toContainText(name)
  await author.locator('.record').click()
  await expect(author.locator('.splits')).toContainText('My cross')
  await author.getByTitle('Choose or edit a method').click()
  await expect(author.getByLabel('Method ID', { exact: true })).toHaveValue(ref)
  await expect(author.getByText(/Allowed moves/)).toHaveText("Allowed moves · U U' U2 R R' R2 F F' F2")
  await expect(author.getByText('No drafts yet.')).toBeVisible()
  await solver.close()
})

test('Motor selection follows the signed-in owner across adapter IDs and stays private', async ({
  page,
  browser
}, info) => {
  const email = randomUUID() + '@example.test'
  const second = await browser.newPage({ baseURL: info.project.use.baseURL })
  const third = await browser.newPage({ baseURL: info.project.use.baseURL })
  async function open(p: Page, account: string, robot: string) {
    await p.addInitScript((id) => {
      let send: (e: unknown) => void
      Object.assign(window, {
        isTauri: true,
        __TAURI_INTERNALS__: {
          transformCallback(cb: typeof send) {
            send = cb
            return 1
          },
          invoke(command: string) {
            if (command === 'history') return Promise.resolve('[]')
            if (command === 'scan') {
              for (const [index, message] of [
                { name: 'GAN-901e', id },
                { name: 'GANicXXX', id: 'a' },
                { name: 'MG3iXXX', id: 'b' }
              ].entries())
                send({ index, message })
              return Promise.resolve()
            }
            if (command === 'stop_scan') return Promise.resolve()
            return Promise.reject(Error(command))
          }
        }
      })
    }, robot)
    await p.goto('/')
    await login(p, account)
    await click(p, 'Close')
    await click(p, 'Train')
    await click(p, 'Physical')
    await click(p, 'Robot session')
    await expect(p.getByRole('button', { name: 'Robot health' })).toBeEnabled()
  }
  await open(page, email, 'first')
  await expect(page.getByText('All claws enabled')).toBeVisible()
  await click(page, 'Robot health')
  await page.getByRole('switch', { name: 'Left motor' }).click()
  await click(page, 'Save health')
  await expect(page.getByText('L off', { exact: true })).toBeVisible()
  await open(second, email, 'second')
  await expect(second.getByText('L off', { exact: true })).toBeVisible()
  await open(third, randomUUID() + '@example.test', 'first')
  await expect(third.getByText('All claws enabled')).toBeVisible()
  await click(second, 'Robot health')
  await second.getByRole('switch', { name: 'Right motor' }).click()
  await click(second, 'Save health')
  await expect(page.getByText('R · L off', { exact: true })).toBeVisible()
  await expect(third.getByText('All claws enabled')).toBeVisible()
  await second.close()
  await third.close()
})

test('Two solvers share the same position, restore and withdraw results independently', async ({
  page,
  browser
}, info) => {
  const guest = await browser.newPage({ baseURL: info.project.use.baseURL })
  const restored = await browser.newPage({ baseURL: info.project.use.baseURL })
  const email = randomUUID() + '@example.test',
    seed = randomUUID()
  const { quarters } = await import('../../src/lib/sequence.ts')
  const { inverse } = await import('../../src/lib/cube.ts')
  async function practice(p: Page, account: string) {
    await p.goto('/')
    await login(p, account)
    await click(p, 'Close')
    await click(p, 'Train')
    await click(p, 'Physical')
    await click(p, 'Sequence')
    await p.getByLabel('Sequence seed').fill(seed)
    await p.getByLabel('Start at scramble').fill('8')
    await click(p, 'Start sequence')
    await expect(p.getByRole('heading', { name: 'Follow the scramble' })).toBeVisible()
    const tokens = await p.locator('.tokens span').allTextContents()
    for (const t of quarters([...tokens, ...inverse(tokens)]))
      await p.keyboard.press((t.endsWith("'") ? 'Shift+' : '') + t[0].toLowerCase())
    await expect(p.getByText('Solve recorded')).toBeVisible()
    await click(p, 'Rooms')
    await expect(p.getByText(/Backed up/)).toBeVisible()
    await click(p, 'Close')
    await click(p, 'Compare results · #8')
    return tokens
  }
  const a = await practice(page, email)
  await page.getByLabel('Solver alias').fill('Alice')
  await click(page, 'Share result')
  await expect(page.getByText('Alice (you)')).toBeVisible()
  expect(await practice(guest, randomUUID() + '@example.test')).toEqual(a)
  await expect(guest.getByText('Alice', { exact: true })).toBeVisible()
  await guest.getByLabel('Solver alias').fill('Bob')
  await click(guest, 'Share result')
  await expect(page.getByText('Bob', { exact: true })).toBeVisible()
  await restored.goto('/')
  await login(restored, email)
  await click(restored, 'Close')
  await click(restored, 'History')
  await restored.locator('.record').first().click()
  await click(restored, 'Compare results · #8')
  await expect(restored.locator('dialog code')).toHaveText(seed)
  await expect(restored.getByText('Bob', { exact: true })).toBeVisible()
  await click(restored, 'Unshare result')
  await expect(guest.getByText('Alice', { exact: true })).toHaveCount(0)
  await click(restored, 'Continue at #9')
  await expect(
    restored
      .locator('article .eyebrow')
      .first()
      .filter({ hasText: seed + ' · #9' })
  ).toBeVisible()
  await guest.close()
  await restored.close()
})

test('An account resumes skipped and named scrambles independently on another device', async ({
  page,
  browser
}, info) => {
  const second = await browser.newPage({ baseURL: info.project.use.baseURL })
  const email = randomUUID() + '@example.test'
  for (const p of [page, second]) {
    await p.goto('/')
    await login(p, email)
    await click(p, 'Close')
    await click(p, 'Train')
    await click(p, 'Physical')
    if (p === page) {
      await click(p, 'New scramble')
      await click(p, 'Sequence')
      await p.getByLabel('Sequence seed').fill('private')
      await p.getByLabel('Start at scramble').fill('15')
      await click(p, 'Start sequence')
    }
  }
  await expect(second.locator('article .eyebrow').first()).toHaveText('cubing · #2')
  await click(second, 'Sequence')
  await click(second, 'Resume private at #15')
  await click(second, 'New scramble')
  await click(page, 'Sequence')
  await expect(page.getByRole('button', { name: 'Resume private at #16' })).toBeVisible()
  await click(page, 'Resume cubing at #2')
  await expect(page.locator('article .eyebrow').first()).toHaveText('cubing · #2')
  await second.close()
})

test('Restore a spaced trigger session on another device', async ({ page, browser }, info) => {
  const account = randomUUID() + '@example.test'
  const other = await browser.newPage({ baseURL: info.project.use.baseURL })
  await page.goto('/')
  await click(page, 'Triggers')
  await click(page, 'Spaced repetition')
  await click(page, 'Recognition only')
  await click(page, 'Shuffled')
  await page.getByLabel('Perfect sessions per badge').fill('3')
  await click(page, 'Start 20 problems')
  await expect(page.locator('[data-state]')).toBeVisible()
  await click(page, 'Hint · counts as failure')
  for (let i = 0; i < 4; i++) {
    const token = await page.locator('.helper b').innerText()
    await click(page, token.endsWith('2') ? token[0] : token)
    if (await page.getByText('Solved!').isVisible()) break
  }
  await expect(page.getByText('Solved!')).toBeVisible()
  await click(page, 'End session')
  await login(page, account)
  await other.goto('/')
  await login(other, account)
  await click(other, 'Close')
  await click(other, 'Triggers')
  await click(other, 'Spaced repetition')
  await expect(other.getByText('All sessions · 1 problem')).toBeVisible()
  await expect(other.getByLabel('Perfect sessions per badge')).toHaveValue('3')
  await expect(other.getByRole('button', { name: 'Recognition only', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await other.getByRole('button', { name: /1 \/ 20 problems/ }).click()
  await expect(other.getByText('Assisted', { exact: true })).toBeVisible()
  await expect(other.locator('.grade')).toContainText('Recognition only · Shuffled')
  await expect(other.locator('.columns section').first()).not.toContainText('Execution')
  await click(other, 'Rooms')
  await click(other, 'Sign out')
  await click(other, 'Learn')
  await click(other, 'Triggers')
  await click(other, 'Spaced repetition')
  await expect(other.getByText('All sessions · 0 problems')).toBeVisible()
  await expect(other.getByLabel('Perfect sessions per badge')).toHaveValue('5')
  await other.close()
})

test('Only a confirmed Google session survives restart, and explicit sign-out clears it', async ({
  page
}) => {
  const account = randomUUID() + '@example.test'
  await page.goto('/')
  await click(page, 'Sign in')
  await page.getByLabel('Emulator account').fill(account)
  await click(page, 'Sign in with Google')
  await expect(page.getByRole('button', { name: 'Back up and continue' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled()
  await click(page, 'Train')
  for (const t of ['U', 'F', 'F']) await click(page, t)
  await login(page, account)
  await click(page, 'Close')
  await page.evaluate(
    (a) => {
      localStorage.setItem(
        'attempts',
        JSON.stringify([{ ...a, id: '0'.repeat(32), title: 'Local only' }])
      )
    },
    await firstRecording(page)
  )
  await page.reload()
  await click(page, 'Rooms')
  await expect(page.getByText(account, { exact: true })).toBeVisible()
  await expect(page.getByText(/Backed up/)).toBeVisible()
  await click(page, 'Close')
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(1)
  await expect(page.locator('.record')).toContainText('Align a white edge')
  await click(page, 'Rooms')
  await click(page, 'Sign out')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled()
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(1)
  await expect(page.locator('.record')).toContainText('Local only')
})

test('Collaborate across lessons, camera, practice, history and the editor', async ({
  page: host,
  browser
}, info) => {
  test.setTimeout(80000)
  const guest = await browser.newPage({ baseURL: info.project.use.baseURL })
  await guest.setViewportSize(host.viewportSize()!)
  await simulateRadio(guest)
  const errors: string[] = []
  for (const p of [host, guest]) {
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log(e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 240))
    })
    await p.goto('/')
    await login(p, randomUUID() + '@example.test')
  }
  const name = 'Together ' + randomUUID().slice(0, 8)
  await host.getByLabel('Room name').fill(name)
  await click(host, 'Public')
  await click(host, 'Collaborate')
  await click(host, 'Open room')
  await guest.getByRole('button', { name: new RegExp(name) }).click()
  await expect(guest.getByRole('status')).toContainText('Waiting for the host')
  await click(host, 'Allow')
  await expect(guest.locator('h1')).toHaveText('CFOP essentials')
  await click(guest, 'Case library')
  await guest.getByLabel('Find a case').fill('Sune')
  for (const p of [host, guest])
    await expect(
      p.getByRole('group', { name: 'Case grid' }).getByRole('button', { name: 'Sune', exact: true })
    ).toBeVisible()
  await click(guest, 'Sune')
  await expect(host.locator('article h2')).toHaveText('Sune')
  await click(host, 'Case library')
  await host.getByLabel('Case chapter').selectOption({ label: 'Basic cross' })
  await click(guest, 'Align a white edge')
  await expect(host.locator('article h2')).toHaveText('Align a white edge')
  await click(guest, 'Courses')
  await click(guest, 'Algorithm library')
  await expect(guest.getByRole('button', { name: 'Grid', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const cards = (p: Page) => p.getByRole('group', { name: 'Algorithm grid' }).getByRole('button')
  await expect(cards(guest).nth(7)).toBeVisible()
  const desktopCount = await cards(host).count()
  await expect(cards(guest)).toHaveCount(desktopCount)
  await expect(cards(guest).first().locator('.sticker.muted')).toHaveCount(18)
  await expect(cards(guest).first().locator('[data-face]')).toHaveCount(0)
  await cards(guest).first().hover()
  for (const p of [host, guest])
    await expect(cards(p).first().locator('[aria-current=step]')).toHaveCount(1)
  await guest.mouse.move(0, 0)
  for (const p of [host, guest]) await expect(cards(p).first().locator('[data-motion]')).toHaveCount(0)
  const viewport = guest.viewportSize()!
  await guest.setViewportSize({ width: 390, height: 844 })
  for (const p of [host, guest]) await expect(cards(p)).toHaveCount(6)
  await click(guest, 'Next page')
  await expect(cards(host).first()).toContainText('OLL 33')
  await click(host, 'Previous page')
  await guest.setViewportSize(viewport)
  await expect(cards(guest)).toHaveCount(desktopCount)
  await cards(guest).filter({ hasText: 'Reverse insert' }).click()
  await expect(host.locator('dialog strong')).toHaveText('Reverse insert')
  await click(host, 'Back to grid')
  await expect(cards(guest)).toHaveCount(desktopCount)
  await click(guest, 'Close')
  await click(guest, 'Connect cube')
  await click(guest, 'Scan for cubes')
  await click(guest, 'GAN iCarry')
  await click(guest, 'Algorithms')
  await guest.getByLabel('Find an algorithm').fill('Insert on the right')
  // Wait for the host to replace the old cards before clicking the mirrored result.
  await expect(cards(guest)).toHaveCount(1)
  await cards(guest).filter({ hasText: 'Insert on the right' }).click()
  const modalCube = (p: Page) => p.getByRole('dialog').locator('[data-state]')
  const scene = guest.getByRole('dialog').locator('.scene')
  await expect(scene).toBeVisible()
  await scene.scrollIntoViewIfNeeded()
  const rect = (await scene.boundingBox())!
  await guest.mouse.move(rect.x + 70, rect.y + 70)
  await guest.mouse.down()
  await guest.mouse.move(rect.x + 110, rect.y + 90)
  await guest.mouse.up()
  for (const p of [host, guest]) await expect(modalCube(p)).toHaveAttribute('data-yaw', '65')
  await emit(guest, 'L')
  await expect(host.getByRole('button', { name: 'Undo turn' })).toBeVisible()
  await click(guest, 'Reset preview')
  await click(guest, 'Practice algorithm')
  await expect(guest.getByRole('dialog').getByRole('status')).toContainText('0 / 3')
  await emit(guest, 'L')
  await expect(host.getByRole('dialog').getByRole('status')).toContainText('1 / 3')
  await host.getByRole('dialog').getByRole('button', { name: 'U', exact: true }).click()
  await emit(guest, "L'")
  for (const p of [host, guest])
    await expect(p.getByRole('dialog').getByRole('status')).toHaveText('Solved!')
  await click(guest, 'Close')
  await expect(guest.getByRole('dialog')).toHaveCount(0)
  await expect(host.locator('.transport')).toContainText('0 / 2')
  await emit(guest, 'D') // GAN white-up D maps to U, the next demo move.
  await expect(host.locator('.transport')).toContainText('1 / 2')
  await guest.locator('.stages button').nth(1).click()
  await guest.getByLabel('F2L lesson').selectOption({ label: 'Cross II · Route 3' })
  await expect(host.getByRole('heading', { name: 'Cross II · Route 3' })).toBeVisible()
  await host.getByTitle('Next move').click()
  const cube = (p: Page) => p.locator('svg[data-state]')
  await expect(cube(guest)).toHaveAttribute('data-state', (await cube(host).getAttribute('data-state'))!)
  const box = (await guest.locator('.scene').boundingBox())!
  await guest.mouse.move(box.x + 120, box.y + 120)
  await guest.mouse.down()
  await guest.mouse.move(box.x + 180, box.y + 140, { steps: 5 })
  await guest.mouse.up()
  for (const p of [host, guest]) await expect(cube(p)).toHaveAttribute('data-yaw', '75')
  await host.getByTitle('Reset view').click()
  await expect(cube(guest)).toHaveAttribute('data-yaw', '45')
  await guest.screenshot({ path: info.outputPath('guest.png'), fullPage: true })
  await host.locator('.stages button').first().click()
  await click(guest, 'Train')
  for (const p of [host, guest]) await expect(p.locator('h1')).toHaveText('Timed drill')
  await emit(guest, 'D', 300)
  await expect(host.locator('.tokens')).toContainText('U')
  await Promise.all([click(host, 'F'), click(guest, 'F')])
  await expect(guest.locator('.success')).toContainText('Case complete')
  await guest.setViewportSize({ width: 390, height: 844 })
  await click(guest, 'History')
  await guest.locator('.record').first().click()
  await expect(host.locator('h1')).toHaveText('Solve replay')
  await guest.getByLabel('End of Cross', { exact: true }).click()
  await expect(host.locator('.transport')).toContainText('3 / 3')
  await click(host, 'Train')
  await guest.getByTitle('Choose or edit a method').click()
  await click(guest, 'Duplicate')
  await guest.getByLabel('Method name').fill('Shared draft')
  await expect(host.getByLabel('Method name')).toHaveValue('Shared draft')
  await host.getByLabel('Stage name').fill('Team cross')
  await expect(guest.getByLabel('Stage name')).toHaveValue('Team cross')
  await guest.getByLabel('Up sticker 1').click()
  await expect(host.getByLabel('Up sticker 1')).toHaveAttribute('aria-pressed', 'true')
  await guest.getByLabel('Up sticker 1').click()
  await expect(host.getByLabel('Up sticker 1')).toHaveAttribute('aria-pressed', 'false')
  await expect(guest.getByRole('dialog')).toBeVisible()
  expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await guest.screenshot({ path: info.outputPath('mobile-editor.png') })
  await click(guest, 'Save method')
  await click(guest, 'Publish')
  await expect(guest.getByRole('button', { name: 'Confirm publication' })).toBeDisabled()
  await click(host, 'Cancel')
  await click(guest, 'Use for training')
  await expect(guest.getByTitle('Choose or edit a method')).toContainText('Shared draft')
  await click(guest, 'Learn')
  // Both Train and Learn have a Spaced shortcut. Wait for the host's new controls.
  await expect(guest.locator('nav [aria-current=page]')).toHaveText('Learn')
  await expect(guest.locator('h1')).toHaveText('CFOP essentials')
  await click(guest, 'Spaced repetition')
  await guest.getByRole('button', { name: /Full F2L/ }).click()
  // The heading changes before the saved deck has loaded and can accept a cube start.
  for (const p of [host, guest]) {
    await expect(p.getByRole('heading', { name: 'Full F2L' })).toBeVisible()
    await expect(p.getByRole('button', { name: 'Start 20 problems' })).toBeEnabled()
  }
  await click(guest, 'Execution only')
  await expect(host.getByRole('button', { name: 'Execution only' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await click(guest, 'Masked')
  await expect(host.getByRole('button', { name: 'Masked', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await emit(guest, 'L', 600) // R starts the shared countdown.
  await expect(cube(host)).toBeVisible()
  const deal = (await cube(host).getAttribute('data-state'))!
  await expect(cube(guest)).toHaveAttribute('data-state', deal)
  for (const p of [host, guest]) {
    await expect(cube(p).locator('.sticker.muted')).toHaveCount(20)
    await expect(p.getByRole('button', { name: 'Full colour', exact: true })).toHaveCount(0)
  }
  await click(host, 'Rooms')
  await expect(guest.getByRole('status')).toContainText('Sharing is paused')
  await expect(guest.getByText('Sign out')).toHaveCount(0)
  await click(host, 'Close')
  await click(host, 'Remove guest')
  await expect(guest.getByRole('button', { name: 'Leave room' })).toHaveCount(0)
  await click(guest, 'History')
  await expect(guest.locator('.record')).toHaveCount(0)
  await click(host, 'End room')
  expect(errors).toEqual([])
  await guest.close()
})

test('Copy, teach and publish a course, then resume on another device', async ({
  page: author,
  browser
}, info) => {
  const student = await browser.newPage({ baseURL: info.project.use.baseURL })
  const title = 'My blocks ' + randomUUID().slice(0, 8)
  const name = randomUUID() + '@example.test'
  for (const p of [author, student]) {
    p.on('pageerror', (e) => console.log(e.message))
    await p.goto('/')
    await login(p, p === student ? name : randomUUID() + '@example.test')
    await click(p, 'Close')
    await click(p, 'Courses')
  }
  await click(author, 'Copy Petrus foundations')
  await author.getByLabel('Course title').fill(title)
  await author.getByLabel('Lesson title').fill('Make a block')
  await click(author, 'Save draft')
  await expect(student.getByText(title)).toHaveCount(0)
  await expect(author.getByRole('button', { name: 'Publish', exact: true })).toBeEnabled()
  await click(author, 'Publish')
  await click(author, 'Publish release')
  await expect(author.getByRole('status')).toContainText('Published', { timeout: 15000 })
  await student
    .locator('.book')
    .filter({ hasText: title })
    .getByRole('button', { name: 'Open', exact: true })
    .click()
  await expect(student.getByRole('heading', { name: 'Make a block' })).toBeVisible()
  await click(student, 'Train this case')
  for (const move of ["B'", 'U', 'B']) await click(student, move)
  await expect(student.getByText('Case complete')).toBeVisible()
  await click(student, 'Learn')
  await expect(student.getByText('1 / 7', { exact: true })).toBeVisible()
  await click(student, 'Rooms')
  await expect(student.getByText(/Backed up/)).toBeVisible()
  await student.getByLabel('Room name').fill(title)
  await click(student, 'Public')
  await click(student, 'Open room')
  await click(author, 'Close')
  await click(author, 'Rooms')
  await author.getByRole('button', { name: new RegExp(title) }).click()
  await author.getByLabel('Shared lesson').selectOption('6-0')
  await expect(student.getByRole('heading', { name: 'Finish' })).toBeVisible()
  await click(author, 'Leave room')
  await click(student, 'End room')
  const second = await browser.newPage({ baseURL: info.project.use.baseURL })
  await second.goto('/')
  await login(second, name)
  await click(second, 'Close')
  await click(second, 'Courses')
  await second
    .locator('.book')
    .filter({ hasText: title })
    .getByRole('button', { name: 'Open', exact: true })
    .click()
  await expect(second.getByText('1 / 7', { exact: true })).toBeVisible()
  await second.close()
  await student.close()
})

test('Algorithms sync across devices and become visible to others only after publication', async ({
  page,
  browser
}, info) => {
  const second = await browser.newPage({ baseURL: info.project.use.baseURL })
  const reader = await browser.newPage({ baseURL: info.project.use.baseURL })
  const account = randomUUID() + '@example.test',
    title = 'Test ' + randomUUID()
  await page.goto('/')
  await click(page, 'Courses')
  await click(page, 'Algorithm library')
  await click(page, 'New algorithm')
  await page.getByLabel('Algorithm name').fill(title)
  await page.getByLabel('Algorithm', { exact: true }).fill("F R U R' U' F'")
  await page.locator('dialog summary').click()
  await page.getByLabel('Mask preset').selectOption({ label: 'Front right pair' })
  await click(page, 'Facelets')
  await click(page, 'Up sticker 2')
  await click(page, 'Save algorithm')
  await click(page, 'Close')
  for (const p of [page, second, reader]) {
    if (p !== page) await p.goto('/')
    await login(p, p === reader ? randomUUID() + '@example.test' : account)
    await click(p, 'Close')
    await click(p, 'Courses')
    await click(p, 'Algorithm library')
    await click(p, 'List')
    await p.getByLabel('Find an algorithm').fill(title)
    if (p !== reader) await expect(p.locator('dialog strong')).toHaveText(title)
  }
  await expect(reader.locator('dialog')).toContainText('No matches')
  await click(page, 'Publish')
  await click(page, 'Publish algorithm')
  await expect(reader.locator('dialog strong')).toHaveText(title)
  for (const p of [reader, second])
    await expect(p.locator('dialog [data-state]')).toHaveAttribute('data-focus', '14,97,6')
  await second.close()
  await reader.close()
})

test('A grip and interrupted solve survive offline use, reconnect and a fresh account restore', async ({
  page,
  browser
}, info) => {
  const account = randomUUID() + '@example.test'
  await page.goto('/')
  await login(page, account)
  const close = (p: Page) => p.getByTitle('Close', { exact: true }).click()
  await close(page)
  await page.context().setOffline(true)
  await click(page, 'Connect cube')
  await page.getByLabel('Up (U)').selectOption('D')
  await close(page)
  await click(page, 'Train')
  await click(page, 'U')
  await click(page, 'History')
  await click(page, 'Interrupted attempts · 1')
  await expect(page.locator('.record')).toHaveCount(1)
  await page.context().setOffline(false)
  await click(page, 'Rooms')
  await expect(page.getByText(/Backed up/)).toBeVisible({ timeout: 20000 })
  const second = await browser.newPage({ baseURL: info.project.use.baseURL })
  await second.goto('/')
  await login(second, account)
  await close(second)
  await click(second, 'Connect cube')
  await expect(second.getByLabel('Up (U)')).toHaveValue('D')
  await second.getByLabel('Front (F)').selectOption('R')
  await close(second)
  await click(second, 'History')
  await click(second, 'Interrupted attempts · 1')
  await second.locator('.record').click()
  await expect(second.getByText(/Partial replay only/)).toBeVisible()
  await close(page)
  await click(page, 'Connect cube')
  await expect(page.getByLabel('Front (F)')).toHaveValue('R')
  await page.reload()
  await click(page, 'Rooms')
  await expect(page.getByText(/Backed up/)).toBeVisible()
  await close(page)
  await click(page, 'History')
  await click(page, 'Interrupted attempts · 1')
  await expect(page.locator('.record')).toHaveCount(1)
  await second.close()
})

test('Two offline devices reconcile in either order and replay after complete cache loss', async ({
  page,
  browser
}, info) => {
  const other = await browser.newPage({ baseURL: info.project.use.baseURL })
  const account = randomUUID() + '@example.test'
  const close = (p: Page) => p.getByTitle('Close', { exact: true }).click()
  for (const p of [page, other]) {
    await p.goto('/')
    await login(p, account)
    await close(p)
  }
  let count = 0
  for (const order of [
    [page, other],
    [other, page]
  ]) {
    const last = count ? 'U' : 'D'
    for (const [i, p] of order.entries()) {
      await p.context().setOffline(true)
      await click(p, 'Connect cube')
      await p.getByLabel('Up (U)').selectOption(i ? last : 'R')
      await close(p)
      await click(p, 'Train')
      for (const token of ['U', 'F', 'F']) await click(p, token)
      await expect(p.locator('.success')).toBeVisible()
      await click(p, 'Rooms')
      await expect(p.getByText(/pending/)).toBeVisible()
    }
    for (const p of order) {
      await p.context().setOffline(false)
      await expect(p.getByText(/Backed up/)).toBeVisible({ timeout: 10000 })
      await close(p)
    }
    count += 2
    for (const p of order) {
      await click(p, 'History')
      await expect(p.locator('.record')).toHaveCount(count)
      await click(p, 'Connect cube')
      await expect(p.getByLabel('Up (U)')).toHaveValue(last)
      await close(p)
    }
  }
  await clearHistory(other)
  await other.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (/^(event-index|attempts|grip):/.test(key)) localStorage.removeItem(key)
  })
  await other.reload()
  await click(other, 'Rooms')
  await expect(other.getByText(/Backed up/)).toBeVisible()
  await close(other)
  await click(other, 'History')
  await expect(other.locator('.record')).toHaveCount(4)
  await click(other, 'Connect cube')
  await expect(other.getByLabel('Up (U)')).toHaveValue('U')
  await other.close()
})

test('Keep both offline course edits in either reconnect order, including after restart', async ({
  page,
  browser
}, info) => {
  test.setTimeout(60000)
  const other = await browser.newPage({ baseURL: info.project.use.baseURL })
  const account = randomUUID() + '@example.test'
  for (const p of [page, other]) {
    await p.goto('/')
    await login(p, account)
    await click(p, 'Close')
    await click(p, 'Courses')
  }
  const row = (p: Page, name: string) =>
    p.locator('.book').filter({ has: p.getByText(name, { exact: true }) })
  const synced = (p: Page, name: string) =>
    expect(row(p, name).getByRole('button', { name: 'Publish', exact: true })).toBeEnabled({
      timeout: 10000
    })
  const save = async (p: Page, name: string) => {
    await p.getByLabel('Course title').fill(name)
    await click(p, 'Save draft')
  }
  let title = 'Shared draft'
  await click(page, 'Copy Petrus foundations')
  await save(page, title)
  for (const [first, second] of [
    [page, other],
    [other, page]
  ]) {
    const online = title + ' A',
      local = title + ' B'
    for (const p of [first, second]) {
      await synced(p, title)
      await p.context().setOffline(true)
      await row(p, title).getByRole('button', { name: 'Edit' }).click()
      const next = p === first ? online : local
      await save(p, next)
      await expect(row(p, next)).toContainText('Sync pending')
    }
    await first.context().setOffline(false)
    await synced(first, online)
    await second.context().setOffline(false)
    await expect(row(second, local)).toContainText('Draft conflict', { timeout: 10000 })
    await second.reload()
    await click(second, 'Rooms')
    await expect(second.getByText(/Draft conflict/)).toContainText('Course drafts (1)')
    await click(second, 'Close')
    await click(second, 'Courses')
    await click(second, 'Keep both')
    for (const p of [first, second]) {
      await synced(p, online)
      await synced(p, local + ' copy')
      await expect(p.getByText(/Draft conflict/)).toHaveCount(0)
    }
    title = online
  }
  await other.reload()
  await click(other, 'Courses')
  for (const name of [title, 'Shared draft B copy', 'Shared draft A B copy']) await synced(other, name)
  await other.close()
})

test('Account switch with offline writes keeps history and grip private until the owner returns', async ({
  page
}) => {
  const account = randomUUID() + '@example.test'
  await page.goto('/')
  await login(page, account)
  await click(page, 'Close')
  await page.context().setOffline(true)
  await click(page, 'Connect cube')
  await page.getByLabel('Up (U)').selectOption('D')
  await click(page, 'Close')
  await click(page, 'Train')
  for (const t of ['U', 'F', 'F']) await click(page, t)
  await click(page, 'Rooms')
  await expect(page.getByText(/2 pending/)).toBeVisible()
  await click(page, 'Sign out')
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await page.context().setOffline(false)
  for (const email of [randomUUID() + '@example.test', account]) {
    await login(page, email)
    await click(page, 'Close')
    await click(page, 'Connect cube')
    await expect(page.getByLabel('Up (U)')).toHaveValue(email === account ? 'D' : 'U')
    await click(page, 'Close')
    await click(page, 'History')
    await expect(page.locator('.record')).toHaveCount(email === account ? 1 : 0)
    await click(page, 'Rooms')
    await click(page, 'Sign out')
  }
})

const documents = 'projects/demo-cubing/databases/(default)/documents'
async function ownerPath(p: Page) {
  const uid = await p.evaluate(
    () =>
      Object.keys(localStorage)
        .find((k) => k.startsWith('scramble-positions:') && k !== 'scramble-positions:')
        ?.split(':')[1]
  )
  expect(uid).toBeTruthy()
  return documents + '/users/' + uid
}

test('Retry after an interrupted acknowledgement and duplicate journal delivery appends once', async ({
  page,
  browser
}, info) => {
  const account = randomUUID() + '@example.test'
  await page.goto('/')
  await login(page, account)
  const path = await ownerPath(page)
  await click(page, 'Close')
  // Fail the local acknowledgement after the event and head have committed together.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (row, key) {
      if (this.name === 'attempts' && row.pending === 0) {
        IDBObjectStore.prototype.put = put
        throw Error('Interrupted acknowledgement')
      }
      return put.call(this, row, key)
    }
  })
  await click(page, 'Train')
  for (const t of ['U', 'F', 'F']) await click(page, t)
  await click(page, 'Rooms')
  await expect(page.getByText(/Backup paused · Interrupted acknowledgement · 1 pending/)).toBeVisible()
  const recording = await firstRecording(page)
  const head = async () => (await admin.get('/' + path)).body.fields
  const committed = await head()
  expect(committed.revision.integerValue).toBe('1')
  expect(committed.lastEventId.stringValue).toBe(recording.id)
  await click(page, 'Retry backup')
  await expect(page.getByText(/Backed up/)).toBeVisible()
  await page.reload()
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(1)
  for (const conflict of [false, true]) {
    const other = await browser.newPage({ baseURL: info.project.use.baseURL })
    const title = conflict ? 'Other recording' : recording.title
    await other.addInitScript((a) => localStorage.setItem('recording::' + a.id, JSON.stringify(a)), {
      ...recording,
      title
    })
    await other.goto('/')
    await signIn(other, account)
    if (conflict) {
      const error = other.getByText(/Backup paused · Conflicting attempt ID · 1 pending/)
      await expect(error).toBeVisible()
      await click(other, 'Retry backup')
      await expect(error).toBeVisible()
    } else await expect(other.getByText(/Backed up/)).toBeVisible()
    await click(other, 'Close')
    await click(other, 'History')
    await expect(other.locator('.record')).toHaveCount(1)
    expect((await firstRecording(other)).title).toBe(title)
    await other.close()
    expect(await head()).toEqual(committed)
    expect(
      (await admin.get('/' + path + '/events/' + recording.id)).body.fields.body.mapValue.fields.title
        .stringValue
    ).toBe(recording.title)
  }
})

test('Restore three pages of events and retry a missing revision from the last complete page', async ({
  page
}) => {
  await page.goto('/')
  await login(page, randomUUID() + '@example.test')
  const path = await ownerPath(page)
  const revision = 201
  const eventId = (n: number) => n.toString(16).padStart(32, '0')
  const events = Array.from({ length: revision }, (_, i) => ({
    update: {
      name: path + '/events/' + eventId(i + 1),
      ...value({
        version: 1,
        kind: 'PreferenceSet',
        revision: i + 1,
        occurredAtMs: Date.now(),
        body: { key: 'grip', value: i + 1 === revision ? 'DF' : 'RF' }
      }).mapValue
    }
  }))
  const missing = events.splice(150, 1)
  await admin.post('/' + documents + ':commit', {
    writes: [
      ...events,
      {
        update: {
          name: path,
          ...value({ version: 1, revision, lastEventId: eventId(revision) }).mapValue
        }
      }
    ]
  })
  await expect(page.getByText(/Backup paused · Unexpected backup revision/)).toBeVisible({
    timeout: 10000
  })
  const checkpoint = () =>
    page.evaluate(
      async (uid) =>
        new Promise<number>((resolve, reject) => {
          const r = indexedDB.open('cubing-history')
          r.onsuccess = () => {
            const q = r.result.transaction('profiles').objectStore('profiles').get(uid!)
            q.onsuccess = () => resolve(q.result.revision)
            q.onerror = () => reject(q.error)
            r.result.close()
          }
        }),
      path.split('/').at(-1)
    )
  expect(await checkpoint()).toBe(100)
  await admin.post('/' + documents + ':commit', { writes: missing })
  await click(page, 'Retry backup')
  await expect(page.getByText(/Backed up/)).toBeVisible()
  expect(await checkpoint()).toBe(revision)
  await page.reload()
  await click(page, 'Connect cube')
  await expect(page.getByLabel('Up (U)')).toHaveValue('D')
})

test('Offline algorithm and scramble changes show pending counts and sync on reconnect', async ({
  page,
  browser
}, info) => {
  const account = randomUUID() + '@example.test'
  const title = 'Offline ' + randomUUID()
  await page.goto('/')
  await login(page, account)
  await click(page, 'Close')
  // Load the web preview's worker before cutting its HTTP connection.
  // The desktop package carries this asset locally.
  await click(page, 'Train')
  await click(page, 'Physical')
  await expect(page.getByRole('button', { name: 'New scramble' })).toBeEnabled()
  await page.context().setOffline(true)
  await click(page, 'New scramble')
  await click(page, 'New scramble')
  await click(page, 'Learn')
  await click(page, 'Courses')
  await click(page, 'Algorithm library')
  await click(page, 'New algorithm')
  await page.getByLabel('Algorithm name').fill(title)
  await page.getByLabel('Algorithm', { exact: true }).fill("R U R' U'")
  await click(page, 'Save algorithm')
  await click(page, 'Close')
  await click(page, 'Rooms')
  const identity = page.locator('.identity')
  await expect(identity).toContainText('Waiting for network')
  await expect(identity).toContainText('Algorithms (1)')
  await expect(identity).toContainText('Scramble sequences (1)')
  await click(page, 'Retry backup')
  await expect(identity).toContainText('Waiting for network')
  await page.context().setOffline(false)
  await expect(identity).toContainText('Backed up', { timeout: 15000 })
  await expect(identity).not.toContainText('pending')
  const other = await browser.newPage({ baseURL: info.project.use.baseURL })
  await other.goto('/')
  await login(other, account)
  await click(other, 'Close')
  await click(other, 'Train')
  await click(other, 'Physical')
  await expect(other.locator('article .eyebrow').first()).toHaveText('cubing · #3')
  await click(other, 'Learn')
  await click(other, 'Courses')
  await click(other, 'Algorithm library')
  await click(other, 'List')
  await other.getByLabel('Find an algorithm').fill(title)
  await expect(other.locator('dialog strong')).toHaveText(title)
  await other.close()
})

test('A new course can use a community algorithm beyond the first 100 publications', async ({
  page
}) => {
  const documents = 'projects/demo-cubing/databases/(default)/documents'
  const title = 'Older insert ' + randomUUID()
  const items = Array.from({ length: 101 }, (_, i) => {
    const id = randomUUID().replaceAll('-', '')
    const fields = value({
      id,
      title: i === 0 ? title : 'Sample ' + i,
      category: 'Group',
      notation: "R U R'",
      credit: 'Test',
      author: 'sample'
    }).mapValue.fields
    fields.publishedAt = { timestampValue: new Date(Date.UTC(2025, 0, 1, 0, i)).toISOString() }
    return { update: { name: documents + '/algorithms/' + id, fields } }
  })
  await admin.post('/' + documents + ':commit', { writes: items })
  try {
    await page.goto('/')
    await login(page, randomUUID() + '@example.test')
    await click(page, 'Close')
    await click(page, 'Courses')
    await click(page, 'New course')
    await click(page, 'Choose algorithm')
    await page.getByLabel('Algorithm source').selectOption('Community')
    await page.getByLabel('Find an algorithm').fill(title)
    await expect(page.locator('dialog')).toContainText('No matches')
    await click(page, 'Load older algorithms')
    await page.getByRole('group', { name: 'Algorithm grid' }).getByRole('button').click()
    await click(page, 'Use algorithm')
    await expect(page.getByLabel('Lesson title')).toHaveValue(title)
  } finally {
    await admin.post('/' + documents + ':commit', {
      writes: items.map((item) => ({ delete: item.update.name }))
    })
  }
})
