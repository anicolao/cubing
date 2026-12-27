<script lang="ts">
  import { Check, Pause, Play } from '@lucide/svelte'
  import { countedMoves, freeOpening, withinSpacedLimit } from '../book.ts'
  import { orientation } from '../ui/orientation.ts'
  import { moveGroups } from './moveGroups.ts'
  import type { Playback } from '../ui/playback.svelte.ts'
  import type { Course } from './course.svelte.ts'
  import MoveSequence from './MoveSequence.svelte'
  import { routePicks } from './routePicks.ts'

  let {
    course,
    player,
    prefer
  }: {
    course: Course
    player: Playback
    prefer: (index: number) => void
  } = $props()
  const facing = orientation()
  // Use the authored order even while the learner switches demonstrations.
  const picks = $derived(routePicks(course.content.stages[course.stage].steps[course.index]))

  const options = $derived(
    course.routes.map(({ moves, rotated }, choice) => {
      const free = freeOpening({ ...course.lesson, moves })
      const body = moves.slice(free)
      const sides = [...new Set(body.map((move) => move[0]).filter((face) => face !== 'U'))]
      const mixed = sides.length > 1
      const category = rotated ? 'y′' : mixed ? 'Mixed' : sides[0] + '/U'
      const grip = rotated
        ? 'y′ then R/U'
        : mixed
          ? 'Mixed · ' + sides.join(' → ')
          : sides[0] + '/U only'
      const groups = moveGroups(course.source, course.lesson, body)
      const joinSetup =
        !mixed &&
        groups.length === 3 &&
        groups[0].name?.endsWith(' Join') &&
        groups[1].moves.length === 1 &&
        groups[1].moves[0][0] === 'U'
      const joinFirst = joinSetup && groups[2].name?.endsWith(' Insert')
      const repeatJoin = joinSetup && groups[2].name === groups[0].name
      const halfTurns =
        !mixed &&
        body.length === 7 &&
        body[1] === 'U2' &&
        body[3] === 'U2' &&
        groups.at(-1)?.name?.endsWith(' Join')
      const triple =
        !mixed &&
        body.length === 11 &&
        groups.length === 5 &&
        groups[0].name &&
        groups[0].name === groups[2].name &&
        groups[0].name === groups[4].name
      const halfFinish =
        body.at(-2) === 'U2' &&
        (body.slice(-3).join(' ') === "R U2 R'" || body.slice(-3).join(' ') === "F' U2 F")
      const double = halfFinish && mixed && body.length === 6 && body[1] === 'U2'
      const label = double
        ? 'Two U2 triggers'
        : triple
          ? groups[0].name?.endsWith(' Join')
            ? 'Three Joins'
            : 'Three Inserts'
          : halfFinish
            ? 'U2 finish'
            : repeatJoin
              ? 'Two Joins'
              : halfTurns
                ? 'Two U2s'
                : joinFirst
                  ? 'Join first'
                  : ''
      const title = label ? category + ' · ' + label : grip
      const pick = rotated && picks.has(moves) ? 'Try after y′' : picks.get(moves)
      const opening = free
        ? 'Align with ' + moves.slice(0, free).join(' ').replaceAll("'", '′') + ' for free. '
        : ''
      let tip: string
      if (pick === 'Try for speed') {
        tip =
          opening + 'This takes more moves but uses fewer half turns. Compare it at your normal pace.'
      } else if (triple) {
        tip =
          opening +
          'Repeat the same trigger three times with ' +
          body[3].replace("'", '′') +
          ' between repetitions.'
      } else if (double) {
        tip =
          opening +
          (sides[0] === 'R' ? 'Right U2 then Front U2.' : 'Front U2 then Right U2.') +
          ' Go straight from one trigger to the next.'
      } else if (halfFinish) {
        tip = opening + 'Turn U halfway with the slot open, then close it.'
      } else if (repeatJoin) {
        tip =
          opening +
          'Do the same Join twice, with ' +
          groups[1].moves[0].replace("'", '′') +
          ' in between.'
      } else if (halfTurns) {
        tip = opening + 'Turn the top halfway with the slot open, then halfway again after closing it.'
      } else if (
        !mixed &&
        body.filter((m) => m !== 'U2' && m.endsWith('2')).length === 4 &&
        body.length === 7
      ) {
        tip =
          opening +
          'Alternate four side half turns with ' +
          [body[1], body[3], body[5]].join(', ').replaceAll("'", '′') +
          '.'
      } else if (rotated) {
        tip = joinFirst
          ? opening + 'Join and insert at the back right.'
          : opening + 'Try the same F/U turns with your right hand.'
      } else if (mixed) {
        const change = body.findIndex((move) => move[0] === sides[1])
        const from = sides[0] === 'R' ? 'right' : 'front'
        const to = sides[1] === 'R' ? 'right' : 'front'
        tip =
          opening +
          (change === 3 && body.length === 6
            ? 'Go straight from the ' + from + ' trigger into the ' + to + ' trigger.'
            : 'Switch from ' + from + ' to ' + to + ' after move ' + change + '.')
      } else if (joinFirst) {
        tip =
          opening +
          'Join the pair, then use ' +
          groups[1].moves[0].replace("'", '′') +
          ' to line it up for insertion.'
      } else {
        const face = sides[0] === 'F' ? 'front' : 'right'
        tip =
          opening +
          (body.length === 7 &&
          groups.length === 3 &&
          groups[0].name &&
          groups[2].name &&
          body[3][0] === 'U'
            ? 'Keep your grip. Use ' +
              body[3].replace("'", '′') +
              ' between the two ' +
              face +
              ' triggers.'
            : 'Keep your grip and use only the ' + face + ' and top layers.')
      }
      if (rotated) {
        tip =
          'Rotate ' +
          facing().name(2).toLowerCase() +
          ' to the right and ' +
          facing().name(4).toLowerCase() +
          ' to the front. ' +
          tip
      }
      return { choice, category, moves, rotated, title, tip, pick, count: countedMoves(body) }
    })
  )
  const routes = $derived(
    options.map((route, i) =>
      options.some((other) => other !== route && other.title === route.title)
        ? { ...route, title: i + 1 + ' · ' + route.title }
        : route
    )
  )
  let filter = $state('Picks')
  let list: HTMLDivElement
  const categories = $derived(['Picks', 'All', ...new Set(routes.map((r) => r.category))])
  const visible = $derived(
    course.compareRoutes
      ? routes
      : routes
          .filter((r) =>
            filter === 'Picks'
              ? r.pick || (r.moves === course.lesson.moves && r.rotated === !!course.lesson.rotated)
              : filter === 'All' || r.category === filter
          )
          .sort((a, b) => a.count - b.count)
  )
