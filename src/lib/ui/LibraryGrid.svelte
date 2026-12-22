<script lang="ts" generics="T extends Pick<Algorithm, 'id' | 'category' | 'notation' | 'title'>">
  import { orientation } from './orientation.ts'
  const facing = orientation()
  import { Check, ChevronLeft, ChevronRight } from '@lucide/svelte'
  import type { Algorithm } from '../algorithms.ts'
  import { apply, solved, validPrefix } from '../cube.ts'
  import { viewState } from '../phase.ts'
  import { focusSet } from '../focus.ts'
  import { followMove, observeGrid } from './grid.ts'
  import { playback } from './playback.svelte.ts'
  import Cube from './Cube.svelte'

  let {
    items,
    selected,
    fits,
    completed,
    preview,
    open,
    masked
  }: {
    items: T[]
    selected: string
    fits?: Set<string>
    completed?: Set<string>
    preview: (a: T) => { setup: string[]; answer: string[]; mask: string; view?: number[] }
    open: (id: string) => void
    masked: boolean
  } = $props()

  // Anchor the page to an item so resizing keeps it in view.
  let anchor = $derived(
    Math.max(
      0,
      items.findIndex((a) => a.id === selected)
    )
  )
  let capacity = $state(1)
  let guestLimit = $state(Infinity)
  const size = $derived(Math.min(capacity, guestLimit))
  const page = $derived(Math.floor(anchor / size))
  const start = $derived(page * size)
  const end = $derived(Math.min(items.length, start + size))

  const cards = $derived(
    items.slice(start, end).map((a) => {
      const { setup, answer, mask, view } = preview(a)
      return {
        a,
        answer,
        initial: viewState(apply(validPrefix(setup)), view),
        focus: masked ? focusSet(mask) : undefined
      }
    })
  )
  let grid: HTMLDivElement
  let hovered = $state('')
  const active = $derived(cards.find((card) => card.a.id === hovered))
  const player = playback((): { moves: string[]; position: number[] } => ({
    moves: active?.answer ?? [],
    position
  }))
  const { state: controls } = player
  const position: number[] = $derived(
    active ? apply(active.answer.slice(0, controls.cursor), active.initial) : solved
  )

  $effect(() => {
    if (!active) return
    // Ignore short visits while the pointer is crossing the grid.
    const timer = setTimeout(() => {
      player.step(1)
      if (active && active.answer.length > 1) player.play()
    }, 220)
    return () => {
      clearTimeout(timer)
      player.selectPhase(null)
    }
  })
  $effect(() => {
    if (controls.cursor) followMove(grid)
  })

  function measure(grid: HTMLElement) {
    const stop = observeGrid(grid, (n) => (capacity = n))
    const limit = (event: Event) => (guestLimit = (event as CustomEvent<number>).detail)
    grid.addEventListener('gridlimit', limit)
    return {
      destroy() {
        stop()
        grid.removeEventListener('gridlimit', limit)
      }
    }
  }
</script>

<div class="pages">
  <div
    class="cards"
    bind:this={grid}
    use:measure
    role="group"
    aria-label={completed ? 'Case grid' : 'Algorithm grid'}
  >
    {#each cards as card (card.a.id)}
      {@const a = card.a}
      {@const playing = active === card && controls.cursor > 0}
      <button
        class="card"
        aria-label={completed ? facing().cue(a.title) : undefined}
        aria-pressed={selected === a.id}
        onclick={() => open(a.id)}
        onpointerenter={(event) => {
          if (event.pointerType !== 'touch') hovered = a.id
        }}
        onpointerleave={() => {
          if (hovered === a.id) hovered = ''
        }}
      >
        <small>
          <span>{facing().cue(a.category)}</span>
          {#if completed?.has(a.id)}<span class="fits" title="Practised"><Check size={14} /></span>{/if}
          {#if fits?.has(a.id)}<span class="fits"><Check size={12} />Fits</span>{/if}
        </small>
        <span class="image" aria-hidden="true">
          <Cube
            thumbnail
            state={playing ? position : card.initial}
            motion={playing ? controls.motion : null}
            focus={card.focus}
          />
        </span>
        {#if playing}
          <span class="notation playing">
            {#each card.answer as token, i}{i ? ' ' : ''}<span
                aria-current={i === controls.cursor - 1 ? 'step' : undefined}
              >
                {token}
              </span>{/each}
          </span>
        {:else}
          <span class="notation" title={a.notation}>{a.notation}</span>
        {/if}
        <b title={playing ? undefined : facing().cue(a.title)}>{facing().cue(a.title)}</b>
      </button>
    {/each}
  </div>
  <div class="pager">
    <small aria-live="polite">
      {items.length > size ? start + 1 + '–' + end + ' of ' + items.length : items.length}
      {completed ? 'case' : 'algorithm'}{items.length === 1 ? '' : 's'}
    </small>
    {#if items.length > size}
      <button aria-label="Previous page" disabled={!page} onclick={() => (anchor = start - size)}>
        <ChevronLeft size={16} />
      </button>
      <span>{page + 1} / {Math.ceil(items.length / size)}</span>
      <button aria-label="Next page" disabled={end === items.length} onclick={() => (anchor = end)}>
        <ChevronRight size={16} />
      </button>
    {/if}
  </div>
</div>

<style>
  .pages {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template: minmax(0, 1fr) 32px / minmax(0, 1fr);
    gap: 8px;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(158px, 45%), 1fr));
    grid-template-rows: repeat(auto-fill, minmax(min(148px, 100%), 1fr));
    grid-auto-rows: 0;
    gap: 10px;
    min-height: 0;
  }
  .card {
    display: grid;
    grid-template: 16px minmax(0, 1fr) 18px 32px / minmax(0, 1fr);
    gap: 3px;
    min-height: 0;
    min-width: 0;
    padding: 8px 9px 5px;
    background: #101722;
    border: 1px solid var(--line);
    border-radius: 14px;
  }
  .card:hover,
  .card[aria-pressed='true'] {
    background: #172832;
    border-color: var(--mint);
  }
  .image {
    height: 100%;
    max-height: 104px;
    min-height: 0;
  }
  b {
    font: 600 14px/16px var(--display);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  small,
  .pager {
    color: var(--muted);
    font-size: 12px;
  }
  .card small,
  .fits,
  .pager {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .card small {
    color: var(--mint);
    font-weight: 600;
    justify-content: center;
  }
  .fits {
    gap: 2px;
  }
  .card small span,
  .notation {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .notation {
    font: 500 14px/18px var(--display);
    word-spacing: 2px;
    color: #c7d1e0;
  }
  .playing {
    position: relative;
    text-overflow: clip;
    margin-inline: -6px;
    padding-inline: 6px;
    mask-image: linear-gradient(90deg, transparent, black 7px, black calc(100% - 7px), transparent);
  }
  .playing [aria-current='step'] {
    font-weight: 700;
    color: var(--mint);
  }
  @media (prefers-reduced-motion: no-preference) {
    .playing {
      scroll-behavior: smooth;
    }
  }
  .pager small {
    margin-right: auto;
    font: inherit;
  }
  .pager button {
    background: #202b3d;
    padding: 8px;
    color: var(--text);
  }
  .pager button:hover {
    color: var(--mint);
  }
  @media (max-width: 500px) {
    .cards {
      gap: 8px;
    }
    .card {
      padding-inline: 6px;
    }
    .notation {
      font-size: 13px;
    }
    .pager {
      font-size: 11px;
    }
  }
</style>
