import { emit, simulateRadio } from '../radio.ts'
import { quarters } from '../../src/lib/sequence.ts'
import { test, expect, type Page } from '@playwright/test'
import { blueBlock, rolledBlocks } from '../roux.ts'
import { story } from './story.ts'
import { solved, apply, inverse, colors, faces, pieces } from '../../src/lib/cube.ts'
import { courses } from '../../src/lib/lessons.ts'
import { recognitionSet } from '../../src/lib/fridrich.ts'
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const title = (page: Page, name: string) =>
  expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
async function cube(page: Page, state: number[], panels = 'LBD', focus?: string) {
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', state.join(''))
  const views = page.locator('[data-face]')
  await expect(views).toHaveCount(panels.length)
  const actual = await views.evaluateAll((items) =>
    items.map((item) => ({
      face: item.getAttribute('data-face'),
      colors: [...item.querySelectorAll('.sticker')].map((tile) => getComputedStyle(tile).fill)
    }))
  )
  const rgb = (hex: string) =>
    'rgb(' +
    hex
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16))
      .join(', ') +
    ')'
  // Inspect every reflected sticker independently of the app's mask calculation.
  const visible = (i: number) => {
    const piece = pieces[i]
    if (!focus || piece.length === 1) return true
    const colors = piece.map((j) => faces[state[j]])
    if (focus === 'cross') return piece.length === 2 && colors.includes('D')
    if (focus === 'edges') return piece.length === 2 && state[i] === 0
    if (focus === 'orient') return state[i] === 0
    if (focus === 'corners') return piece.length === 3 || !colors.includes('U')
    return (
      (piece.length === 2 && colors.includes('D')) ||
      (colors.every((c) => focus.includes(c) || c === 'D') &&
        focus.split('').every((c) => colors.includes(c)))
    )
  }
  if (focus)
    expect(state.filter((_, i) => visible(i))).toHaveLength(
      focus === 'cross'
        ? 14
        : focus === 'edges'
          ? 10
          : focus === 'orient'
            ? 14
            : focus === 'corners'
              ? 46
              : 19
    )
  expect(actual).toEqual(
    [...panels].map((face) => {
      const start = faces.indexOf(face) * 9
      return {
        face,
        colors: state
          .slice(start, start + 9)
          .map((i, k) => rgb(visible(start + k) ? colors[i] : '#505d70'))
      }
    })
  )
}

test('Explore the four CFOP stages', async ({ page }, info) => {
  const s = story(page, info, 'learn', 'Learn the four stages of CFOP')
  await s.step(
    'cross',
    'Find the white and green edge',
    () => page.goto('/'),
    async () => {
      await title(page, 'Align a white edge')
      await cube(page, courses[0][0].start, 'LBD', 'cross')
    }
  )
  await s.step(
    'insert',
    'Advance two moves and check the cross',
    async () => {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowRight')
    },
    () => cube(page, apply(['U', 'F2'], courses[0][0].start), 'LBD', 'cross')
  )
  await s.step(
    'rotate',
    'Inspect the right face after dragging the camera to the left',
    async () => {
      const box = (await page.locator('[data-state]').boundingBox())!
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 136, y)
      await page.mouse.up()
    },
    () => cube(page, apply(['U', 'F2'], courses[0][0].start), 'RBD', 'cross')
  )
  for (const [i, id] of ['pair', 'oll', 'pll'].entries()) {
    const lesson = courses[i + 1][0]
    await s.step(
      id,
      'Study ' + lesson.title,
      () =>
        page
          .locator('.stages button')
          .nth(i + 1)
          .click(),
      async () => {
        await title(page, lesson.title)
        await cube(page, lesson.start, 'LBD', id === 'pair' ? 'FR' : id === 'oll' ? 'edges' : 'corners')
      }
    )
  }
  s.finish()
})

