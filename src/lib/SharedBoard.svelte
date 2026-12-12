<script lang="ts">
  import { courses, stages } from './lessons.ts'
  import { faces, solved } from './cube.ts'
  import Cube from './Cube.svelte'
  import { project, tokenOf } from './room.ts'
  import type { Cloud } from './cloud.svelte.ts'
  let { cloud, paired }: { cloud: Cloud; paired: boolean } = $props()
  const board = $derived(cloud.room?.board)
  const progress = $derived(board ? project(board) : null)
  const screen = $derived(cloud.room?.screen)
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
        state={progress?.state ?? (screen ? Array.from(screen.stickers, Number) : solved)}
        {yaw}
        {pitch}
        motion={null}
      />
    </div>
    {#if board && !paired}
      <div class="entry">
        {#each [...faces] as f}<div>
            {#each [f, f + "'"] as turn}
              <button onclick={() => cloud.act({ turn })}>{turn}</button>{/each}
          </div>{/each}
      </div>
    {:else}<div class="under">
        {board ? 'Yellow up · Green front' : 'Watching the host · Read only'}
      </div>{/if}
  </div>
  <article>
    {#if board && progress}
      <div class="eyebrow">Shared practice · Untimed</div>
      <h2>{progress.lesson.title}</h2>
      <select
        aria-label="Shared lesson"
        value={board.stage + '-' + board.index}
        onchange={(e) => {
          const [stage, index] = e.currentTarget.value.split('-').map(Number)
          cloud.act({ stage, index })
        }}
      >
        {#each stages as stage, s}<optgroup label={stage.title}>
            {#each courses[s] as lesson, i}<option value={s + '-' + i}>{lesson.title}</option>{/each}
          </optgroup>{/each}
      </select>
      <div class="toggle">
        <button class:active={board.mode === 'follow'} onclick={() => cloud.act({ mode: 'follow' })}>
          Follow along
        </button>
        <button class:active={board.mode === 'free'} onclick={() => cloud.act({ mode: 'free' })}>
          Free practice
        </button>
      </div>
      <p>{progress.lesson.tip}</p>
      {#if board.mode === 'follow'}<div class="tokens">
          {#each progress.lesson.moves as m, i}<span class:current={i === progress.cursor}>
              {m}
            </span>{/each}
        </div>{/if}
      <h3 role="status">{progress.status}</h3>
      <p>Recent turns · {[...board.trail.slice(1).slice(-10)].map(tokenOf).join(' ') || '—'}</p>
      <button class="primary" onclick={() => cloud.act('reset')}>Reset for everyone</button>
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
    color: var(--text);
    border: 1px solid var(--line);
    padding: 10px;
    border-radius: 8px;
    width: 100%;
    font: inherit;
  }
  .toggle,
  h3,
  .tokens {
    margin: 14px 0;
  }
  h3 {
    color: var(--mint);
  }
  article {
    gap: 8px;
  }
</style>
