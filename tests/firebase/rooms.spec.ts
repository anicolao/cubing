import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function login(p: Page, email: string) {
  await click(p, 'Sign in')
  await p.getByLabel('Emulator account').fill(email)
  await click(p, 'Sign in with Google')
  await click(p, 'Back up and continue')
  await expect(p.getByText(/Rooms online/)).toBeVisible()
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
  await click(host, 'Practice')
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
  await click(host, 'Practice')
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
    await click(p, 'Practice')
    await p.getByTitle('Choose or edit a method').click()
  }
  for (const p of [author, solver]) await p.goto('/')
  await openMethods(author)
  await click(author, 'Duplicate')
  await author.getByLabel('Method name').fill(name)
  await author.getByLabel('Stage name').fill('My cross')
  await click(author, 'R U F')
  await click(author, 'Save method')
  await click(author, 'Use for practice')
  await login(author, authorEmail)
  await click(author, 'Close')
  await openMethods(author)
  await expect(author.getByRole('heading', { name })).toBeVisible()
  await click(author, 'Publish')
  await click(author, 'Confirm publication')
  const field = author.getByLabel('Method ID', { exact: true })
  await expect(field).toHaveValue(/^[a-f0-9]{32}$/)
  const ref = await field.inputValue()
  await click(author, 'Use for practice')
  await login(solver, solverEmail)
  await click(solver, 'Close')
  await openMethods(solver)
  await expect(solver.getByRole('button', { name: new RegExp(name) })).toHaveCount(1)
  await solver.getByLabel('Find method').fill(ref)
  await click(solver, 'Find by ID')
  await expect(solver.getByLabel('Method ID', { exact: true })).toHaveValue(ref)
  await expect(solver.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)
  await click(solver, 'Use for practice')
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
    await click(p, 'Practice')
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
    await click(p, 'Practice')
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
    await click(p, 'Practice')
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
  await click(page, 'Start 20 problems')
  await expect(page.locator('[data-state]')).toBeVisible()
  await click(page, 'Hint · counts as failure')
  for (let i = 0; i < 4; i++) {
    const token = await page.locator('.helper b').innerText()
    await click(page, token)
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
  await other.getByRole('button', { name: /1 \/ 20 problems/ }).click()
  await expect(other.getByText('Assisted', { exact: true })).toBeVisible()
  await click(other, 'Rooms')
  await click(other, 'Sign out')
  await click(other, 'Learn')
  await click(other, 'Triggers')
  await click(other, 'Spaced repetition')
  await expect(other.getByText('All sessions · 0 problems')).toBeVisible()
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
  await click(page, 'Practice')
  for (const t of ['U', 'F', 'F']) await click(page, t)
  await login(page, account)
  await click(page, 'Close')
  await page.evaluate(() => {
    const [a] = JSON.parse(
      localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('attempts:'))!)!
    )
    localStorage.setItem('attempts', JSON.stringify([{ ...a, id: '0'.repeat(32), title: 'Local only' }]))
  })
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