// Supply the native transport boundary only. The app creates a real Tauri Channel.
test('Use a smart cube and replay a saved attempt', async ({ page }, info) => {
  const s = story(page, info, 'controller', 'Control a virtual case with a simulated GAN cube')
  await simulateRadio(page)
  await s.step(
    'connected',
    'Choose a nearby cube',
    async () => {
      await page.goto('/')
      await click(page, 'Connect cube')
      await click(page, 'Scan for cubes')
      await expect(page.getByRole('status')).toContainText('15 seconds')
      await expect(page.getByRole('button', { name: /MG3iXXX/ })).toHaveCount(0)
      await page.evaluate(() => window.dispatchEvent(new Event('wake-monster')))
      await expect(page.getByRole('button', { name: /MG3iXXX/ })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Stop scanning' })).toBeVisible()
      await click(page, 'Stop scanning')
      await click(page, 'Scan for cubes')
      await expect(page.getByRole('button', { name: /MG3iXXX/ })).toHaveCount(0)
      await click(page, 'GAN iCarry')
    },
    () => expect(page.locator('.connected')).toHaveAccessibleName('GAN iCarry')
  )
  await test.step('Show data and repeated turns even when Learn ignores them', async () => {
    const pill = page.locator('.connected')
    const flashes: string[] = []
    await page.exposeFunction('recordFlash', (name: string) => flashes.push(name))
    await page.evaluate(() => {
      const { recordFlash } = window as unknown as { recordFlash: (name: string) => void }
      document.addEventListener('animationstart', (event) => {
        const light = event.target as HTMLElement
        if (light.closest('.signal')) recordFlash(light.className)
      })
    })
    const data = () =>
      page.evaluate(() =>
        window.dispatchEvent(new CustomEvent('cube', { detail: { kind: 'activity' } }))
      )
    await data()
    await expect.poll(() => flashes).toEqual(['data-light'])
    await expect(pill.locator('.last-turn')).toHaveText('–')
    await emit(page, "L'") // R' has no binding in Learn
    await expect.poll(() => flashes).toEqual(['data-light', 'turn-light'])
    await emit(page, "L'")
    await expect.poll(() => flashes).toEqual(['data-light', 'turn-light', 'turn-light'])
    await data()
    await expect.poll(() => flashes).toEqual(['data-light', 'turn-light', 'turn-light', 'data-light'])
    await expect(pill.locator('.turn-light')).toHaveCSS('opacity', '0')
    await expect(pill.locator('.last-turn')).toHaveText("R'")
    await title(page, 'CFOP essentials')
    await cube(page, courses[0][0].start, 'LBD', 'cross')
  })
  await s.step(
    'armed',
    'Start practice with a right turn',
    () => emit(page, 'L'),
    async () => {
      await title(page, 'Timed drill')
      await cube(page, courses[0][0].start, 'LBD', 'cross')
    }
  )
  await s.step(
    'completed',
    'Complete the cross in three turns and 1.25 seconds',
    async () => {
      await emit(page, 'D', 100)
      await emit(page, 'F', 900)
      await emit(page, 'F', 1350)
    },
    async () => {
      await expect(page.locator('.stats')).toContainText('1.25 s')
      await expect(page.locator('.success')).toContainText('Case complete')
      await cube(page, apply(['U', 'F2'], courses[0][0].start), 'LBD', 'cross')
    }
  )
  await s.step(
    'retry',
    'Restore the same virtual position without undoing the physical turns',
    () => emit(page, 'L'),
    async () => {
      await cube(page, courses[0][0].start, 'LBD', 'cross')
      await expect(page.locator('.stats')).toContainText('0 turns')
    }
  )
  await s.step(
    'interrupted',
    'Interrupt the second attempt before it can count',
    async () => {
      await emit(page, 'D', 2000)
      await emit(page, 'drop')
    },
    async () => {
      await expect(page.getByText(/Attempt interrupted/)).toBeVisible()
      await expect(page.locator('.signal')).toHaveCount(0)
    }
  )
  await s.step(
    'saved',
    'Reload and find just one completed attempt',
    async () => {
      await page.reload()
      await click(page, 'History')
    },
    () => expect(page.locator('.record')).toHaveCount(1)
  )
  await s.step(
    'replay',
    'Replay the recorded turns through the final position',
    async () => {
      await page.locator('.record').click()
      await page.getByTitle('Go to move 3', { exact: true }).click()
      await expect(page.getByRole('button', { name: /Cross · Potential/ })).toBeEnabled()
    },
    () => cube(page, apply(['U', 'F2'], courses[0][0].start))
  )
  await page.getByRole('button', { name: /Cross · Potential/ }).click()
  await emit(page, 'D', 3000)
  await expect(page.locator('.transport')).toContainText('1 / 2')
  await emit(page, "D'", 3400)
  await expect(page.locator('.transport')).toContainText('0 / 2')
  await expect(page.locator('.sticker.muted')).toHaveCount(40)
  s.finish()
})

test('Follow a lesson on a Bluetooth cube and start again', async ({ page }, info) => {
  const s = story(page, info, 'review', 'Review Sune without a timer')
  await simulateRadio(page)
  const { start, moves } = courses[2][3]
  const status = page.getByRole('status')
  async function progress(count: number, extra: string[] = []) {
    await title(page, 'Guided practice')
    await title(page, 'Sune')
    await expect(page.getByRole('progressbar')).toHaveAttribute('value', String(count))
    await expect(page.locator('.tokens .matched')).toHaveText(moves.slice(0, count))
    await expect(page.locator('[aria-current="step"]')).toHaveText(moves.slice(count, count + 1))
    await cube(page, apply([...moves.slice(0, count), ...extra], start), 'LBD', 'orient')
  }
  await s.step(
    'start',
    'Review the same case from its initial position',
    async () => {
      await page.goto('/')
      await click(page, 'Connect cube')
      await click(page, 'Scan for cubes')
      await click(page, 'GAN iCarry')
      await click(page, 'Case library')
      await page.getByLabel('Find a case').fill('Sune')
      await click(page, 'Sune')
      await emit(page, 'L') // R starts practice
      await emit(page, 'F')
      await click(page, 'Practice with guidance')
    },
    () => progress(0)
  )
  await s.step(
    'correct',
    'Keep the first move while correcting a wrong left turn',
    async () => {
      await emit(page, 'L') // R counts as an algorithm move
      await emit(page, 'R') // L must not skip the lesson
    },
    async () => {
      await expect(status).toHaveText("Undo with L'")
      await progress(1, ['L'])
    }
  )
  await s.step(
    'half',
    'Undo the error and turn halfway through U2 in the reverse direction',
    async () => {
      await emit(page, "R'")
      await progress(1)
      for (const token of ['D', "L'", 'D', 'L', "D'"]) await emit(page, token)
    },
    async () => {
      await expect(status).toHaveText("Repeat U' to finish U2")
      await progress(5, ["U'"])
    }
  )
  await s.step(
    'complete',
    'Finish the sequence without recording a timed solve',
    async () => {
      await emit(page, "D'")
      await emit(page, "L'")
    },
    async () => {
      await progress(7)
      await expect(status).toHaveText('Sequence complete')
      // Only the single F in the earlier timed attempt was recorded.
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('db') ?? '[]'))
      expect(saved).toHaveLength(1)
      expect(saved[0]).toMatchObject({ interrupted: 'reset', turns: [{ token: 'F' }] })
    }
  )
  await s.step(
    'restart',
    'Restart from the cube with D2 or use Reset to start',
    async () => {
      await emit(page, 'U')
      await emit(page, 'U')
      await progress(0)
      await emit(page, 'L')
      await progress(1)
      await click(page, 'Reset to start')
      await progress(0)
      await click(page, 'Learn this case')
      await emit(page, 'B')
      await emit(page, 'F')
      await emit(page, "U'")
      await emit(page, "U'")
    },
    () => progress(0)
  )
  s.finish()
})

test('Advance from OLL to PLL with the cube', async ({ page }, info) => {
  // Keep this screenshot on the authored OLL alignment. Other offsets have dedicated coverage.
  await page.addInitScript(() => {
    Math.random = () => 0
  })
  const s = story(page, info, 'last-layer', 'Recognise the transition from OLL to PLL')
  await simulateRadio(page)
  const active = page.locator('.stages [aria-pressed="true"]')
  const label = page.locator('article .eyebrow')
  await s.step(
    'oll',
    'Finish H shape and see which stage comes next',
    async () => {
      await page.goto('/')
      await click(page, 'Connect cube')
      await click(page, 'Scan for cubes')
      await click(page, 'GAN iCarry')
      await click(page, 'Case library')
      await page.getByLabel('Find a case').fill('H shape')
      await click(page, 'H shape')
      await emit(page, 'L') // physical R in the yellow-up grip starts practice
      await cube(page, courses[2][9].start, 'LBD', 'orient')
      for (const [i, token] of "L D L' D L D' L' D L D D L'".split(' ').entries())
        await emit(page, token, i * 100)
    },
    async () => {
      await expect(active).toContainText('2-look OLL')
      await expect(label).toHaveText('2-look OLL · Case 10 / 10')
      await expect(page.locator('.actions .primary')).toHaveText('Start 2-look PLL')
    }
  )
  await s.step(
    'pll',
    'Advance with U to the first PLL case with yellow already on top',
    () => emit(page, 'D'),
    async () => {
      await title(page, 'Adjacent corners')
      await expect(active).toContainText('2-look PLL')
      await expect(label).toHaveText('2-look PLL · Case 01 / 06')
      await cube(page, courses[3][0].start, 'LBD', 'corners')
    }
  )
  await s.step(
    'line',
    'Select OLL again to practise the horizontal line',
    () => page.getByRole('button', { name: /2-look OLL/ }).click(),
    async () => {
      await title(page, 'Line')
      await expect(active).toContainText('2-look OLL')
      await expect(label).toHaveText('2-look OLL · Case 01 / 10')
      await cube(page, courses[2][0].start, 'LBD', 'edges')
    }
  )
  s.finish()
})

