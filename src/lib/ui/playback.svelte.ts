import { onDestroy } from 'svelte'
import type { Phase } from '../phase.ts'

// One playback cursor drives full replays, single phases and lesson clips.
export function playback(read: () => { moves: string[]; position: number[] }) {
  const state = $state({
    cursor: 0,
    running: false,
    showAll: false,
    expanded: false,
    yaw: 45,
    pitch: 30,
    visual: undefined as HTMLDivElement | undefined,
    motion: null as { from: number[]; token: string } | null
  })
  let phase = $state.raw<Phase | null>(null)
  let timer: ReturnType<typeof setInterval>
  function home() {
    state.yaw = 45
    state.pitch = 30
  }
  function stop() {
    clearInterval(timer)
    state.running = false
  }
  function selectPhase(next: Phase | null, at = 0, autoplay = false) {
    stop()
    state.motion = null
    phase = next
    state.cursor = at
    if (!next) state.showAll = false
    if (autoplay) play()
  }
  function step(n: number, auto = false) {
    if (!auto) stop()
    const { moves, position } = read()
    const target = Math.max(0, Math.min(moves.length, n))
    state.motion = target === state.cursor + 1 ? { from: position, token: moves[state.cursor] } : null
    state.cursor = target
    if (target === moves.length) stop()
  }
  function play() {
    if (state.running) return stop()
    const end = read().moves.length
    if (state.cursor === end) step(0)
    start(end)
  }
  function clip(at: number, length: number) {
    selectPhase(null, at)
    state.visual?.scrollIntoView({ block: 'nearest' })
    start(at + length)
  }
  function start(end: number) {
    state.running = true
    timer = setInterval(() => {
      step(state.cursor + 1, true)
      if (state.cursor >= end) stop()
    }, 700)
  }
  onDestroy(stop)
  return {
    state,
    get phase() {
      return phase
    },
    home,
    stop,
    selectPhase,
    step,
    play,
    clip
  }
}
export type Playback = ReturnType<typeof playback>
