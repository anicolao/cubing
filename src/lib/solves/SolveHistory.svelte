<script lang="ts">
  import { ChevronRight, ArrowRight, History } from '@lucide/svelte'
  import { parseId } from '../sequence.ts'
  import { duration, type Attempt } from '../session.ts'
  import Badge from '../ui/Badge.svelte'
  interface Props {
    solves: Attempt[]
    showReplay: (a: Attempt) => void
    start: () => void
    robotOpen: boolean
  }
  let { solves, showReplay, start, robotOpen }: Props = $props()
</script>

<section class="records">
  {#each solves as a}
    {@const seq = a.sequence && parseId(a.sequence)}
    <button class="record" onclick={() => showReplay(a)}>
      <Badge stage={a.stage} /><span>
        <b>{a.title}</b><small>
          {seq
            ? seq.seed + ' · #' + seq.number
            : a.physical
              ? 'Physical solve'
              : (a.learning?.chapter ?? 'Practice') + ' · Virtual'}{a.method
            ? ' · ' + a.method.name
            : ''}
        </small>
      </span><span>{a.turns.length} turns</span><strong>{duration(a)} s</strong><ChevronRight />
    </button>
  {:else}<div class="empty">
      <History size={40} />
      <h2>No solves yet</h2>
      <p>Finish a drill or a physical solve to replay it here.</p>
      <button class="primary" onclick={start}>
        {robotOpen ? 'Return to robot' : 'Start practice'}
        <ArrowRight size={18} />
      </button>
    </div>{/each}
</section>