</script>

<div
  class="routes"
  class:long={!course.compareRoutes}
  class:picks={filter === 'Picks'}
  bind:this={list}
  role="group"
  aria-label="Preferred algorithm"
>
  {#if !course.compareRoutes}
    <div class="filters" role="group" aria-label="Filter routes by grip">
      {#each categories as name}
        <button
          aria-pressed={filter === name}
          onclick={() => {
            filter = name
            list.scrollTop = 0
          }}
        >
          {name}
        </button>
      {/each}
    </div>
  {/if}
  {#each visible as route (route.choice)}
    {@const selected = course.lesson.moves === route.moves && !!course.lesson.rotated === route.rotated}
    {@const playing = selected && player.state.running}
    {@const select = () => {
      if (!selected) prefer(route.choice)
    }}
    <section class:selected aria-label={route.title}>
      <div class="head">
        <button class="choose" aria-pressed={selected} onclick={select}>
          <span class="mark">
            {#if selected}<Check size={13} strokeWidth={3} />{/if}
          </span>
          {route.title}
        </button>
        <small>{route.count} moves</small>
        <button
          class="preview"
          aria-label={(playing ? 'Pause ' : 'Play ') + route.title}
          onclick={() => {
            select()
            if (!playing) player.state.visual?.scrollIntoView({ block: 'nearest' })
            player.play()
          }}
        >
          {#if playing}<Pause size={13} fill="currentColor" />Pause
          {:else}<Play size={13} fill="currentColor" />Play{/if}
        </button>
      </div>
      <p>
        {#if route.pick && !course.compareRoutes}<b class="pick">{route.pick} · </b>{/if}
        {#if !withinSpacedLimit(course.lesson, route.moves)}<b>Too long for Spaced.</b>{/if}
        {route.tip}
      </p>
      <MoveSequence
        {course}
        {player}
        moves={route.moves}
        rotated={route.rotated}
        activate={selected ? undefined : select}
      />
    </section>
  {/each}
</div>

<style>
  .routes {
    display: grid;
    gap: 9px;
    margin: 10px 0 12px;
  }
  .long {
    max-height: clamp(355px, 50dvh, 560px);
    overflow-y: auto;
    scroll-padding-top: 80px;
    padding-right: 4px;
  }
  .long.picks {
    max-height: none;
  }
  .filters {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--panel);
    padding-bottom: 5px;
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
  }
  .filters button {
    padding: 7px 12px;
    background: #192334;
    border-radius: 8px;
    color: #c5cede;
  }
  .filters button[aria-pressed='true'] {
    background: var(--mint);
    color: #102233;
  }
  section {
    padding: 9px 13px 12px;
    border-radius: 14px;
    background: #111926;
    border: 1px solid #324055;
    min-width: 0;
  }
  section.selected {
    border-color: var(--mint);
    background: #14282d;
  }
  .head,
  .choose,
  .preview,
  .mark {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .choose {
    flex: 1;
    justify-content: flex-start;
    font-weight: 700;
    min-height: 32px;
  }
  .mark {
    width: 16px;
    height: 16px;
    border: 1px solid #7286a3;
    border-radius: 50%;
    justify-content: center;
    flex: none;
  }
  .selected .mark {
    background: var(--mint);
    color: #09271f;
    border-color: var(--mint);
  }
  .pick,
  .selected .choose,
  .preview {
    color: var(--mint);
  }
  small {
    color: #b5c3d9;
    font-variant-numeric: tabular-nums;
  }
  .preview {
    min-width: 68px;
    height: 30px;
    border-radius: 8px;
    font-size: 13px;
    background: #60ebc411;
  }
  .preview:hover {
    background: #60ebc428;
  }
  p {
    font-size: 13px;
    line-height: 1.45;
  }
  section :global(.sequence) {
    margin-top: 7px;
    gap: 6px 4px;
  }
  @media (max-width: 430px) {
    section {
      padding: 7px 9px 10px;
    }
    .head {
      gap: 5px;
      flex-wrap: wrap;
    }
  }
</style>
