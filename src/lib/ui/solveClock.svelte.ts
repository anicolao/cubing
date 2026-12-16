import { onMount } from 'svelte'

export function solveClock() {
  let start: number | null = null
  let seconds = $state(0)
  onMount(() => {
    const tick = setInterval(() => {
      if (start !== null) seconds = (performance.now() - start) / 1000
    }, 40)
    return () => clearInterval(tick)
  })
  return {
    get text() {
      return seconds.toFixed(2)
    },
    start() {
      start = performance.now()
    },
    reset() {
      start = null
      seconds = 0
    }
  }
}