test('Recover a saved cube after a timeout', async ({ page }, info) => {
  const s = story(page, info, 'reconnect', 'Reconnect a remembered Monster Go')
  await simulateRadio(page, true)
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const wake = () => page.evaluate(() => window.dispatchEvent(new Event('wake-monster')))
  const retry = 'Reconnect MG3iXXX [MG3iabc]'
  await s.step(
    'timeout',
    'Retry a silent failure manually and discard expired scan results',
    async () => {
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
      await page.clock.runFor(50)
      await wake()
      await expect.poll(() => page.evaluate(() => sessionStorage.getItem('connections'))).toBe('1')
      await expect(page.getByText('Connection timed out.')).toHaveCount(0)
      await click(page, 'Connect cube')
      await click(page, retry)
      await expect(page.getByRole('status')).toContainText('Turn your cube')
      await expect(page.getByRole('button', { name: 'GAN iCarry' })).toBeVisible()
      await wake()
    },
    async () => {
      await expect(page.getByText('Connection timed out.')).toBeVisible()
      await expect(page.getByRole('button', { name: /^(MG3i|GAN)/ })).toHaveCount(0)
    }
  )
  await s.step(
    'rescan',
    'Cancel without forgetting the cube and start a new scan',
    async () => {
      await click(page, retry)
      await wake()
      await click(page, 'Cancel connection')
      await click(page, retry)
    },
    async () => {
      await expect(page.getByRole('status')).toBeVisible()
      await expect(page.getByRole('button', { name: 'GAN iCarry' })).toBeVisible()
    }
  )
  await s.step('ready', 'Connect when the saved cube wakes up', wake, () =>
    expect(page.locator('.connected')).toHaveAccessibleName('MG3iXXX [MG3iabc]')
  )
  s.finish()
})

test('Guide a physical scramble', async ({ page }, info) => {
  const s = story(page, info, 'physical', 'Time a physical solve with simulated turns')
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await s.step(
    'scramble',
    'Start from a solved physical cube',
    async () => {
      await page.goto('/')
      await click(page, 'Train')
      await page.evaluate(() => localStorage.setItem('scramble:', 'v1.club.1'))
      await click(page, 'Physical')
      await title(page, 'Follow the scramble')
    },
    () => cube(page, solved)
  )
  const scramble = await page.locator('.tokens span').allTextContents()
  expect(scramble.join(' ')).toBe("B2 F2 U L2 D B2 U F2 U' R2 B2 D' L2 U R' B R2 F D' F2 U' B2 R'")
  const tokens = quarters(scramble)
  const enter = async (t: string) => {
    await page.keyboard.press((t.length === 2 ? 'Shift+' : '') + t[0].toLowerCase())
  }
  await s.step(
    'armed',
    'Follow the guided scramble with the timer stopped',
    async () => {
      for (const t of tokens) await enter(t)
    },
    async () => {
      await title(page, 'Solve the cube')
      await cube(page, apply(tokens))
    }
  )
  await s.step(
    'recorded',
    'Solve and check that setup turns were excluded',
    async () => {
      for (const t of inverse(tokens)) {
        await page.clock.fastForward(200)
        await enter(t)
      }
    },
    async () => {
      await expect(page.locator('.success')).toContainText('Solve recorded')
      await expect(page.locator('.stats')).toContainText('34 turns')
      await expect(page.locator('.stats')).toContainText('6.60 s')
      const colour = page.getByLabel('Cross colour')
      await colour.selectOption({ label: 'Blue' })
      await expect(colour).toHaveValue('B')
      await colour.selectOption('auto')
      await cube(page, solved)
    }
  )
  await page.getByLabel('Cross colour').selectOption('B')
  await click(page, 'Review splits')
  await expect(page.getByLabel('Cross colour')).toHaveValue('B')
  s.finish()
})

test('Use the narrow layout', async ({ page }, info) => {
  // Keep this screenshot on the authored OLL alignment. Other offsets have dedicated coverage.
  await page.addInitScript(() => {
    Math.random = () => 0
  })
  const s = story(page, info, 'phone', 'Practise on a narrow screen')
  await page.setViewportSize({ width: 390, height: 844 })
  await s.step(
    'lesson',
    'Open the Sune lesson from the library',
    async () => {
      await page.goto('/')
      await click(page, 'Case library')
      await page.getByLabel('Find a case').fill('Sune')
      await click(page, 'Sune')
    },
    () => title(page, 'Sune')
  )
  await s.step(
    'practice',
    'Reveal the solution during a drill',
    async () => {
      await click(page, 'Train this case')
      await click(page, 'Show solution')
    },
    () => expect(page.locator('.tokens span')).toHaveText(courses[2][3].moves)
  )
  await s.step(
    'review',
    'Follow the first three moves of Sune with on-screen and keyboard turns',
    async () => {
      await click(page, 'Practice with guidance')
      await click(page, 'R')
      await click(page, 'U')
      await page.keyboard.press('Shift+r')
    },
    async () => {
      const { moves, start } = courses[2][3]
      await cube(page, apply(moves.slice(0, 3), start), 'LBD', 'orient')
      await expect(page.getByRole('status')).toHaveText('Next U')
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', '3')
    }
  )
  s.finish()
})

