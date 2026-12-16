<script lang="ts">
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import MoveTokens from '../ui/MoveTokens.svelte'
  import TurnPad from '../ui/TurnPad.svelte'

  import { solved } from '../cube.ts'
  import Cube from '../ui/Cube.svelte'
  import { project, tokenOf } from '../room.ts'
  import type { LiveRooms } from '../account/liveRooms.svelte.ts'
  let { rooms, paired }: { rooms: LiveRooms; paired: boolean } = $props()
  const { courses, stages } = $derived(rooms.content)
  const board = $derived(rooms.room?.board)
  const progress = $derived(board ? project(board, courses) : null)
  const screen = $derived(rooms.room?.screen)
  let yaw = $state(45),
    pitch = $state(30)
</script>

<section class="workspace">
  <div class="visual">
    <div
      class="scene"
      role="application"
      aria-label="Drag to rotate the shared cube"
      onpointerdown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onpointermove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          yaw += e.movementX / 2
          pitch = Math.max(-89, Math.min(89, pitch + e.movementY / 2))
        }
      }}
    >
      <Cube
        palette={board ? undefined : [0, 1, 2, 3, 4, 5]}
        state={progress?.state ?? (screen ? Array.from(screen.stickers, Number) : solved)}
        {yaw}
        {pitch}
        motion={null}
      />
    </div>
    {#if board && !paired}
      <TurnPad turn={(turn) => rooms.act({ turn })} />
    {:else}<div class="under">
        {board ? facing().label : 'Watching the host · Read only'}
      </div>{/if}
  </div>
  <article>
    {#if board && progress}
      <div class="eyebrow">Shared practice · Untimed</div>
      <h2>{facing().cue(progress.lesson.title)}</h2>
      <select
        class="full-select"
        aria-label="Shared lesson"
        value={board.stage + '-' + board.index}
        onchange={(e) => {
          const [stage, index] = e.currentTarget.value.split('-').map(Number)
          rooms.act({ stage, index })
        }}
      >
        {#each stages as stage, s}<optgroup label={stage.title}>
            {#each courses[s] as lesson, i}<option value={s + '-' + i}>
                {facing().cue(lesson.title)}
              </option>{/each}
          </optgroup>{/each}
      </select>
      <div class="toggle">
        <button class:active={board.mode === 'follow'} onclick={() => rooms.act({ mode: 'follow' })}>
          Guided practice
        </button>
        <button class:active={board.mode === 'free'} onclick={() => rooms.act({ mode: 'free' })}>
          Free practice
        </button>
      </div>
      <p>{facing().cue(progress.lesson.tip)}</p>
      {#if board.mode === 'follow'}<MoveTokens
          moves={progress.lesson.moves}
          current={progress.cursor}
        />{/if}
      <h3 role="status">{progress.status}</h3>
      <p>Recent turns · {[...board.trail.slice(1).slice(-10)].map(tokenOf).join(' ') || '—'}</p>
      <button class="primary" onclick={() => rooms.act('reset')}>Reset for everyone</button>
    {:else}
      <div class="eyebrow">Watch only</div>
      <h2>{screen?.title ?? 'Waiting for the host'}</h2>
      <p>{screen?.status ?? 'The host’s cube will appear here.'}</p>
      {#if screen}<h3>{screen.count} {screen.count === 1 ? 'turn' : 'turns'}</h3>{/if}
    {/if}
  </article>
</section>

<style>
  select {
    background: var(--panel);
  }
  .toggle,
  h3,
  article :global(.tokens) {
    margin: 14px 0;
  }
  h3 {
    color: var(--mint);
  }
  article {
    gap: 8px;
  }
</style>
