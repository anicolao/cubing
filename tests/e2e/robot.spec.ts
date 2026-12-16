import { story } from './story.ts'
import { test, expect, type Page } from '@playwright/test'
import { scramble } from '../../src/lib/scramble.ts'
import { quarters } from '../../src/lib/sequence.ts'
import { inverse, apply, ganTurn } from '../../src/lib/cube.ts'
import type { RobotEvent } from '../../src/lib/relay.ts'
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const emit = (page: Page, event: RobotEvent) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('radio', { detail })), event)
const jobs = async (page: Page) => {
  await page.getByText('Planning…', { exact: true }).waitFor({ state: 'hidden' })
  return page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('jobs') ?? '[]') as {
        cube: 0 | 1
        moves: string[]
        burst: boolean
        confirm: boolean
        recover: boolean
      }[]
  )
}
async function setup(page: Page, all = true) {
  await page.addInitScript(() => {
    localStorage.setItem('scramble:', 'v1.club.12')
    let send: (e: unknown) => void
    let finish: () => void, fail: (e: Error) => void
    let index = 0
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        transformCallback(cb: typeof send) {
          send = cb
          return 1
        },
        invoke(
          command: string,
          args: {
            enabled: string
            value: string
            ids: string[]
            robots: boolean
            cube: number
            moves: string[]
            burst: boolean
            confirm: boolean
            recover: boolean
          }
        ) {
          if (command === 'history') {
            const rows = JSON.parse(localStorage.getItem('db') ?? '[]')
            if (args.value) {
              rows.unshift(JSON.parse(args.value))
              localStorage.setItem('db', JSON.stringify(rows))
            }
            return Promise.resolve(JSON.stringify(rows))
          }
          if (command === 'scan' && args.robots) {
            for (const [index, name] of ['GAN-1234', 'GANicXXX', 'MG3iXXX'].entries())
              send({ index, message: { name, id: String(index) } })
            return Promise.resolve()
          }
          if (command === 'stop_scan') return Promise.resolve()
          if (command === 'robot_connect') {
            localStorage.setItem('enabled', args.enabled)
            localStorage.setItem('ids', args.ids.join())
            index = 0
            send({ index: index++, message: { kind: 'ready' } })
            return new Promise<void>((resolve, reject) => {
              finish = resolve
              fail = reject
            })
          }
          if (command === 'robot_wake') {
            localStorage.setItem('wake', args.enabled)
            return Promise.resolve()
          }
          if (command === 'robot_route') {
            localStorage.setItem('route', JSON.stringify(args.moves))
            return Promise.resolve()
          }
          if (command === 'robot_prepare') {
            const rows = JSON.parse(localStorage.getItem('jobs') ?? '[]')
            rows.push({
              cube: args.cube,
              moves: args.moves,
              burst: args.burst,
              confirm: args.confirm,
              recover: args.recover
            })
            localStorage.setItem('jobs', JSON.stringify(rows))
            return Promise.resolve()
          }
          if (command === 'disconnect') {
            localStorage.setItem('closed', 'yes')
            finish?.()
            return Promise.resolve()
          }
          return Promise.reject(Error(command))
        }
      }
    })
    window.addEventListener('radio', (e) => send({ index: index++, message: (e as CustomEvent).detail }))
    window.addEventListener('drop', () => fail(Error('Robot disconnected.')))
  })
  await page.goto('/')
  if (!all) await page.evaluate(() => localStorage.setItem('robot-health:0', 'RFDB'))
  await click(page, 'Practice')
  await click(page, 'Physical')
  await click(page, 'Robot session')
  await expect(page.getByRole('button', { name: 'Connect all three' })).toBeEnabled()
}
test('Prepare the other cube while solving, swap twice and review only timed turns', async ({
  page
}, info) => {
  const s = story(page, info, 'robot', 'Alternate two cubes with a GAN robot')
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await s.step(
    'pair',
    'Choose the mounted cube and the next cube',
    async () => {
      await setup(page)
      await click(page, 'Swap cubes')
    },
    async () => {
      await expect(page.getByLabel('Cube A · in robot')).toHaveValue('2')
    }
  )
  await s.step(
    'armed',
    'Connect all three devices without moving the robot',
    () => click(page, 'Connect all three'),
    async () => {
      await expect(page.getByRole('heading', { name: 'Start with cube A' })).toBeVisible()
      expect(await page.evaluate(() => localStorage.getItem('ids'))).toBe('0,2,1')
      expect(await jobs(page)).toEqual([])
    }
  )
  await click(page, 'Scramble cube A')
  const [first] = await jobs(page)
  expect(first.cube).toBe(0)
  expect(first.burst).toBe(false)
  await s.step(
    'swap',
    'Remove scrambled A and mount solved B',
    () => emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: first.moves }),
    () =>
      expect(page.locator('[aria-label="Active cube"] [data-state]')).toHaveAttribute(
        'data-state',
        apply(first.moves.map(ganTurn)).join('')
      )
  )
  for (const cube of [0, 1] as const) {
    const request = (await jobs(page))[cube]
    expect(request.moves.map((turn) => turn[0]).join('')).toMatch(/^[RFLBD]+$/)
    const other = cube === 0 ? 1 : 0
    const solve = inverse(request.moves)
    await emit(page, { kind: 'turn', cube, token: solve[0], time: 100 })
    const next = (await jobs(page))[cube + 1]
    expect(next.cube).toBe(other)
    if (cube === 0)
      await s.step(
        'parallel',
        'Solve A while the robot scrambles B',
        async () => {
          await page.clock.fastForward(300)
          await emit(page, { kind: 'progress', cube: other, count: 1, turns: next.moves.slice(0, 1) })
        },
        async () => {
          await expect(page.getByText('Scrambling · 1 / ' + next.moves.length)).toBeVisible()
          await expect(page.getByText('0.30 s')).toBeVisible()
          await expect(page.locator('[aria-label="Queued cube"] [data-state]')).toHaveAttribute(
            'data-state',
            apply(next.moves.slice(0, 1).map(ganTurn)).join('')
          )
          await expect(page.locator('[aria-label="Active cube"] [data-state]')).toHaveAttribute(
            'data-state',
            apply(request.moves.slice(0, -1).map(ganTurn)).join('')
          )
        }
      )
    await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: other, turns: next.moves })
    await expect(page.getByText('Ready in robot')).toBeVisible()
    for (let i = 1; i < solve.length; i++)
      await emit(page, { kind: 'turn', cube, token: solve[i], time: 100 * (i + 1) })
    if (cube === 0)
      await s.step(
        'second',
        'Save the timed turns and switch to B',
        () => expect(page.getByText('Swap the cubes')).toBeVisible(),
        () =>
          expect(
            page.getByText(((solve.length - 1) / 10).toFixed(2) + ' s · ' + solve.length + ' turns', {
              exact: false
            })
          ).toBeVisible()
      )
    else await expect(page.getByText('Swap the cubes')).toBeVisible()
  }
  s.finish()
  expect(await jobs(page)).toHaveLength(3)
  await click(page, 'End session')
  expect(await page.evaluate(() => localStorage.getItem('closed'))).toBe('yes')
  await click(page, 'History')
  await expect(page.locator('.record')).toHaveCount(2)
  await page.locator('.record').last().click()
  await expect(page.locator('.method-tools')).toContainText('Analyse as · CFOP')
  await expect(page.locator('.splits')).toContainText('Phase times')
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply(first.moves.map(ganTurn)).join('')
  )
})