test('Create a method and inspect a recorded stage', async ({ page }, info) => {
  const s = story(page, info, 'method', 'Build a method and inspect a split')
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const picker = page.getByTitle('Choose or edit a method')
  const splits = page.getByRole('region', { name: 'Stage analysis' })
  await s.step(
    'library',
    'Choose a starting method in Train',
    async () => {
      await page.goto('/')
      await click(page, 'Train')
      await picker.click()
    },
    () => title(page, 'Solve methods')
  )
  await s.step(
    'edit',
    'Set the white cross target and name its split',
    async () => {
      await click(page, 'New method')
      await page.getByLabel('Method name').fill('Cross training')
      await page.getByLabel('Stage name').fill('White edges')
      await click(page, 'Clear')
      await expect(page.getByText(/Select target stickers/)).toBeVisible()
      await click(page, 'Down sticker 2')
      await expect(page.getByRole('button', { name: 'Down sticker 2' })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await page.getByLabel('Target preset').selectOption({ label: 'Cross' })
      await click(page, 'Add stage')
      await page.getByLabel('Stage name').fill('Pair')
      await page.getByTitle('Move stage up').click()
      await page.getByTitle('Remove stage').click()
      await click(page, 'None')
      await expect(page.getByText(/Choose at least one allowed/)).toBeVisible()
      await click(page, 'R U F')
      await click(page, 'Allow R')
      await expect(page.getByRole('button', { name: 'Allow R', exact: true })).toHaveAttribute(
        'aria-pressed',
        'false'
      )
    },
    async () => {
      await expect(page.getByLabel('Stage name')).toHaveValue('White edges')
      await expect(page.locator('.face [aria-pressed="true"]')).toHaveCount(8)
    }
  )
  await s.step(
    'result',
    'Solve the cross and check the split',
    async () => {
      await click(page, 'Save method')
      await click(page, 'Use for training')
      await expect(picker).toContainText('Cross training')
      await page.reload()
      await click(page, 'Train')
      await expect(picker).toContainText('Cross training')
      await page.keyboard.press('r')
      await page.clock.fastForward(250)
      await page.keyboard.press('Shift+r')
      for (const token of ['U', 'F', 'F']) {
        await page.clock.fastForward(250)
        await click(page, token)
        if (token === 'U') await expect(picker).toBeDisabled()
      }
    },
    async () => {
      await expect(splits).toContainText('1.00 s')
      await expect(splits).toContainText('White edges')
      await expect(splits).toContainText('Not reached')
    }
  )
  await s.step(
    'boundary',
    'Jump to the last turn of the cross',
    async () => {
      await click(page, 'Review splits')
      await click(page, 'End of White edges')
      await expect(page.getByRole('button', { name: 'White edges · Potential · 0.50 s' })).toBeEnabled()
    },
    async () => {
      await expect(page.locator('.transport')).toContainText('5 / 5')
      await cube(page, apply(['U', 'F', 'F'], courses[0][0].start))
    }
  )
  await s.step(
    'shortest',
    'Compare the shortest legal cross with the recorded moves',
    async () => {
      await click(page, 'White edges · Potential · 0.50 s')
      await expect(page.locator('.transport')).toContainText('0 / 2')
      await page.getByTitle('Next move', { exact: true }).click()
    },
    async () => {
      await expect(splits).toContainText('2 fewer moves')
      await expect(splits).toContainText('0.50 s saved')
      await expect(splits).toContainText('Outside this stage’s move set · R')
      await expect(page.locator('[data-state]')).toHaveAttribute(
        'data-state',
        apply(['U'], courses[0][0].start).join('')
      )
      await expect(page.locator('.sticker.muted')).toHaveCount(40)
      const bars = await page
        .locator('.track span')
        .evaluateAll((nodes) =>
          nodes.map((n) => [n.getBoundingClientRect().width, getComputedStyle(n).backgroundColor])
        )
      expect(bars[0][0]).toBeCloseTo(Number(bars[1][0]) * 2, 1)
      expect(bars[0][1]).not.toEqual(bars[1][1])
    }
  )
  await test.step('Switch routes and play just the recorded phase', async () => {
    await click(page, 'White edges · Actual · 1.00 s')
    await expect(page.locator('[data-state]')).toHaveAttribute(
      'data-state',
      courses[0][0].start.join('')
    )
    await click(page, 'Play Yours · White edges')
    await page.clock.runFor(3000)
    await expect(page.locator('.transport')).toContainText('4 / 4')
    await expect(page.getByTitle('Play moves')).toBeVisible()
    await click(page, 'Focus pieces')
    await cube(page, apply(['U', 'F2'], courses[0][0].start))
    await click(page, 'Suggested move 1 U')
    await expect(page.locator('.transport')).toContainText('1 / 2')
  })
  await s.step(
    'compare',
    'Compare the same moves with Roux without changing history',
    async () => {
      await picker.click()
      await page.getByRole('button', { name: /Roux/ }).click()
      await click(page, 'Analyse replay')
    },
    async () => {
      await expect(splits).toContainText('First block')
      await expect(page.locator('.phase-caption')).toHaveCount(0)
      await expect(splits.getByText(/Queued|Searching/)).toHaveCount(0)
      await expect(page.getByText(/Recorded with Cross training/)).toBeVisible()
    }
  )
  s.finish()
})

test('Editing and deleting a private draft leaves a saved solve intact on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await click(page, 'Train')
  const picker = page.getByTitle('Choose or edit a method')
  await picker.click()
  await click(page, 'Duplicate')
  const name = page.getByLabel('Method name')
  await name.fill('Personal CFOP')
  await page.getByLabel('Stage name').fill('Initial cross')
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
  await click(page, 'Save method')
  await click(page, 'Use for training')
  for (const token of ['U', 'F', 'F']) await click(page, token)
  await picker.click()
  await click(page, 'Edit')
  await name.fill('Newer draft')
  await page.getByLabel('Stage name').fill('Changed')
  await click(page, 'Save method')
  await page.getByTitle('Delete draft').click()
  await page.locator('dialog .actions').getByRole('button', { name: 'Delete draft' }).click()
  await click(page, 'Close')
  await page.reload()
  await click(page, 'History')
  await page.locator('.record').click()
  await expect(page.locator('.splits')).toContainText('Initial cross')
  await expect(picker).toContainText('Personal CFOP')
  const potential = page.getByRole('button', { name: /Initial cross · Potential/ })
  await expect(potential).toBeEnabled()
  const workers = page.workers()
  expect(workers.length).toBeGreaterThan(0)
  await potential.click()
  await expect(page.locator('.sequence')).toHaveCount(2)
  expect(await page.locator('.splits').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBeTruthy()
  await click(page, 'Full solve')
  await click(page, 'Back to history')
  await page.locator('.record').click()
  await expect(potential).toBeEnabled()
  expect(page.workers()).toEqual(workers)
  await picker.click()
  await expect(page.getByLabel('Method ID', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Duplicate' })).toBeVisible()
})

test('History detects a blue Roux block and jumps to the actual split on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const attempt = blueBlock()
  await page.addInitScript(
    (record) => localStorage.setItem('attempts', JSON.stringify([record])),
    attempt
  )
  await page.goto('/')
  await click(page, 'History')
  await page.locator('.record').click()
  const selector = page.getByLabel('First block · side / bottom')
  await expect(selector.locator('option:checked')).toHaveText('Auto · Blue / White')
  const splits = page.locator('.splits')
  expect(await splits.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  const jump = splits.getByRole('button', { name: 'End of First block' })
  await jump.click()
  await expect(page.locator('.transport')).toContainText('4 / 29')
  await cube(page, apply(['B', 'L', 'F', 'D'], attempt.start))
  await click(page, 'End of CMLL')
  await expect(page.locator('.transport')).toContainText('16 / 29')
  await splits.locator('.expand').filter({ hasText: 'Second block' }).click()
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply(['B', 'L', 'F', 'D'], attempt.start).join('')
  )
  await expect(page.locator('.sticker.muted')).toHaveCount(36)
  await page.getByRole('button', { name: /CMLL · Potential/ }).click()
  await expect(page.locator('.sequence').last()).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.scene')).toBeInViewport({ ratio: 1 })
  await selector.selectOption({ label: 'Red / White' })
  await expect(page.locator('.phase-caption')).toHaveCount(0)
  await jump.click()
  await expect(page.locator('.transport')).toContainText('27 / 29')
  await selector.selectOption('auto')
  await jump.click()
  await expect(page.locator('.transport')).toContainText('4 / 29')
})

test('Explore the time chart and replay a Roux phase', async ({ page }, info) => {
  const s = story(page, info, 'analysis', 'Compare phases of a blue Roux solve')
  const attempt = blueBlock()
  await page.addInitScript(
    (record) => localStorage.setItem('attempts', JSON.stringify([record])),
    attempt
  )
  await s.step(
    'times',
    'Compare actual and potential times for four phases',
    async () => {
      await page.goto('/')
      await click(page, 'History')
      await page.locator('.record').click()
    },
    async () => {
      await expect(page.locator('.chart .barline:enabled')).toHaveCount(8)
      await expect(page.locator('.recording button')).toHaveCount(29)
    }
  )
  await s.step(
    'corners',
    'Expand the corner phase and follow only its four corners',
    async () => {
      await page.locator('.expand').filter({ hasText: 'CMLL' }).click()
      await page.getByTitle('Next move', { exact: true }).click()
    },
    async () => {
      await expect(page.locator('.sequence')).toHaveCount(2)
      await expect(page.locator('.sticker.muted')).toHaveCount(36)
      await expect(page.locator('[data-state]')).toHaveAttribute(
        'data-state',
        apply(
          attempt.turns.slice(0, 8).map((t) => t.token),
          attempt.start
        ).join('')
      )
    }
  )
  await page.getByRole('button', { name: /CMLL · Potential/ }).click()
  await expect(page.locator('.transport')).toContainText('0 / 7')
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply(
      attempt.turns.slice(0, 7).map((t) => t.token),
      attempt.start
    ).join('')
  )
  await page.locator('.expand').filter({ hasText: 'CMLL' }).click()
  await expect(page.locator('.sequence')).toHaveCount(0)
  await expect(page.locator('.sticker.muted')).toHaveCount(0)
  s.finish()
})

test('Roux replay puts the upside-down blocks underneath CMLL without adding turns', async ({
  page
}) => {
  const attempt = rolledBlocks()
  await page.addInitScript(
    (record) => localStorage.setItem('attempts', JSON.stringify([record])),
    attempt
  )
  await page.goto('/')
  await click(page, 'History')
  await page.locator('.record').click()
  const splits = page.locator('.splits')
  const corners = splits.locator('.phase').filter({ hasText: 'CMLL' })
  await expect(corners).toContainText('9 turns')
  await expect(corners).toContainText('White up · Blue left')
  await click(page, 'End of Second block')
  await expect(page.locator('.transport')).toContainText('11 / 37')
  const boundary = await page.locator('[data-state]').getAttribute('data-state')
  expect(boundary!.slice(9 + 3, 18)).toBe('222222')
  expect(boundary!.slice(36 + 3, 45)).toBe('555555')
  expect(boundary![4]).toBe('3')
  await corners.locator('.expand').click()
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', boundary!)
  await expect(page.locator('.sticker.muted')).toHaveCount(36)
  await click(page, "Yours move 1 U'")
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply(["U'"], [...boundary!].map(Number)).join('')
  )
  await page.getByRole('button', { name: /CMLL · Potential/ }).click()
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', boundary!)
  const first = await corners.locator('.sequence.suggested .sequence-moves button').first().innerText()
  await page.getByTitle('Next move', { exact: true }).click()
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    apply([first], [...boundary!].map(Number)).join('')
  )
  await click(page, 'End of Last six edges')
  await expect(page.locator('.transport')).toContainText('37 / 37')
  await expect(page.locator('[data-state]')).toHaveAttribute(
    'data-state',
    [3, 2, 1, 0, 5, 4].map((i) => String(i).repeat(9)).join('')
  )
})

