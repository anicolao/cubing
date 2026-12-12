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
