import { mount, unmount } from 'svelte'
import { followMove, observeGrid } from '../ui/grid.ts'
import Cube from '../ui/Cube.svelte'
import {
  fraction,
  makeElement,
  permitted,
  setScroll,
  type Attrs,
  type Children,
  type Frame,
  type Link
} from './workspace.ts'

// Patch elements in place so text selection, touch gestures and focus survive
// updates from the other player. Cubes are drawn by the local renderer.
export function mirror(
  link: Link,
  main: HTMLElement,
  modal: HTMLDialogElement,
  status: (page: string, popup: string) => void
) {
  const nodes = new Map<number, Element>()
  const ids = new WeakMap<Element, number>()
  const cubes = new Map<number, ReturnType<typeof draw>>()
  // An older echo must not replace a later keystroke still in flight.
  const typing = new WeakMap<HTMLInputElement | HTMLTextAreaElement, { value: string; at: number }>()
  const offsets = new WeakMap<Element, string>()
  let last: Frame = {}
  let drawing = false
  function draw(el: Element) {
    let motion = ''
    const props = $state({
      state: [] as number[],
      palette: undefined as number[] | undefined,
      thumbnail: false,
      yaw: 45,
      pitch: 30,
      focus: undefined as Set<number> | undefined,
      motion: null as { from: number[]; token: string } | null
    })
    const component = mount(Cube, { target: el, props })
    return {
      destroy: () => void unmount(component),
      update(a: Attrs) {
        if (!/^[0-5]{54}$/.test(a.state)) throw Error('Invalid cube')
        props.state = Array.from(a.state, Number)
        props.palette = /^[0-5]{6}$/.test(a.palette) ? Array.from(a.palette, Number) : undefined
        if (motion !== a.motion) {
          motion = a.motion ?? ''
          props.motion = /^[0-5]{54}[URFDLB][2']?$/.test(motion)
            ? { from: Array.from(motion.slice(0, 54), Number), token: motion.slice(54) }
            : null
        }
        props.thumbnail = a.thumbnail === '1'
        props.yaw = Number(a.yaw)
        props.pitch = Number(a.pitch)
        props.focus = a.focus === undefined ? undefined : new Set(a.focus.split(',').map(Number))
      }
    }
  }

  let grid: Element | null = null
  let stopGrid = () => {}
  function render(frame: Frame) {
    const seen = new Set<number>()
    function fill(parent: Element, children: Children, depth = 0) {
      if (depth > 48 || !Array.isArray(children)) throw Error('Invalid screen')
      let next = parent.firstChild
      for (const item of children) {
        if (typeof item === 'string') {
          if (next?.nodeType === Node.TEXT_NODE) {
            if (next.nodeValue !== item) next.nodeValue = item
            next = next.nextSibling
          } else parent.insertBefore(document.createTextNode(item), next)
          continue
        }
        if (!Number.isSafeInteger(item) || seen.has(item)) throw Error('Invalid node')
        seen.add(item)
        const key = 'n' + item
        const [tag, a, parts]: [string, Attrs, Children] = JSON.parse(frame[key])
        let el = nodes.get(item)
        if (!el) {
          el = makeElement(tag === 'cube' ? 'div' : tag)
          nodes.set(item, el)
          ids.set(el, item)
          if (tag === 'cube') {
            el.setAttribute('style', 'display:contents')
            cubes.set(item, draw(el))
          }
        }
        if (el !== next) parent.insertBefore(el, next)
        next = el.nextSibling
        if (tag === 'cube') {
          if (last[key] !== frame[key]) cubes.get(item)!.update(a)
          continue
        }
        if (last[key] !== frame[key]) {
          for (const attr of Array.from(el.attributes))
            if (!(attr.name in a)) el.removeAttribute(attr.name)
          for (const [name, value] of Object.entries(a)) {
            if (typeof value === 'string' && permitted(name, value) && el.getAttribute(name) !== value)
              el.setAttribute(name, value)
          }
          if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
            const editing = typing.get(el)
            if (
              !editing ||
              editing.value === a.value ||
              performance.now() - editing.at > 1000 ||
              document.activeElement !== el
            ) {
              typing.delete(el)
              if (el.value !== a.value) el.value = a.value
            }
            if (el instanceof HTMLInputElement) el.checked = 'checked' in a
          }
        }
        fill(el, parts, depth + 1)
        if (el instanceof HTMLSelectElement && el.selectedIndex !== +a.choice)
          el.selectedIndex = +a.choice
        if (a.offset || offsets.has(el)) {
          const [top, left] = (a.offset ?? '0,0').split(',').map(Number)
          offsets.set(el, top + ',' + left)
          if (el.scrollTop !== top || el.scrollLeft !== left) el.scrollTo(left, top)
        }
      }
      while (next) {
        const stale = next
        next = next.nextSibling
        stale.remove()
      }
    }
    drawing = true
    try {
      fill(main, JSON.parse(frame.main ?? '[]'))
      fill(modal, JSON.parse(frame.dialog ?? '[]'))
      modal.classList.toggle('library', frame.popup === 'methods' || frame.popup === 'courses')
      if (frame.dialog && !modal.open) modal.showModal()
      if (!frame.dialog && modal.open) modal.close()
      const cards = modal.querySelector('.algorithms .cards')
      if (cards !== grid) {
        stopGrid()
        grid = cards
        if (cards) stopGrid = observeGrid(cards, (n) => link.send(['grid', ids.get(cards), n]))
      }
      if (grid) followMove(grid)
      for (const id of nodes.keys())
        if (!seen.has(id)) {
          cubes.get(id)?.destroy()
          cubes.delete(id)
          nodes.delete(id)
        }
      status(frame.page, frame.popup)
      if (frame.scroll !== last.scroll) scroll(document.documentElement, +frame.scroll)
      if (frame.top !== last.top && frame.dialog) scroll(modal, +frame.top)
      last = frame
    } catch {
      status('', 'unavailable')
    } finally {
      drawing = false
    }
  }
  const desired = new WeakMap<Element, number>()
  function scroll(el: Element, value: number) {
    setScroll(el, value)
    desired.set(el, el.scrollTop)
  }
  let drag: { x: number; y: number } | null = null
  let sceneId: number | undefined
  let dx = 0,
    dy = 0
  function flush() {
    if (dx || dy) link.send(['rotate', sceneId, [dx, dy]])
    dx = dy = 0
  }
  const timer = setInterval(flush, 45)
  const abort = new AbortController()
  const opts = { signal: abort.signal }
  for (const root of [main, modal]) {
    root.addEventListener(
      'click',
      (e) => {
        const el = (e.target as Element).closest('button,summary,input[type=checkbox]')
        if (!el || !ids.has(el)) return
        e.preventDefault()
        link.send(['click', ids.get(el)])
      },
      opts
    )
    root.addEventListener(
      'submit',
      (e) => {
        e.preventDefault()
        link.send(['submit', ids.get(e.target as Element)])
      },
      opts
    )
    root.addEventListener(
      'input',
      (e) => {
        const el = e.target
        if (
          (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) &&
          el.type !== 'checkbox'
        ) {
          typing.set(el, { value: el.value, at: performance.now() })
          link.send(['input', ids.get(el), el.value])
        }
      },
      opts
    )
    root.addEventListener(
      'change',
      (e) => {
        const el = e.target
        if (el instanceof HTMLSelectElement) link.send(['select', ids.get(el), el.selectedIndex])
      },
      opts
    )
    root.addEventListener(
      'pointerdown',
      (e) => {
        const scene = (e.target as Element).closest('.scene')
        if (scene) {
          flush()
          sceneId = ids.get(scene)
          drag = { x: e.clientX, y: e.clientY }
          root.setPointerCapture(e.pointerId)
        }
      },
      opts
    )
    root.addEventListener(
      'pointermove',
      (e) => {
        if (!drag) return
        dx += e.clientX - drag.x
        dy += e.clientY - drag.y
        drag = { x: e.clientX, y: e.clientY }
      },
      opts
    )
    root.addEventListener(
      'lostpointercapture',
      () => {
        drag = null
        flush()
      },
      opts
    )
  }
  for (const type of ['pointerenter', 'pointerleave'] as const)
    modal.addEventListener(
      type,
      (e) => {
        const card = e.target
        if (e.pointerType !== 'touch' && card instanceof HTMLButtonElement && grid?.contains(card))
          link.send(['preview', ids.get(card), type === 'pointerenter'])
      },
      { ...opts, capture: true }
    )
  modal.addEventListener(
    'cancel',
    (e) => {
      e.preventDefault()
      link.send(['escape'])
    },
    opts
  )
  document.addEventListener(
    'scroll',
    (e) => {
      if (drawing) return
      const el = e.target === document ? document.documentElement : e.target
      if (!(el instanceof Element) || el.matches('.notation')) return
      if (el === document.documentElement || el === modal) {
        if (desired.get(el) !== el.scrollTop && modal.open === (el === modal)) {
          desired.set(el, el.scrollTop)
          link.send(['scroll', fraction(el)])
        }
      } else if (ids.has(el) && offsets.get(el) !== el.scrollTop + ',' + el.scrollLeft) {
        link.send(['offset', ids.get(el), [el.scrollTop, el.scrollLeft]])
      }
    },
    { ...opts, capture: true }
  )
  const stop = link.follow(render)
  return () => {
    stop()
    stopGrid()
    abort.abort()
    clearInterval(timer)
    for (const cube of cubes.values()) cube.destroy()
    modal.close()
    modal.replaceChildren()
    main.replaceChildren()
  }
}