test('Learn a trigger and locate it in a full algorithm', async ({ page }, info) => {
  // Keep this screenshot on the authored OLL alignment. Other offsets have dedicated coverage.
  await page.addInitScript(() => {
    Math.random = () => 0
  })
  const s = story(page, info, 'triggers', 'From a single trigger to a full algorithm')
  await simulateRadio(page)
  const sexy = ['R', 'U', "R'", "U'"]
  const count = page.getByRole('progressbar', { name: 'Sequences completed this session' })
  await s.step(
    'isolate',
    'Practise the four turns of the sexy move on their own',
    async () => {
      await page.goto('/')
      await click(page, 'Triggers')
      await click(page, 'Sexy move')
    },
    async () => {
      await title(page, 'Sexy move')
      await expect(page.locator('.tokens button')).toHaveText(sexy)
      await cube(page, apply(inverse(sexy)), 'LBD', 'FR')
    }
  )
  await s.step(
    'complete',
    'Follow along on a GAN cube and repeat from the start',
    async () => {
      await click(page, 'Connect cube')
      await click(page, 'Scan for cubes')
      await click(page, 'GAN iCarry')
      await emit(page, 'B')
      for (let i = 0; i < 2; i++) {
        if (i) {
          await emit(page, 'U')
          await emit(page, 'U')
          await cube(page, apply(inverse(sexy)), 'LBD', 'FR')
        }
        for (const t of ['L', 'D', "L'", "D'"]) await emit(page, t)
      }
    },
    async () => {
      await expect(page.getByRole('status')).toHaveText('Sequence complete')
      await expect(count).toHaveAttribute('value', '1')
      await cube(page, solved, 'LBD', 'FR')
      expect(await page.evaluate(() => localStorage.getItem('db'))).toBeNull()
    }
  )
  await s.step(
    'line',
    'Find the same four moves between the two front turns in Line',
    async () => {
      await emit(page, 'R') // L after completion opens the first example
      await title(page, 'Line')
      await click(page, 'Learn this case')
    },
    async () => {
      await expect(page.locator('.tokens .highlight')).toHaveText(sexy)
      await cube(page, courses[2][0].start, 'LBD', 'edges')
    }
  )
  await s.step(
    'repeat',
    'Compare both U2 inserts in Chameleon on a phone',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByLabel('Choose a trigger').selectOption('4')
      await click(page, 'Example 2')
    },
    async () => {
      await title(page, 'Chameleon')
      await expect(page.locator('.tokens .highlight')).toHaveText(['R', 'U2', "R'", 'R', 'U2', "R'"])
      await expect(page.getByRole('button', { name: /Play trigger/ })).toHaveCount(2)
      await cube(page, courses[2][6].start, 'LBD', 'orient')
    }
  )
  await click(page, 'Train this case')
  await title(page, 'Timed drill')
  await title(page, 'Chameleon')
  await cube(page, courses[2][6].start, 'LBD', 'orient')
  await click(page, 'Learn')
  await title(page, 'CFOP essentials')
  await title(page, 'Chameleon')
  const sledge = ["R'", 'F', 'R', "F'"]
  await s.step(
    'sledgehammer',
    'Join the sexy move to Sledgehammer in OLL 33',
    async () => {
      await page.setViewportSize({ width: 1240, height: 900 })
      await click(page, 'Triggers')
      await click(page, 'Sledgehammer')
      await expect(page.locator('article p')).toHaveText(
        /R′.*right forefinger for F\..*with R,.*right thumb for F′/
      )
      await expect(page.locator('.tokens button')).toHaveText(sledge)
      await cube(page, apply(inverse(sledge)), 'LBD', 'FR')
      await click(page, 'Next example')
    },
    async () => {
      await title(page, 'OLL 33 · T shape')
      await expect(page.locator('.tokens button')).toHaveText([...sexy, ...sledge])
      await expect(page.locator('.tokens .highlight')).toHaveText(sledge)
      await expect(page.getByRole('button', { name: 'Train this case' })).toHaveCount(0)
      await cube(page, apply(inverse([...sexy, ...sledge])), 'LBD', 'orient')
    }
  )
  await emit(page, 'L') // R starts untimed review for a bonus algorithm
  for (const t of ['L', 'D', "L'", "D'"]) await emit(page, t)
  await cube(page, apply(inverse(sledge)), 'LBD', 'orient')
  for (const t of ["L'", 'F', 'L', "F'"]) await emit(page, t)
  await expect(page.getByRole('status')).toHaveText('Sequence complete')
  await cube(page, solved, 'LBD', 'orient')
  await emit(page, 'R')
  await title(page, 'Diagonal corners')
  await expect(page.locator('.tokens .highlight')).toHaveText(sledge)
  await click(page, 'Train this case')
  await title(page, 'Timed drill')
  await cube(page, courses[3][1].start, 'LBD', 'corners')
  s.finish()
})

