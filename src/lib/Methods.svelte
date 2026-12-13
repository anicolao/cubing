<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import {
    ArrowDown,
    ArrowUp,
    Check,
    ChevronLeft,
    Copy,
    Globe,
    Pencil,
    Plus,
    Trash2
  } from '@lucide/svelte'
  import { faces, colors, faceNames } from './cube.ts'
  import MoveSet from './MoveSet.svelte'
  import { uid } from './native.ts'
  import { blank, full, maxStages, methodError, presets, readMethod, type Method } from './method.ts'
  import type { Library } from './library.svelte.ts'

  let {
    library,
    current,
    use,
    replay
  }: {
    library: Library
    current: Method
    use: (m: Method) => void
    replay: boolean
  } = $props()
  let m = $state(untrack(() => readMethod(current)))
  let beforeEdit = $state.raw<Method>(untrack(() => readMethod(current)))
  let editing = $state(false),
    index = $state(0),
    query = $state(''),
    busy = $state(''),
    error = $state('')
  let confirm = $state<'publish' | 'delete' | ''>('')
  let copied = $state(false)
  let active = $derived(m.stages[index])
  let last = $derived(index === m.stages.length - 1)
  let draft = $derived(
    library.drafts.some((d) => d.id === m.id && JSON.stringify(d) === JSON.stringify(m))
  )
  let published = $derived(!editing && /^[0-9a-f]{32}$/.test(m.id))
  let invalid = $derived(methodError(m))
  const positions = [
    [2, 1],
    [3, 2],
    [2, 2],
    [2, 3],
    [1, 2],
    [4, 2]
  ]
  async function work(label: string, action: () => Promise<void>) {
    if (busy) return
    busy = label
    error = ''
    try {
      await action()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      busy = ''
    }
  }
  onMount(() => {
    if (library.owner) void work('Loading methods…', () => library.browse())
  })
  function view(item: Method) {
    m = readMethod(item)
    index = 0
    editing = false
    confirm = ''
    copied = false
    error = ''
  }
  function create(copy: boolean) {
    beforeEdit = readMethod(m)
    confirm = ''
    m = copy
      ? { ...readMethod(m), name: m.name.slice(0, 41) + ' copy', id: 'draft-' + uid() }
      : {
          id: 'draft-' + uid(),
          name: '',
          stages: [
            { name: 'Cross', mask: presets[0].mask, auf: false },
            { name: 'Finish', mask: full, auf: false }
          ]
        }
    index = 0
    editing = true
  }
  function add() {
    index = m.stages.length - 1
    m.stages.splice(index, 0, { name: '', mask: index ? m.stages[index - 1].mask : blank, auf: false })
  }
  function shift(by: number) {
    const target = index + by
    const [item] = m.stages.splice(index, 1)
    m.stages.splice(target, 0, item)
    index = target
  }
  function toggle(i: number) {
    active.mask =
      active.mask.slice(0, i) + (active.mask[i] === '1' ? '0' : '1') + active.mask.slice(i + 1)
  }
  function save() {
    m.name = m.name.trim()
    for (const s of m.stages) s.name = s.name.trim()
    library.save(m, !replay)
    view(m)
  }
  async function publish() {
    const item = await library.publish(readMethod(m), !replay)
    if (item) view(item)
  }
  const includes = (d: Method) =>
    (d.name + ' ' + d.id).toLowerCase().includes(query.trim().toLowerCase())
</script>