test('A stalled motor blocks the next scramble without interrupting the solve in hand', async ({
  page
}) => {
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  const [first] = await jobs(page)
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: first.moves })
  const solve = inverse(first.moves)
  await emit(page, { kind: 'turn', cube: 0, token: solve[0], time: 100 })
  expect(await jobs(page)).toHaveLength(2)
  await emit(page, { kind: 'progress', cube: 1, count: 2 })
  await emit(page, {
    kind: 'blocked',
    cube: 1,
    recoverable: true,
    reason: 'Scramble turn 3 of 20 (motor F) · Timed out.'
  })
  for (let i = 1; i < solve.length; i++)
    await emit(page, { kind: 'turn', cube: 0, token: solve[i], time: 100 * (i + 1) })
  await expect(page.getByRole('alert')).toContainText('Cube B · Scramble turn 3')
  await expect(
    page.getByText(((solve.length - 1) / 10).toFixed(2) + ' s · ' + solve.length + ' turns', {
      exact: false
    })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /calibrate/ })).toHaveCount(0)
  expect(await jobs(page)).toHaveLength(2)
  await click(page, 'Undo to solved')
  expect((await jobs(page))[2]).toMatchObject({ cube: 1, recover: true, moves: [], confirm: false })
  await emit(page, { kind: 'progress', cube: 1, count: 1 })
  await expect(page.getByText('Turns undone · 1')).toBeVisible()
  await emit(page, { kind: 'recovered', cube: 1 })
  await expect(page.getByText('Is Cube B solved?')).toBeVisible()
  expect(await jobs(page)).toHaveLength(3)
  await click(page, 'Confirm solved and restart Cube B scramble')
  const requests = await jobs(page)
  expect(requests[3]).toEqual(requests[1])
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 1, turns: requests[3].moves })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
})

