// The host runs the trainer. The room carries a keyed presentation of the
// workspace, never HTML, event handlers, account UI or the underlying database.
import type { LiveRooms } from '../account/liveRooms.svelte.ts'
import { isQuarterTurn } from '../cube.ts'
export type Link = ReturnType<LiveRooms['workspaceLink']>
export type Frame = Record<string, string>
export type Children = (string | number)[]
export type Attrs = Record<string, string>
export type Page = 'Learn' | 'Practice' | 'Train' | 'Algorithms' | 'History'
export type Controls = {
  page: () => Page
  popup: () => string
  navigate: (page: Page) => void
  turn: (token: string, bluetooth: boolean) => void
  step: (by: number) => void
  escape: () => void
}
const html = new Set(
  'section article footer div h1 h2 h3 h4 p span small b i em strong code br button input textarea select optgroup option label form fieldset legend progress details summary table thead tbody tr th td ul ol li'.split(
    ' '
  )
)
const svg = new Set('svg g rect path line polyline polygon circle ellipse'.split(' '))
const attrs = new Set(
  (
    'class role title disabled readonly required placeholder maxlength min max value label open checked selected autocomplete spellcheck autocapitalize type ' +
    'viewBox width height transform x y rx ry x1 x2 y1 y2 d points r cx cy opacity stroke-width stroke-linecap stroke-linejoin stroke-opacity fill stroke'
  ).split(' ')
)
export function allowed(tag: string) {
  return html.has(tag) || svg.has(tag)
}
export function makeElement(tag: string) {
  if (!allowed(tag)) throw Error('Unsupported workspace element')
  return svg.has(tag)
    ? document.createElementNS('http://www.w3.org/2000/svg', tag)
    : document.createElement(tag)
}
export function permitted(name: string, value: string) {
  if (name === 'style')
    return value
      .split(';')
      .every(
        (s) =>
          !s.trim() ||
          /^\s*(?:--accent|background|background-color|grid-column|grid-row|width):\s*(?:#[\da-f]{3,8}|rgb\([\d, ]+\)|[\d.]+%?)\s*$/i.test(
            s
          )
      )
  if (name === 'type') return /^(button|submit|color|number|text|search|checkbox)$/.test(value)
  if (name === 'fill' || name === 'stroke')
    return /^(#[0-9a-f]+|none|currentColor|white|black)$/i.test(value)
  return attrs.has(name) || /^aria-[a-z-]+$/.test(name)
}

const scrollRange = (el: Element) => el.scrollHeight - el.clientHeight
export function fraction(el: Element) {
  return el.scrollTop / Math.max(1, scrollRange(el))
}
export function setScroll(el: Element, value: number) {
  if (Number.isFinite(value) && value >= 0 && value <= 1)
    el.scrollTop = Math.round(scrollRange(el) * value)
}
// New dialogs must explicitly opt in before they are ever sent to another user.
const sharedDialogs = new Set(['', 'cases', 'notation', 'methods', 'courses', 'sequence', 'results'])
export const acceptsTurns = (popup: string) => !popup || popup === 'courses' || popup === 'notation'
export const privatePopup = (name: string) => !sharedDialogs.has(name)
export function share(link: Link, main: HTMLElement, dialog: HTMLDialogElement, controls: Controls) {
  const ids = new WeakMap<Element, number>()
  let serial = 0
  const targets = new Map<number, Element>()
  let previous: Frame = {}
  let dirty = true
  const invalidate = () => {
    dirty = true
  }
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          !(r.target instanceof Element) ||
          !r.target.closest('svg[data-state]') ||
          r.target.matches('svg[data-state]')
      )
    )
      dirty = true
  })
  const options = { childList: true, attributes: true, subtree: true, characterData: true }
  observer.observe(main, options)
  observer.observe(dialog, options)
  for (const event of ['input', 'change', 'scroll', 'toggle'])
    document.addEventListener(event, invalidate, true)
  // All collaborators page through the same cards, even on different-sized screens.
  const capacities = new Map<string, number>()
  let grid: Element | null = null
  function fitGrid() {
    grid?.dispatchEvent(new CustomEvent('gridlimit', { detail: Math.min(...capacities.values()) }))
  }
  function publish() {
    for (const guest of capacities.keys()) {
      if (!link.isGuest(guest)) {
        capacities.delete(guest)
        fitGrid()
      }
    }
    const popup = controls.popup()
    const page = controls.page()
    if (!dirty && previous.page === page && previous.popup === (privatePopup(popup) ? 'private' : popup))
      return
    dirty = false
    const cards = dialog.querySelector('.algorithms .cards')
    if (cards !== grid) {
      grid = cards
      capacities.clear()
    }
    targets.clear()
    const frame: Frame = { page, popup, scroll: String(fraction(document.documentElement)) }
    function children(parent: Element): Children {
      const result: Children = []
      for (const child of parent.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          result.push(child.textContent ?? '')
          continue
        }
        if (!(child instanceof Element) || !allowed(child.localName)) continue
        let id = ids.get(child)
        if (!id) {
          ids.set(child, (id = ++serial))
        }
        const key = 'n' + id
        result.push(id)
        if (child.matches('svg[data-state]')) {
          frame[key] = JSON.stringify(['cube', (child as SVGElement).dataset])
          continue
        }
        const a: Attrs = {}
        for (const { name, value } of child.attributes) if (permitted(name, value)) a[name] = value
        if (child instanceof HTMLInputElement) {
          a.value = child.value
          if (child.checked) a.checked = ''
          else delete a.checked
        }
        if (child instanceof HTMLTextAreaElement) a.value = child.value
        if (child instanceof HTMLSelectElement) a.choice = String(child.selectedIndex)
        if (child.hasAttribute('data-owner')) {
          a.disabled = ''
          a.title = 'Only the host can confirm this action'
        } else if (
          child.matches('button,select,input,textarea,summary,form,.rail,.sequence-moves,.scene')
        )
          targets.set(id, child)
        if (child.matches('.rail,.sequence-moves') && (child.scrollTop || child.scrollLeft))
          a.offset = child.scrollTop + ',' + child.scrollLeft
        frame[key] = JSON.stringify([child.localName, a, children(child)])
      }
      return result
    }
    if (privatePopup(popup)) {
      frame.popup = 'private'
    } else {
      frame.main = JSON.stringify(children(main))
      if (popup) {
        frame.dialog = JSON.stringify(children(dialog))
        frame.top = String(fraction(dialog))
      }
    }
    const patch: Record<string, string | null> = {}
    for (const key of Object.keys(previous)) if (!(key in frame)) patch[key] = null
    for (const [key, val] of Object.entries(frame)) if (previous[key] !== val) patch[key] = val
    if (Object.keys(patch).length) link.publish(patch)
    previous = frame
  }

  function apply(raw: string, from: string) {
    let command
    try {
      command = JSON.parse(raw)
    } catch {
      return
    }
    if (!Array.isArray(command)) return
    const [kind, id, value] = command
    const popup = controls.popup()
    if (privatePopup(popup)) return
    if (kind === 'grid' && grid && ids.get(grid) === id && Number.isSafeInteger(value) && value > 0) {
      capacities.set(from, value)
      return fitGrid()
    }
    if (kind === 'escape') return controls.escape()
    if (kind === 'scroll') return setScroll(popup ? dialog : document.documentElement, id)
    // A delayed dialog turn must never reach the timer behind it.
    if (kind === 'turn') {
      if (
        (command[3] ?? '') === popup &&
        acceptsTurns(popup) &&
        typeof id === 'string' &&
        isQuarterTurn(id)
      )
        controls.turn(id, value === true)
      return
    }
    if (!popup) {
      if (kind === 'page' && ['Learn', 'Practice', 'Train', 'Algorithms', 'History'].includes(id))
        return controls.navigate(id)
      if (kind === 'step' && (id === 1 || id === -1)) return controls.step(id)
    }
    const el = targets.get(id)
    if (!el || !(popup ? dialog : main).contains(el) || el.matches(':disabled,[readonly],[data-owner]'))
      return
    if (
      kind === 'rotate' &&
      el.matches('.scene') &&
      Array.isArray(value) &&
      value.length === 2 &&
      value.every((v) => Number.isFinite(v) && Math.abs(v) <= 4096)
    ) {
      el.dispatchEvent(new CustomEvent('cube-rotate', { detail: value }))
      return
    }
    if (
      kind === 'preview' &&
      grid?.contains(el) &&
      el.matches('button.card') &&
      typeof value === 'boolean'
    )
      el.dispatchEvent(new PointerEvent(value ? 'pointerenter' : 'pointerleave'))
    if (
      kind === 'click' &&
      el instanceof HTMLElement &&
      el.matches('button,summary,input[type=checkbox]')
    )
      el.click()
    if (kind === 'submit' && el instanceof HTMLFormElement && !el.hasAttribute('data-owner'))
      el.requestSubmit()
    if (
      kind === 'input' &&
      (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
      el.type !== 'checkbox' &&
      typeof value === 'string'
    ) {
      el.value = value.slice(0, el.maxLength < 0 ? 128 : el.maxLength)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (popup === 'courses') el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    if (
      kind === 'select' &&
      el instanceof HTMLSelectElement &&
      Number.isInteger(value) &&
      el.options[value] &&
      !el.options[value].disabled
    ) {
      el.selectedIndex = value
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    if (kind === 'offset' && Array.isArray(value) && value.every(Number.isFinite))
      el.scrollTo(value[1], value[0])
    invalidate()
  }
  const stop = link.listen(apply)
  publish()
  const timer = setInterval(publish, 65)
  return () => {
    capacities.clear()
    fitGrid()
    clearInterval(timer)
    observer.disconnect()
    stop()
    for (const event of ['input', 'change', 'scroll', 'toggle'])
      document.removeEventListener(event, invalidate, true)
  }
}