<div class="methods">
  {#if editing}
    <div class="toolbar">
      <button onclick={() => view(beforeEdit)}><ChevronLeft size={16} /> Cancel</button>
      <input aria-label="Method name" placeholder="Method name" maxlength="48" bind:value={m.name} />
      <button class="primary" disabled={!!invalid} onclick={save}>
        <Check size={16} /> Save method
      </button>
    </div>
  {:else}
    <div class="toolbar">
      <input
        type="search"
        aria-label="Find method"
        placeholder="Search by name or method ID"
        bind:value={query}
      />
      {#if library.owner && /^[a-f0-9]{32}$/.test(query.trim())}
        <button
          class="outline"
          onclick={() => work('Finding method…', async () => view(await library.lookup(query.trim())))}
        >
          Find by ID
        </button>
      {/if}
      <button class="primary" onclick={() => create(false)}><Plus size={16} /> New method</button>
    </div>
  {/if}

  <div class="columns">
    <div class="rail">
      {#if editing}
        <h3>Stage order</h3>
        {#each m.stages as step, i}
          <button class="item" class:active={i === index} onclick={() => (index = i)}>
            <small>{String(i + 1).padStart(2, '0')}</small>{step.name || 'Untitled stage'}
          </button>
        {/each}
        <button class="outline" disabled={m.stages.length >= maxStages} onclick={add}>
          <Plus size={16} /> Add stage
        </button>
      {:else}
        {#each [{ name: 'Built in', list: library.builtins }, { name: 'My drafts', list: library.drafts }, { name: 'Community', list: library.published }] as section}
          <h3>{section.name}</h3>
          {#each section.list.filter(includes) as item}
            <button class="item" class:active={item.id === m.id} onclick={() => view(item)}>
              <span>{item.name}</span><small>{item.stages.length}</small>
            </button>
          {:else}
            <p>
              {section.name === 'Community' && !library.owner
                ? 'Sign in for published methods.'
                : query
                  ? 'No matches'
                  : section.name === 'My drafts'
                    ? 'No drafts yet.'
                    : 'No published methods.'}
            </p>
          {/each}
        {/each}
        {#if library.more}<button
            class="link"
            onclick={() => work('Loading methods…', () => library.browse(true))}
          >
            Load more
          </button>{/if}
      {/if}
    </div>
    <div class="detail">
      {#if editing}
        <div class="tools">
          <input
            aria-label="Stage name"
            placeholder="Stage name"
            maxlength="32"
            bind:value={active.name}
          />
          {#if !last}
            <button title="Move stage up" disabled={!index} onclick={() => shift(-1)}>
              <ArrowUp size={17} />
            </button>
            <button
              title="Move stage down"
              disabled={index >= m.stages.length - 2}
              onclick={() => shift(1)}
            >
              <ArrowDown size={17} />
            </button>
            <button title="Remove stage" onclick={() => m.stages.splice(index, 1)}>
              <Trash2 size={16} />
            </button>
          {/if}
        </div>
        {#if !last}
          <div class="tools">
            <select
              aria-label="Target preset"
              onchange={(e) => {
                const preset = presets[Number(e.currentTarget.value)]
                if (preset) {
                  active.mask = preset.mask
                  active.auf = preset.auf
                  if (!active.name) active.name = preset.name
                }
                e.currentTarget.value = ''
              }}
            >
              <option value="" disabled selected>Apply a target…</option>
              {#each presets as preset, i}<option value={i}>{preset.name}</option>{/each}
            </select>
            <button class="link" onclick={() => (active.mask = blank)}>Clear</button>
            <button class="link" onclick={() => (active.mask = full)}>All</button>
          </div>
        {/if}
      {:else}
        <div class="tools">
          <h2>{m.name}</h2>
          {#if draft}
            <button
              onclick={() => {
                beforeEdit = readMethod(m)
                editing = true
              }}
            >
              <Pencil size={15} /> Edit
            </button>
            <button title="Delete draft" onclick={() => (confirm = 'delete')}>
              <Trash2 size={16} />
            </button>
          {:else}
            <button onclick={() => create(true)}><Copy size={15} /> Duplicate</button>
          {/if}
        </div>
        <div class="stages-list">
          {#each m.stages as step, i}
            <button class:active={index === i} onclick={() => (index = i)}>{i + 1} · {step.name}</button>
          {/each}
        </div>
      {/if}
      <div class="net" class:editing aria-label="Target stickers">
        {#each [...faces] as f, face}
          <div class="face" style:grid-column={positions[face][0]} style:grid-row={positions[face][1]}>
            {#each Array(9) as _, j}
              {@const i = face * 9 + j}
              {@const on = active.mask[i] === '1'}
              <button
                class:center={j === 4}
                disabled={!editing || last || j === 4}
                aria-label={faceNames[face] + ' sticker ' + (j + 1)}
                aria-pressed={on}
                style:background={on || j === 4 ? colors[face] : '#293447'}
                onclick={() => toggle(i)}
              >
                {j === 4 ? f : ''}
              </button>
            {/each}
          </div>
        {/each}
      </div>
      <p>
        {last
          ? 'The last stage always requires a solved cube.'
          : editing
            ? 'Select the stickers that must match their centres. Grey stickers can be any colour.'
            : 'Coloured stickers must match their centres.'}
      </p>
      {#if !last && editing}
        <label><input type="checkbox" bind:checked={active.auf} /> Allow a U adjustment</label>
      {:else if active.auf}<p>A U adjustment is allowed.</p>{/if}
      <MoveSet goal={active} {editing} change={(bits) => (active.allowed = bits)} />
      {#if editing}
        {#if invalid}<p class="issue" role="status">{invalid}</p>{/if}
      {:else}
        {#if published}
          <div class="tools">
            <input
              aria-label="Method ID"
              readonly
              value={m.id}
              onfocus={(e) => e.currentTarget.select()}
            />
            <button
              onclick={() =>
                work('Copying…', async () => {
                  await navigator.clipboard.writeText(m.id)
                  copied = true
                })}
            >
              <Copy size={14} />{copied ? 'Copied' : 'Copy ID'}
            </button>
          </div>
        {/if}
        {#if confirm}
          <p>
            {confirm === 'delete'
              ? 'Delete this private draft? Recorded solves keep their copy.'
              : 'Publish this version permanently? All signed-in solvers can see its name, stages, targets and your Firebase user ID.'}
          </p>
          <div class="actions">
            <button class="outline" onclick={() => (confirm = '')}>Cancel</button>
            {#if confirm === 'publish'}<button
                class="primary"
                disabled={!!busy}
                onclick={() => work('Publishing…', publish)}
              >
                Confirm publication
              </button>
            {:else}<button
                class="outline"
                onclick={() => {
                  library.remove(m.id)
                  view(library.selected)
                }}
              >
                Delete draft
              </button>{/if}
          </div>
        {:else}
          <div class="actions">
            {#if draft && library.owner}<button
                class="outline"
                disabled={!!busy}
                onclick={() => (confirm = 'publish')}
              >
                <Globe size={15} /> Publish
              </button>{/if}
            <button class="primary" onclick={() => use(readMethod(m))}>
              {replay ? 'Analyse replay' : 'Use for practice'}
            </button>
          </div>
          {#if draft && !library.owner}<p>Sign in to publish this private draft.</p>{/if}
        {/if}
      {/if}
    </div>
  </div>
  {#if busy}<p role="status">{busy}</p>{/if}
  {#if error || library.error}<p role="alert" class="issue">{error || library.error}</p>{/if}
</div>

<style>
  .methods {
    margin-top: 19px;
    overflow-wrap: anywhere;
  }
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    border-top: 1px solid var(--line);
    margin-top: 18px;
  }
  .toolbar,
  .tools,
  .stages-list,
  label {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .tools + .tools,
  .stages-list,
  label,
  .tools:has(input[readonly]) {
    margin-top: 12px;
  }
  label {
    font-size: 13px;
    color: var(--muted);
  }
  .tools h2 {
    flex: 1;
    min-width: 0;
    font-size: 22px;
  }
  .tools button,
  .toolbar button,
  .stages-list button,
  .item {
    padding: 9px;
    font-size: 13px;
  }
  .toolbar .primary,
  .toolbar .outline {
    margin: 0;
    width: auto;
    padding: 10px 15px;
    min-height: 40px;
  }
  .rail {
    padding: 0 18px 10px 0;
    max-height: 530px;
    overflow: auto;
  }
  .rail h3 {
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .item {
    display: flex;
    justify-content: space-between;
    text-align: left;
    width: 100%;
    margin: 3px 0;
  }
  .item small {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .detail {
    padding: 20px 0 0 22px;
    border-left: 1px solid var(--line);
  }
  input:not([type='checkbox']),
  select {
    flex: 1;
    min-width: 0;
    font: inherit;
    border-radius: 8px;
    background: #0e1521;
    color: var(--text);
    padding: 10px;
    border: 1px solid var(--line);
    margin: 0;
  }
  input[type='checkbox'] {
    width: auto;
    margin: 0;
    accent-color: var(--mint);
  }
  input[readonly] {
    font: 12px monospace;
  }
  .stages-list {
    flex-wrap: wrap;
    gap: 5px;
  }
  .stages-list button {
    border: 1px solid var(--line);
    font-size: 12px;
  }
  .net {
    margin: 18px auto 8px;
    width: min(100%, 326px);
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }
  .net.editing {
    width: min(100%, 258px);
  }
  .face {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3px;
  }
  .face button {
    border-radius: 4px;
    aspect-ratio: 1;
    opacity: 1;
    min-width: 0;
  }
  .face button:enabled:hover {
    outline: 2px solid white;
  }
  .center {
    color: #10141e;
    font-size: 11px;
  }
  .methods p {
    font-size: 13px;
    margin: 10px 0 0;
    line-height: 1.5;
  }
  .actions {
    padding-top: 0;
  }
  .issue {
    color: #ffac93;
  }
  @media (max-width: 660px) {
    .columns {
      display: flex;
      flex-direction: column;
    }
    .rail {
      max-height: 142px;
      padding: 0 5px 12px 0;
    }
    .detail {
      border: none;
      border-top: 1px solid var(--line);
      padding: 12px 0 0;
    }
    .toolbar {
      flex-wrap: wrap;
    }
    .toolbar input {
      flex-basis: 100%;
      order: -1;
    }
    .face {
      gap: 2px;
    }
    .tools {
      gap: 3px;
    }
    .tools button {
      padding: 7px;
    }
  }
</style>