test('Play only the selected trigger, then resume or switch lesson', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await click(page, 'Triggers')
  await click(page, 'U2 insert')
  await click(page, 'Next example')
  await title(page, 'H shape')
  await click(page, 'Next example')
  await page.setViewportSize({ width: 390, height: 844 })
  const { moves, start } = courses[2][6]
  await expect(page.locator('.tokens button')).toHaveText(moves)
  for (const at of [8, 4]) {
    await click(page, 'Play trigger · ' + (at + 1) + '–' + (at + 3))
    await expect(page.locator('.scene')).toBeInViewport({ ratio: 1 })
    await cube(page, apply(moves.slice(0, at), start), 'LBD', 'orient')
    await page.clock.runFor(3200)
    await cube(page, apply(moves.slice(0, at + 3), start), 'LBD', 'orient')
    await expect(page.getByTitle('Play moves')).toBeVisible()
  }
  await page.getByTitle('Play moves').click()
  await page.clock.runFor(800)
  await cube(page, apply(moves.slice(0, 8), start), 'LBD', 'orient')
  await click(page, 'Cases')
  await page.clock.runFor(3200)
  await title(page, 'Align a white edge')
  await cube(page, courses[0][0].start, 'LBD', 'cross')
})

test('Start at a shared scramble, resume the next position and retry a saved one on a phone', async ({
  page
}, info) => {
  const s = story(page, info, 'sequence', 'Choose and revisit a shared scramble')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('scramble:', 'v1.club.1'))
  await click(page, 'Train')
  await click(page, 'Physical')
  await title(page, 'Follow the scramble')
  await s.step(
    'seed',
    'Choose the same seed and starting number as a friend',
    async () => {
      await click(page, 'Sequence')
      await page.getByLabel('Sequence seed').fill('Weekend')
      await page.getByLabel('Start at scramble').fill('17')
      await page.getByRole('heading', { name: 'Scramble sequence' }).click()
    },
    async () => expect(page.getByLabel('Start at scramble')).toHaveValue('17')
  )
  await click(page, 'Start sequence')
  await title(page, 'Follow the scramble')
  const turns = await page.locator('.tokens span').allTextContents()
  const input = async (t: string) =>
    page.keyboard.press((t.endsWith("'") ? 'Shift+' : '') + t[0].toLowerCase())
  for (const t of quarters(turns)) await input(t)
  await title(page, 'Solve the cube')
  for (const t of quarters(inverse(turns))) {
    await page.clock.fastForward(200)
    await input(t)
  }
  await page.reload()
  await click(page, 'Train')
  await click(page, 'Physical')
  await title(page, 'Follow the scramble')
  await expect(
    page.locator('article .eyebrow').first().filter({ hasText: 'weekend · #18' })
  ).toBeVisible()
  expect(await page.locator('.tokens span').allTextContents()).not.toEqual(turns)
  await click(page, 'History')
  await page.locator('.record').first().click()
  await expect(page.locator('.splits')).toContainText('Phase times')
  await expect(page.locator('.splits').getByText(/Queued|Searching/)).toHaveCount(0)
  await s.step(
    'compare',
    'Find the exact scramble in History without publishing the replay',
    () => click(page, 'Compare results · #17'),
    async () => {
      await expect(page.locator('dialog code')).toHaveText('weekend')
      await expect(page.getByRole('table')).toContainText(quarters(turns).length + '')
    }
  )
  await click(page, 'Try this scramble again')
  await title(page, 'Follow the scramble')
  await expect(page.locator('.tokens span')).toHaveText(turns)
  await click(page, 'Sequence')
  await click(page, 'Resume weekend at #18')
  await title(page, 'Follow the scramble')
  await expect(page.locator('article .eyebrow').first()).toHaveText('weekend · #18')
  s.finish()
})