test('Fast mode avoids L on both cubes, keeps undo paced and retries the same scramble', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, false)
  await click(page, 'Connect all three')
  const speed = page.getByLabel('Scramble mode')
  await expect(speed).toHaveValue('paced')
  await speed.selectOption('fast')
  await expect(page.getByText(/four turns at full speed/)).toBeVisible()
  expect(await jobs(page)).toEqual([])
  await click(page, 'Scramble cube A')
  await expect(speed).toHaveCount(0)
  const [first] = await jobs(page)
  expect(first.burst).toBe(true)
  expect(first.moves.map((t) => t[0]).join('')).toMatch(/^[RFBD]+$/)
  await emit(page, { kind: 'progress', cube: 0, count: 4 })
  await expect(page.getByText('Scrambling · 4 / ' + first.moves.length)).toBeVisible()
  await emit(page, { kind: 'blocked', cube: 0, reason: 'Missing turn', recoverable: true })
  await click(page, 'Undo to solved')
  expect((await jobs(page))[1]).toMatchObject({ burst: false, recover: true, moves: [] })
  await emit(page, { kind: 'recovered', cube: 0 })
  await click(page, 'Confirm solved and restart Cube A scramble')
  expect((await jobs(page))[2]).toEqual(first)
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: first.moves })
  await expect(page.getByText('Finish Cube A by hand')).toBeVisible()
  await emit(page, { kind: 'turn', cube: 0, token: "L'", time: 50 })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
  await emit(page, { kind: 'turn', cube: 0, token: 'R', time: 100 })
  const second = (await jobs(page))[3]
  expect(second).toMatchObject({ cube: 1, burst: true })
  expect(second.moves.map((t) => t[0]).join('')).toMatch(/^[RFBD]+$/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('An extra base turn with conflicting readback shows diagnostics and waits for the user', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  expect(await jobs(page)).toHaveLength(1)
  const reason =
    'Mount check 3 of 4 (motor D) · Sent D (90°, 0x6F). Robot readback: D2. Cube reported U U. ' +
    'Half turn (U2, 180°). 127 ms apart. Cube position matches the reports. Check alignment before retrying.'
  await emit(page, { kind: 'blocked', cube: 0, recoverable: true, reason })
  await expect(page.getByRole('alert')).toHaveText('Cube A · ' + reason)
  await expect(page.getByRole('button', { name: 'Undo to solved' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect(await jobs(page)).toHaveLength(1)
})

test('Already solved requests the same scramble and a second stall can still be undone', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  expect(await jobs(page)).toHaveLength(1)
  const stalled = { kind: 'blocked', cube: 0, recoverable: true, reason: 'Stalled' } as const
  await emit(page, stalled)
  await click(page, 'Already solved · restart Cube A scramble')
  const requests = await jobs(page)
  expect(requests[1]).toEqual(requests[0])
  await emit(page, stalled)
  await click(page, 'Undo to solved')
  await emit(page, stalled)
  await click(page, 'Undo to solved')
  await emit(page, { kind: 'recovered', cube: 0 })
  await emit(page, { kind: 'turn', cube: 0, token: 'R', time: 1 })
  await expect(page.getByRole('button', { name: 'Undo to solved' })).toBeVisible()
  expect(await jobs(page)).toHaveLength(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('A solved cube with a lost reference can escape the recovery loop and keep its scramble', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  const [original] = await jobs(page)
  await emit(page, { kind: 'blocked', cube: 0, recoverable: true, reason: 'Stalled' })
  const mismatch = {
    kind: 'blocked',
    cube: 0,
    recoverable: true,
    confirmable: true,
    reason: 'Bluetooth matches neither the solved position nor a step of this scramble.'
  } as const
  const calibration = page.getByRole('button', { name: 'Cube A is solved · calibrate and restart' })
  await click(page, 'Undo to solved')
  await emit(page, mismatch)
  await expect(calibration).toBeVisible()
  expect(await jobs(page)).toHaveLength(2)
  await emit(page, { kind: 'turn', cube: 0, token: 'F', time: 100 })
  await expect(calibration).toHaveCount(0)
  await click(page, 'Already solved · restart Cube A scramble')
  await emit(page, mismatch)
  await expect(calibration).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect(await jobs(page)).toHaveLength(3)
  await calibration.click()
  expect((await jobs(page))[3]).toEqual({ ...original, confirm: true, recover: false })
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: original.moves })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
})

test('A mount error requires an explicit retry and a dropped session ignores stale events', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await click(page, 'Wake mounted cube')
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  expect(await jobs(page)).toHaveLength(1)
  await emit(page, { kind: 'blocked', cube: 0, reason: 'Cube unsolved' })
  await expect(page.getByRole('alert')).toContainText('Cube unsolved')
  await expect(page.getByRole('button', { name: /calibrate/ })).toHaveCount(0)
  await emit(page, { kind: 'turn', cube: 0, time: 1, token: 'R' })
  expect(await jobs(page)).toHaveLength(1)
  await click(page, 'Retry Cube A scramble')
  expect(await jobs(page)).toHaveLength(2)
  await page.evaluate(() => window.dispatchEvent(new Event('drop')))
  await expect(page.getByText('Robot disconnected.')).toBeVisible()
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: (await jobs(page))[1].moves })
  await emit(page, { kind: 'turn', cube: 0, time: 2, token: 'L' })
  expect(await jobs(page)).toHaveLength(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('A visually solved cube can be calibrated explicitly for one session', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  expect(await jobs(page)).toHaveLength(1)
  const mismatch = {
    kind: 'blocked',
    cube: 0,
    reason: 'Check all six faces.',
    confirmable: true
  } as const
  await emit(page, mismatch)
  const calibrate = page.getByRole('button', { name: 'Cube A is solved · calibrate and scramble' })
  await expect(calibrate).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await emit(page, { kind: 'turn', cube: 0, time: 10, token: 'L' })
  await expect(calibrate).toHaveCount(0)
  await click(page, 'Retry Cube A scramble')
  await emit(page, mismatch)
  await calibrate.click()
  const requests = await jobs(page)
  expect(requests.map((job) => job.confirm)).toEqual([false, false, true])
  await emit(page, { kind: 'prepared', frame: 'URFDLB', cube: 0, turns: requests[2].moves })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
  await emit(page, { kind: 'turn', cube: 0, time: 200, token: 'R' })
  expect((await jobs(page))[3]).toMatchObject({ cube: 1, confirm: false })
})

test('Save motor health and finish a regular scramble off the clock', async ({ page }, info) => {
  const s = story(page, info, 'robot-health', 'Robot health and manual scramble completion')
  await setup(page)
  const left = page.getByRole('switch', { name: 'Left motor' })
  const right = page.getByRole('switch', { name: 'Right motor' })
  await s.step(
    'profile',
    'Review available motors without sending turns',
    () => click(page, 'Robot health'),
    async () => {
      await expect(left).toBeChecked()
      await expect(page.getByRole('switch', { name: 'Top motor' })).toBeDisabled()
      expect(await jobs(page)).toEqual([])
    }
  )
  await left.click()
  await right.click()
  await click(page, 'Save health')
  await click(page, 'Wake mounted cube')
  expect(await page.evaluate(() => localStorage.getItem('wake'))).toBe('FDB')
  await click(page, 'Robot health')
  await expect(right).not.toBeChecked()
  await right.click()
  await click(page, 'Save health')
  await click(page, 'Connect all three')
  expect(await page.evaluate(() => localStorage.getItem('enabled'))).toBe('RFDB')
  await click(page, 'Scramble cube A')
  const [first] = await jobs(page)
  expect(first.moves.every((m) => 'RFDB'.includes(m[0]))).toBeTruthy()
  const target = quarters(await scramble({ seed: 'club', number: 12 })).map(ganTurn)
  const tokens = page.locator('[aria-label="Remaining scramble"] span')
  await s.step(
    'handoff',
    'Complete the final turn by hand after the robot stops',
    () => emit(page, { kind: 'prepared', cube: 0, turns: first.moves, frame: 'URFDLB' }),
    async () => {
      await expect(tokens).toHaveText(["R'"])
      expect(apply([...first.moves, "L'"])).toEqual(apply(target))
    }
  )
  await s.step(
    'correction',
    'Correct a wrong turn before starting the timer',
    () => emit(page, { kind: 'turn', cube: 0, token: 'F', time: 10 }),
    async () => {
      await expect(tokens).toHaveText(["F'", "R'"])
      expect(await jobs(page)).toHaveLength(1)
    }
  )
  s.finish()
  for (const token of ["F'", "L'"]) await emit(page, { kind: 'turn', cube: 0, token, time: 50 })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
  expect(await jobs(page)).toHaveLength(1)
  await expect(page.locator('[aria-label="Active cube"] [data-state]')).toHaveAttribute(
    'data-state',
    apply(target.map(ganTurn)).join('')
  )
  for (const [i, token] of inverse(target).entries()) {
    await emit(page, { kind: 'turn', cube: 0, token, time: 1000 + i * 100 })
    if (i === 0) {
      const second = (await jobs(page))[1]
      expect(second.cube).toBe(1)
      await emit(page, { kind: 'prepared', cube: 1, turns: second.moves, frame: 'URFDLB' })
    }
  }
  await expect(page.getByText('Finish Cube B by hand')).toBeVisible()
  const [saved] = await page.evaluate(() => JSON.parse(localStorage.getItem('db')!))
  expect(saved.sequence).toBe('v1.club.12')
  expect(saved.start).toEqual(apply(target.map(ganTurn)))
  expect(saved.turns.map((t: { token: string }) => t.token)).toEqual(inverse(target).map(ganTurn))
})

test('Phone health screen can disable every claw, including wake and mount checks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, false)
  await click(page, 'Robot health')
  for (const face of ['Right', 'Back', 'Bottom', 'Front'])
    await page.getByRole('switch', { name: face + ' motor' }).click()
  await expect(page.getByText(/All scrambles will be manual/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await click(page, 'Save health')
  await expect(page.getByRole('button', { name: 'Wake mounted cube' })).toBeDisabled()
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  expect((await jobs(page))[0].moves).toEqual([])
  await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: [], cube: 0 })
  await expect(page.locator('[aria-label="Remaining scramble"] span')).toHaveCount(
    quarters(await scramble({ seed: 'club', number: 12 })).length
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('Keep solving and preparing cubes in History and analysis, with session averages', async ({
  page
}) => {
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  const [first] = await jobs(page)
  await click(page, 'History')
  await expect(page.getByText('Solve history')).toBeVisible()
  await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: first.moves, cube: 0 })
  await click(page, 'Return to session')
  const nextJob = async (index: number) => {
    await expect.poll(async () => (await jobs(page)).length).toBe(index + 1)
    return (await jobs(page))[index]
  }
  for (let i = 0; i < 12; i++) {
    const request = await nextJob(i)
    expect(apply(request.moves.map(ganTurn))).toEqual(
      apply(await scramble({ seed: 'club', number: 12 + i }))
    )
    const cube = request.cube
    const moves = inverse(request.moves)
    await emit(page, { kind: 'turn', token: moves[0], cube, time: 0 })
    const next = await nextJob(i + 1)
    if (i === 1) {
      await click(page, 'History')
      await page.locator('.record').first().click()
      await expect(page.locator('.method-tools')).toContainText('Analyse as · CFOP')
      await expect(page.locator('.splits')).toContainText('Phase times')
      await page.getByTitle('Next move').click()
    }
    await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: next.moves, cube: next.cube })
    await page.evaluate(
      ({ moves, cube, ms }) => {
        moves.slice(1).forEach((token, k) =>
          window.dispatchEvent(
            new CustomEvent('radio', {
              detail: {
                kind: 'turn',
                token,
                cube,
                time: Math.round((ms * (k + 1)) / (moves.length - 1))
              }
            })
          )
        )
      },
      { moves, cube, ms: (i + 10) * 1000 }
    )
    if (i === 1) {
      await expect(page.getByText('Solve replay')).toBeVisible()
      await click(page, 'Return to session')
      expect(await page.evaluate(() => localStorage.getItem('closed'))).toBeNull()
    }
    await expect(page.locator('.times button')).toHaveCount(i + 1)
    if (i === 4) await expect(page.locator('.numbers')).toContainText('12.00 s')
  }
  const stats = page.locator('.numbers strong')
  await expect(stats).toHaveText(['12', '21.00 s', '19.00 s', '15.50 s'])
  await page.locator('.times button').first().click()
  await expect(page.locator('.splits')).toBeVisible()
  await click(page, 'Practice')
  await expect(stats).toHaveText(['12', '21.00 s', '19.00 s', '15.50 s'])
  expect(await page.evaluate(() => localStorage.getItem('closed'))).toBeNull()
  await click(page, 'End session')
  expect(await page.evaluate(() => localStorage.getItem('closed'))).toBe('yes')
})

