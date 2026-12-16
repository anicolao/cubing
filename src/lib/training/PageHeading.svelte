<script lang="ts">
  import { Layers, Zap, Repeat2, ArrowLeft, Workflow } from '@lucide/svelte'
  import { type Course, type View, type Navigate } from './course.svelte.ts'
  interface Props {
    course: Course
    view: View
    physical: boolean
    method: string
    done: boolean
    running: boolean
    complete: boolean
    completed: number
    go: Navigate
    spaced: () => void
    books: () => void
    methods: () => void
  }
  let {
    course,
    view,
    physical,
    method,
    done,
    running,
    complete,
    completed,
    go,
    spaced,
    books,
    methods
  }: Props = $props()
  const total = $derived(course.content.courses.flat().length)
  const triggerTotal = $derived(course.content.triggers.flatMap((t) => t.steps).length)
  const training = $derived(view === 'Train')
  const trigger = $derived(course.trigger)
  const titles = $derived({
    Learn: course.content.book.title,
    Practice: 'Guided practice',
    Train: physical ? 'Physical solve' : 'Timed drill',
    Replay: 'Solve replay',
    History: 'Solve history',
    Spaced: 'Spaced repetition',
    Robot: 'Robot session'
  })
  const modes = [
    { title: 'Cases', icon: Layers },
    { title: 'Triggers', icon: Zap },
    { title: 'Spaced', icon: Repeat2, label: 'Spaced repetition' }
  ]
  const selected = $derived(view === 'Spaced' ? 2 : trigger ? 1 : 0)
  function select(i: number) {
    if (i === 2) {
      if (view !== 'Spaced') spaced()
      return
    }
    if (view === 'Spaced') go('Learn')
    else if (!i) course.choose(course.stage, course.index)
    if (i === 1 && !trigger) course.selectTrigger(0)
  }
</script>

<div class="headline" class:with-method={training || view === 'Replay'}>
  <div>
    <div class="eyebrow">
      3×3×3 <span>/</span>
      {training || view === 'Replay'
        ? 'SOLVE ANALYSIS'
        : view === 'History'
          ? 'PERSONAL RECORDS'
          : course.content.book.method.name + ' METHOD'}
    </div>
    <h1>{trigger ? course.content.book.method.name + ' triggers' : titles[view]}</h1>
  </div>
  {#if view === 'Learn' || view === 'Spaced' || trigger}
    <div class="toggle learn-mode" role="group" aria-label="Training section">
      <button onclick={books} aria-label="Courses"><Workflow size={16} />Courses</button>
      {#each modes as mode, i}
        {#if i === 0 || (i === 1 ? course.content.triggers.length : course.content.sets.length)}
          <button
            class:active={selected === i}
            aria-pressed={selected === i}
            aria-label={mode.label}
            onclick={() => select(i)}
          >
            <mode.icon size={16} />{mode.title}
          </button>
        {/if}
      {/each}
    </div>
  {/if}
  {#if trigger || view === 'Learn'}
    {@const value = trigger ? course.rehearsed.length : completed}
    {@const max = trigger ? triggerTotal : total}
    <div class="progress">
      <div>
        <strong>{value} / {max}</strong>
        {trigger ? 'this session' : complete ? 'Course complete' : 'cases practised'}
      </div>
      <progress aria-label={trigger ? 'Sequences completed this session' : undefined} {max} {value}
      ></progress>
    </div>
  {:else if training || view === 'Replay'}
    <div class="method-tools">
      <button
        class="outline pick"
        disabled={training && running}
        onclick={methods}
        title="Choose or edit a method"
      >
        <Workflow size={16} /><span>
          {view === 'Replay' ? 'Analyse as' : done ? 'Next method' : 'Method'} · {method}
        </span>
      </button>
      {#if training}
        <div class="toggle">
          {#if course.content.sets.length}<button aria-label="Spaced repetition" onclick={spaced}>
              <Repeat2 size={15} />Spaced
            </button>{/if}
          <button class:active={!physical} onclick={() => go('Train')}>Virtual</button><button
            class:active={physical}
            onclick={() => go('Train', true)}
          >
            Physical
          </button>
        </div>
      {:else}<button class="outline" onclick={() => go('History')}>
          <ArrowLeft size={16} /> Back to history
        </button>{/if}
    </div>{/if}
</div>