test('Default to cubing and resume each seed independently across switches and reloads', async ({
  page
}) => {
  await page.goto('/')
  await page.setViewportSize({ width: 390, height: 844 })
  const expectPosition = async (seed: string, number: number) => {
    await title(page, 'Follow the scramble')
    await expect(page.locator('article .eyebrow').first()).toHaveText(seed + ' · #' + number)
  }
  const physical = async () => {
    await click(page, 'Train')
    await click(page, 'Physical')
  }
  const select = async (seed: string, number: number) => {
    await click(page, 'Sequence')
    await page.getByLabel('Sequence seed').fill(seed)
    await expect(page.getByLabel('Start at scramble')).toHaveValue(String(number))
    await click(page, 'Start sequence')
    await expectPosition(seed.toLowerCase(), number)
  }
  await physical()
  await expectPosition('cubing', 1)
  await click(page, 'New scramble')
  await expectPosition('cubing', 2)
  const second = await page.locator('.tokens span').allTextContents()
  await select('Club', 1)
  await click(page, 'New scramble')
  await click(page, 'New scramble')
  await expectPosition('club', 3)
  await select('private', 1)
  await page.reload()
  await physical()
  await expectPosition('private', 1)
  await click(page, 'Sequence')
  await click(page, 'Resume cubing at #2')
  await expectPosition('cubing', 2)
  await expect(page.locator('.tokens span')).toHaveText(second)
  await select('club', 3)
  await page.evaluate(() => localStorage.removeItem('scramble:'))
  await page.reload()
  await physical()
  await expectPosition('cubing', 2)
  await click(page, 'Sequence')
  await click(page, 'Resume private at #1')
  await expectPosition('private', 1)
})