test('Replan for the detected mount before accepting the seeded scramble', async ({ page }) => {
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  await jobs(page)
  await emit(page, { kind: 'mounted', cube: 0, frame: 'DLFURB', request: 1 })
  await expect.poll(() => page.evaluate(() => localStorage.getItem('route'))).not.toBeNull()
  const route: string[] = await page.evaluate(() => JSON.parse(localStorage.getItem('route')!))
  const target = apply(await scramble({ seed: 'club', number: 12 }))
  expect(apply(route)).toEqual(target)
  await emit(page, { kind: 'prepared', frame: 'DLFURB', turns: route.map(ganTurn), cube: 0 })
  await expect(page.locator('[aria-label="Active cube"] [data-state]')).toHaveAttribute(
    'data-state',
    target.join('')
  )
})

test('Switching sequences leaves the prepared pair intact and changes the following robot job', async ({
  page
}) => {
  await setup(page)
  await click(page, 'Connect all three')
  await click(page, 'Scramble cube A')
  const [a] = await jobs(page)
  await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: a.moves, cube: 0 })
  const turns = inverse(a.moves)
  await emit(page, { kind: 'turn', token: turns[0], cube: 0, time: 0 })
  const b = (await jobs(page))[1]
  await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: b.moves, cube: 1 })
  await click(page, 'Sequence')
  await click(page, 'Resume cubing at #1')
  expect(await jobs(page)).toHaveLength(2)
  for (const [i, token] of turns.slice(1).entries())
    await emit(page, { kind: 'turn', token, cube: 0, time: 100 + i * 100 })
  await expect(page.getByText('Swap the cubes')).toBeVisible()
  const second = inverse(b.moves)
  await emit(page, { kind: 'turn', token: second[0], cube: 1, time: 0 })
  const c = (await jobs(page))[2]
  expect(apply(c.moves.map(ganTurn))).toEqual(apply(await scramble({ seed: 'cubing', number: 1 })))
  await emit(page, { kind: 'prepared', frame: 'URFDLB', turns: c.moves, cube: 0 })
  for (const [i, token] of second.slice(1).entries())
    await emit(page, { kind: 'turn', token, cube: 1, time: 100 + i * 100 })
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('db')!))
  expect(saved.map((a: { sequence: string }) => a.sequence)).toEqual(['v1.club.13', 'v1.club.12'])
  await click(page, 'End session')
  await click(page, 'Sequence')
  await expect(page.getByRole('button', { name: 'Resume club at #14' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume cubing at #1' })).toBeVisible()
})
