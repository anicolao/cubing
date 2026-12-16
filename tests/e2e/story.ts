import { environment as env } from '../environment.mjs'
import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { StepInventory, identifyPng, comparePng, type Image } from '@anicolao/e2e'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import suite from '../suite.json' with { type: 'json' }
type Entry = { id: string; caption: string; image: Image }
export function story(page: Page, info: TestInfo, name: keyof typeof suite, title: string) {
  const inventory = new StepInventory(suite[name])
  const candidate = process.env.CANDIDATE === '1'
  const dir = (candidate ? '.e2e/candidate/' : 'tests/baselines/') + env + '/' + name
  const entries: Entry[] = []
  const browser = page.context().browser()!.version()
  const baseline = candidate ? null : JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
  if (baseline) {
    expect(baseline.browser).toBe(browser)
    expect(baseline.entries.map((e: Entry) => e.id)).toEqual(suite[name])
  }
  let docs = '# ' + title + '\n'
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return {
    async step(
      id: string,
      caption: string,
      action: () => Promise<unknown>,
      verify: () => Promise<unknown>
    ) {
      inventory.record(id)
      const file = String(entries.length + 1).padStart(3, '0') + '-' + id + '.png'
      await test.step(caption, async () => {
        await action()
        await verify()
        await test.step(
          'Check layout and exact PNG',
          async () => {
            await page.mouse.move(0, 0)
            const layout = await page.evaluate(async () => {
              await document.fonts.ready
              return document.documentElement.scrollWidth <= innerWidth
            })
            expect(layout).toBe(true)
            expect(errors).toEqual([])
            const bytes = await page.screenshot({
              fullPage: true,
              animations: 'disabled',
              caret: 'hide',
              timeout: 2000
            })
            if (candidate) {
              mkdirSync(dir, { recursive: true })
              writeFileSync(dir + '/' + file, bytes)
            } else {
              const expected = baseline.entries[entries.length]
              expect(expected.caption).toBe(caption)
              const result = comparePng(bytes, expected.image)
              if (!result.ok) {
                writeFileSync(info.outputPath('actual.png'), bytes)
                writeFileSync(info.outputPath('expected.png'), readFileSync(dir + '/' + file))
                expect(result.actual).toEqual(result.expected)
              }
            }
            entries.push({ id, caption, image: identifyPng(bytes) })
            docs += '\n## ' + entries.length + '. ' + caption + '\n\n![' + id + '](' + file + ')\n'
          },
          { timeout: 2000 }
        )
      })
    },
    finish() {
      inventory.finish()
      if (candidate) {
        writeFileSync(
          dir + '/manifest.json',
          JSON.stringify({ browser, environment: env, entries }, null, 2) + '\n'
        )
        writeFileSync(dir + '/README.md', docs)
      }
    }
  }
}