test('Spaced repetition on a smart cube', async ({ page }, info) => {
  const s = story(page, info, 'spaced', 'Train a set and review recognition and execution')
  await simulateRadio(page)
  await page.addInitScript(() => {
    Math.random = () => 0.5
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await click(page, 'Connect cube')
  await click(page, 'Scan for cubes')
  await click(page, 'GAN iCarry')
  await click(page, 'Spaced repetition')
  await s.step(
    'sets',
    'Select Basic F2L with the cube',
    () => emit(page, 'D'),
    () => title(page, 'Basic F2L')
  )
  await s.step(
    'ready',
    'Start with R and ignore a turn during the countdown',
    async () => {
      await emit(page, 'L')
      await emit(page, 'B')
    },
    async () => {
      await expect(page.getByRole('status')).toContainText('Get ready')
      await expect(page.locator('[data-state]')).toHaveCount(0)
    }
  )
  let deviceTime = 20000
  for (let i = 0; i < 20; i++) {
    if (i) await page.clock.runFor(1400)
    if (i === 0) {
      await s.step(
        'recognize',
        'Reveal the case without a name or solution',
        () => page.clock.runFor(3000),
        async () => {
          await cube(page, courses[1][0].start)
          await expect(page.getByText('Insert on the right')).toHaveCount(0)
        }
      )
    } else await page.clock.runFor(3000)
    const facelets = await page.locator('[data-state]').getAttribute('data-state')
    const c = courses[1].find((c) => c.start.join('') === facelets)!
    expect(c).toBeDefined()
    await page.clock.runFor(i === 1 ? 1600 : 700)
    if (i === 2) {
      await s.step(
        'correct',
        'Undo a wrong move and keep the failure',
        () => emit(page, 'B', (deviceTime += 120)),
        () => expect(page.getByRole('status')).toContainText("Undo with B'")
      )
      await emit(page, "B'", (deviceTime += 120))
    }
    if (i === 4) await click(page, 'Hint · counts as failure')
    for (const t of quarters(c.moves))
      await emit(page, 'DLFURB'[faces.indexOf(t[0])] + t.slice(1), (deviceTime += i === 3 ? 550 : 120))
    if (!i)
      await s.step(
        'solved',
        'See the time to first turn and the time between turns',
        () => emit(page, 'F'),
        async () => {
          await expect(page.getByRole('status')).toContainText('Solved!')
          await expect(page.getByRole('status')).toContainText('0.70 s recognition · 0.24 s execution')
        }
      )
    else await expect(page.getByRole('status')).toContainText('Solved!')
  }
  await s.step(
    'review',
    'Inspect all 20 results and the moves for a missed case',
    async () => {
      await page.clock.runFor(1400)
      await page.getByText('Wrong moves').click()
    },
    async () => {
      const rows = page.locator('.columns section').first().locator('details')
      await expect(rows).toHaveCount(20)
      await expect(rows.nth(1)).toContainText('Slow recognition')
      await expect(rows.nth(2)).toContainText("Yours B B'")
      await expect(rows.nth(3)).toContainText('Slow execution')
      await expect(rows.nth(4)).toContainText('Assisted')
      await expect(page.getByText('18 / 20', { exact: true })).toBeVisible()
    }
  )
  await s.step(
    'cumulative',
    'Restore the set and inspect its running averages on a phone',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.reload()
      await click(page, 'Spaced repetition')
      await page.getByRole('button', { name: /Basic F2L/ }).click()
      await page.locator('.columns summary').first().click()
    },
    async () => {
      await expect(page.getByText('All sessions · 20 problems')).toBeVisible()
      await expect(page.getByText('Past sessions')).toBeVisible()
    }
  )
  await page.getByRole('button', { name: /20 \/ 20 problems/ }).click()
  await expect(page.getByText('Session review · 20 / 20')).toBeVisible()
  await expect(page.getByText('Wrong moves')).toBeVisible()
  s.finish()
})

test('Spaced repetition pauses on disconnect and restarts only the current problem', async ({
  page
}) => {
  await simulateRadio(page)
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await page.goto('/')
  await click(page, 'Connect cube')
  await click(page, 'Scan for cubes')
  await click(page, 'GAN iCarry')
  await click(page, 'Spaced repetition')
  await emit(page, 'F')
  await expect(page.getByRole('button', { name: 'Correctness only' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await click(page, 'Start 20 problems')
  await page.clock.runFor(3000)
  const before = await page.locator('[data-state]').getAttribute('data-state')
  await emit(page, 'B', 9000)
  await emit(page, 'drop')
  await title(page, 'Session paused')
  await page.clock.runFor(4000)
  await expect(page.locator('.connected')).toHaveAccessibleName('GAN iCarry')
  await expect(page.getByRole('button', { name: 'Restart problem · R' })).toBeVisible()
  await emit(page, 'L')
  await page.clock.runFor(3000)
  await expect(page.locator('[data-state]')).toHaveAttribute('data-state', before!)
  await click(page, 'End session')
  await expect(page.getByText('All sessions · 0 problems')).toBeVisible()
})

test('Quiet scanning recognizes only paired IDs across empty windows, failures and disconnections', async ({
  page
}) => {
  await simulateRadio(page, true)
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const wake = () => page.evaluate(() => window.dispatchEvent(new Event('wake-monster')))
  const scans = () => page.evaluate(() => Number(sessionStorage.getItem('scans')))
  const attempts = () => page.evaluate(() => Number(sessionStorage.getItem('connections')))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  await page.clock.runFor(50)
  expect(await scans()).toBe(1)
  expect(await attempts()).toBe(0)
  await page.evaluate(() => window.dispatchEvent(new Event('scan-ended')))
  await page.clock.runFor(1600)
  expect(await scans()).toBe(2)
  await expect(page.getByRole('button', { name: 'Connect cube' })).toBeVisible()
  await expect(page.locator('.warning')).toHaveCount(0)
  await wake()
  expect(await attempts()).toBe(1)
  await page.clock.runFor(3100)
  await wake()
  expect(await attempts()).toBe(2)
  await expect(page.locator('.warning')).toHaveCount(0)
  await page.clock.runFor(11000)
  await wake()
  await click(page, 'Connecting…')
  await click(page, 'Cancel connection')
  await click(page, 'Close')
  await page.clock.runFor(50)
  await wake()
  await expect(page.locator('.connected')).toHaveAccessibleName('MG3iXXX [MG3iabc]')
  const connectedAt = await scans()
  await page.clock.runFor(20000)
  expect(await scans()).toBe(connectedAt)
  await click(page, 'Train')
  await emit(page, 'D', 800)
  await emit(page, 'drop')
  await page.clock.runFor(1600)
  await wake()
  await expect(page.locator('.connected')).toHaveAccessibleName('MG3iXXX [MG3iabc]')
  await emit(page, 'F', 1500)
  await expect(page.getByText(/Attempt interrupted/)).toBeVisible()
  await expect(page.locator('.stats')).toContainText('1 turn')
})

test('Switching remembers both paired cubes and forgetting removes just that ID', async ({ page }) => {
  await simulateRadio(page)
  await page.goto('/')
  await click(page, 'Connect cube')
  await click(page, 'Scan for cubes')
  await click(page, 'GAN iCarry')
  await page.locator('.connected').click()
  await click(page, 'Switch cube')
  await click(page, 'Scan for cubes')
  await page.evaluate(() => window.dispatchEvent(new Event('wake-monster')))
  await click(page, 'MG3iXXX [MG3iabc]')
  await page.reload()
  await expect(page.locator('.connected')).toHaveAccessibleName('GAN iCarry')
  await page.locator('.connected').click()
  await click(page, 'Disconnect GAN iCarry and forget')
  await expect(page.getByRole('button', { name: 'Reconnect MG3iXXX [MG3iabc]' })).toBeVisible()
  await click(page, 'Close')
  await page.evaluate(() => sessionStorage.removeItem('scans'))
  await page.reload()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('scans'))).toBe('1')
  await expect(page.getByRole('button', { name: 'Connect cube' })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('wake-monster')))
  await expect(page.locator('.connected')).toHaveAccessibleName('MG3iXXX [MG3iabc]')
})

test('Study Fridrich pairs and solve from a shared cross', async ({ page }, info) => {
  const s = story(page, info, 'fridrich', 'Explore Fridrich’s F2L examples')
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  const play = async (moves: string[]) => {
    for (const t of quarters(moves)) {
      await page.clock.runFor(120)
      await page.keyboard.press((t.endsWith("'") ? 'Shift+' : '') + t[0].toLowerCase())
    }
  }
  const select = page.getByLabel('F2L lesson')
  const lesson = (name: string) => courses[1].find((c) => c.title === name)!
  const check = async (name: string) => {
    await title(page, name)
    await cube(page, lesson(name).start, 'LBD', 'FR')
  }
  const numbered = 'F2L 11 · Four-turn insert'
  await s.step(
    'numbered',
    'Find Sledgehammer in case 11',
    async () => {
      await page.goto('/')
      await page.locator('.stages button').nth(1).click()
      await click(page, 'Fridrich 24')
      await select.selectOption({ label: numbered })
    },
    () => check(numbered)
  )
  await s.step(
    'mirror',
    'Compare the reflected insert',
    async () => {
      await click(page, 'Mirrors 19')
      await select.selectOption({ label: 'F2L 11 mirror · Four-turn insert' })
    },
    () => check('F2L 11 mirror · Four-turn insert')
  )
  await s.step(
    'worked',
    'Study a Cross II opening and its trainer finish on a phone',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 })
      await click(page, 'Worked solves 7')
      await select.selectOption({ label: 'Cross II · Route 3' })
      await page.getByText('Starting scramble and cross').click()
    },
    async () => {
      await check('Cross II · Route 3')
      await expect(page.getByText('Trainer finish', { exact: true })).toHaveCount(1)
    }
  )
  const worked = lesson('Cross II · Route 3')
  const clip = worked.route!.clips[1]
  await click(page, 'Play block 2')
  await cube(page, apply(worked.moves.slice(0, clip.at), worked.start), 'LBD', 'BR')
  await page.clock.runFor((clip.length + 1) * 700)
  await cube(page, apply(worked.moves.slice(0, clip.at + clip.length), worked.start), 'LBD', 'FL')
  const first = lesson('Cross I · Route 1')
  await s.step(
    'follow',
    'Follow the first route through its bottom half turn',
    async () => {
      await page.setViewportSize({ width: 1240, height: 900 })
      await select.selectOption({ label: first.title })
      await click(page, 'Practice with guidance')
      await play(first.moves)
    },
    async () => {
      await cube(page, apply(first.moves, first.start), 'LBD', 'FL')
      await expect(page.getByLabel('Moves completed')).toHaveJSProperty('value', first.moves.length)
    }
  )
  s.finish()
  await click(page, 'Train this case')
  const block = first.moves.slice(0, first.route!.clips[1].at)
  await play(['R', "R'", ...block.slice(0, -1)])
  await cube(page, apply(block.slice(0, -1), first.start), 'LBD', 'BR')
  await play(block.slice(-1))
  await cube(page, apply(block, first.start), 'LBD', 'FR')
  await click(page, 'Practice with guidance')
  await click(page, 'Learn this case')
  await click(page, 'Spaced repetition')
  await expect(page.getByRole('button', { name: /Full F2L.*41 cases/ })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await click(page, 'Start 20 problems')
  await page.clock.runFor(3500)
  const state = await page.locator('[data-state]').getAttribute('data-state')
  const problem = recognitionSet.find((c) => c.start.join('') === state)!
  expect(problem).toBeDefined()
  await play(problem.moves)
  await expect(page.getByRole('status')).toContainText('Solved!')
  await click(page, 'End session')
  await expect(page.getByText('Correct 1 / 1')).toBeVisible()
})
