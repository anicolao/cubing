// Count the tracks CSS can fit. Extra rows left during resizing have zero height.
const count = (tracks: string) => tracks.split(' ').filter((t) => parseFloat(t) > 0).length

export function observeGrid(grid: Element, resize: (capacity: number) => void) {
  let previous = 0
  function update() {
    followMove(grid)
    const style = getComputedStyle(grid)
    const capacity = count(style.gridTemplateColumns) * count(style.gridTemplateRows)
    if (capacity && capacity !== previous) {
      previous = capacity
      resize(capacity)
    }
  }
  const observer = new ResizeObserver(update)
  observer.observe(grid)
  update()
  return () => observer.disconnect()
}

// Scroll just the notation, never the dialog. Room participants can have different card widths.
export function followMove(grid: Element) {
  const word = grid.querySelector<HTMLElement>('.notation [aria-current="step"]')
  const line = word?.parentElement
  if (word && line && line.scrollWidth > line.clientWidth)
    line.scrollLeft = word.offsetLeft - (line.clientWidth - word.offsetWidth) / 2
}
