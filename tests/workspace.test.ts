import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acceptsTurns, allowed, permitted, privatePopup } from '../src/lib/rooms/workspace.ts'

test('shared panels opt in explicitly, including when a new private dialog is added', () => {
  for (const popup of ['rooms', 'pair', 'unknown']) assert.ok(privatePopup(popup))
  for (const popup of ['', 'methods', 'results', 'cases', 'sequence', 'notation'])
    assert.ok(!privatePopup(popup))
})
test('Only cube previews and the main workspace accept collaborative turns', () => {
  for (const name of ['', 'courses', 'notation']) {
    assert.ok(acceptsTurns(name))
    assert.ok(!privatePopup(name))
  }
  for (const name of ['pair', 'rooms', 'methods', 'cases', 'results', 'sequence', 'private', 'unknown'])
    assert.ok(!acceptsTurns(name))
})

test('workspace presentation supports trainer controls and excludes scripts, navigation and resources', () => {
  for (const tag of ['button', 'form', 'select', 'summary', 'svg', 'path']) assert.ok(allowed(tag))
  for (const tag of ['script', 'iframe', 'style', 'img', 'a', 'object', 'link', 'foreignObject'])
    assert.ok(!allowed(tag))
  for (const name of ['onclick', 'href', 'action', 'src', 'id', 'formaction', 'srcdoc'])
    assert.ok(!permitted(name, 'test'))
  for (const type of ['password', 'file', 'image']) assert.ok(!permitted('type', type))
  assert.ok(!permitted('style', 'width: 42%; position: fixed'))
  assert.ok(!permitted('style', 'background: url(https://example.org)'))
  assert.ok(!permitted('fill', 'url(https://example.org)'))
  assert.ok(permitted('style', 'grid-column: 2; grid-row: 1;'))
  assert.ok(permitted('style', 'background: rgb(0, 40, 120);'))
  assert.ok(permitted('style', '--accent: #33bbff;'))
})
