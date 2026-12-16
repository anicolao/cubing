<script lang="ts">
  import { BookOpen, Copy, Pencil, Plus, Users, Globe, Check, Download } from '@lucide/svelte'
  import { bundled } from '../lessons.ts'
  import type { Cloud } from '../account/cloud.svelte.ts'
  import { copyBook, newBook, type Book } from '../book.ts'
  import { uid } from '../ids.ts'
  import type { DisplayMode } from '../focus.ts'
  import PracticeDisplay from '../ui/PracticeDisplay.svelte'
  import AlgorithmLibrary from './AlgorithmLibrary.svelte'
  import Editor from './CourseEditor.svelte'
  let {
    cloud,
    current,
    use,
    gridShortcut = $bindable(false),
    mode = $bindable()
  }: {
    gridShortcut?: boolean
    mode: DisplayMode
    cloud: Cloud
    current: Book
    use: (book: Book) => void
  } = $props()
  const size = (chapters: number, lessons: number) =>
    chapters +
    (chapters === 1 ? ' chapter' : ' chapters') +
    ' · ' +
    lessons +
    (lessons === 1 ? ' lesson' : ' lessons')
  const books = $derived(cloud.books)
  let draft = $state<Book>()
  let browse = $state(false)
  let algorithms = $state<AlgorithmLibrary>()
  let editor = $state<Editor>()
  let search = $state(''),
    error = $state(''),
    busy = $state(''),
    confirm = $state(''),
    notice = $state('')
  const system = $derived(books.system)
  const installed = $derived(
    books.cache.installed.filter(
      (b) => !bundled.some((x) => x.id === b.id) && !books.cache.drafts.some((d) => d.book.id === b.id)
    )
  )
  const matches = (title: string) => title.toLowerCase().includes(search.trim().toLowerCase())
  export function record(token: string) {
    algorithms?.record(token)
    editor?.record(token)
  }
  function edit(b: Book) {
    error = confirm = notice = ''
    draft = structuredClone(b)
    if (books.owner) void cloud.methods.browse().catch((e) => (error = e.message))
  }
  function save(b: Book, copy = false) {
    try {
      const saved = copy ? copyBook(b) : { ...b, version: uid() }
      books.store(saved, b.version)
      draft = undefined
      error = search = ''
      notice = 'Saved ' + saved.title + ' · ' + (books.owner ? 'Private draft' : 'On this device')
    } catch (e) {
      error = (e as Error).message
    }
  }
  async function work(label: string, task: () => Promise<void>) {
    error = notice = confirm = ''
    busy = label
    try {
      await task()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = ''
    }
  }
  async function download(id: string, version?: string) {
    await work('Checking release…', async () => {
      const b = await books.fetch(id, version)
      use(b)
    })
  }
</script>

<div class="library-page">
  {#if browse || gridShortcut}
    <AlgorithmLibrary
      bind:this={algorithms}
      {cloud}
      startInGrid={gridShortcut}
      close={() => {
        browse = false
        gridShortcut = false
      }}
    />
  {:else if draft}
    <Editor
      bind:this={editor}
      bind:book={draft}
      {cloud}
      {save}
      cancel={() => {
        draft = undefined
        error = ''
      }}
    />
  {:else}
    <div class="toolbar">
      <input
        type="search"
        placeholder="Find a course or enter a release ID"
        aria-label="Find a course"
        bind:value={search}
      />
      {#if books.owner && /^[a-f0-9]{32}(@[a-f0-9]{32})?$/.test(search.trim())}
        <button
          class="outline"
          onclick={() => download(search.trim().split('@')[0], search.trim().split('@')[1])}
        >
          Open by ID
        </button>
      {/if}
      <button class="outline" onclick={() => (browse = true)}>Algorithm library</button>
      <button class="primary" onclick={() => edit(newBook(cloud.methods.selected))}>
        <Plus size={16} />New course
      </button>
    </div>
    <div class="tools">
      <small>Virtual lessons and spaced practice</small><PracticeDisplay bind:mode />
    </div>
    {#if notice || busy}<p role="status">{busy || notice}</p>{/if}
    {#if books.message}<p class="warning">{books.message}</p>{/if}
    {#snippet row(b: Book, mine = false)}
      {@const saved = books.cache.drafts.find((d) => d.book.id === b.id)}
      {@const selected = current.id === b.id && current.version === b.version}
      {@const listing = books.listings.find((x) => x.id === b.id)}
      <div class="book">
        <div class="stripe" style:background={b.chapters[0].color}></div>
        <div class="info">
          <strong>
            {b.title}
            {#if selected}<Check size={15} />{/if}
          </strong>
          <small>
            {b.method.name} · {size(b.chapters.length, b.chapters.flatMap((c) => c.steps).length)}
            {#if saved?.conflict}
              · Draft conflict. Keep both to restore the online version and save your edits as a private
              copy.
            {:else if saved?.pending}
              · Sync pending{:else if mine}
              · {books.owner ? 'Private' : 'Local'}{/if}
          </small>
          {#if b.credits}<details><summary>Credits</summary>{b.credits}</details>{/if}
        </div>
        <div class="tools">
          {#if mine}
            {#if saved?.conflict}
              <button
                data-owner
                disabled={!!busy}
                onclick={() => work('Saving both versions…', () => books.keepBoth(b))}
              >
                Keep both
              </button>
            {/if}
            <button onclick={() => edit(b)}><Pencil size={15} />Edit</button>
            {#if books.owner && listing?.version !== b.version}
              <button data-owner disabled={saved?.pending || !!busy} onclick={() => (confirm = b.id)}>
                <Globe size={15} />Publish
              </button>
            {/if}
          {/if}
          {#if listing && listing.version !== b.version && !mine}
            <button onclick={() => download(b.id, listing.version)}><Download size={15} />Update</button>
          {/if}
          <button aria-label={'Copy ' + b.title} onclick={() => edit(copyBook(b))}>
            <Copy size={15} />Copy
          </button>
          <button class="open" aria-label={'Open ' + b.title} onclick={() => use(b)}>
            {books.place(b)?.step ? 'Resume' : 'Open'}
          </button>
        </div>
      </div>
      {#if confirm === b.id}
        <div class="confirm">
          <p>
            Publish this version of <b>{b.title}</b>? All signed-in solvers can read and copy the
            included method, algorithms and coaching. This release is permanent. Check credits and reuse
            rights first.
          </p>
          <button class="outline" onclick={() => (confirm = '')}>Cancel</button>
          <button
            data-owner
            class="primary"
            onclick={() =>
              work('Publishing…', async () => {
                await books.publish(b)
                notice = 'Published · ' + b.id + '@' + b.version
              })}
          >
            Publish release
          </button>
        </div>
      {/if}
    {/snippet}
    <h3><BookOpen size={16} />System courses</h3>
    {#each system.filter((b) => matches(b.title + ' ' + b.method.name)) as b}{@render row(b)}{/each}
    <h3><Pencil size={16} />My courses</h3>
    {#each books.cache.drafts.filter((d) => matches(d.book.title)) as d}{@render row(d.book, true)}
    {:else}<p>
        Make a copy to change the method, lessons or progression. {books.owner
          ? 'Drafts are private until you publish.'
          : 'Sign in to sync and publish.'}
      </p>{/each}
    {#each installed.filter((b) => matches(b.title)) as b}{@render row(b)}{/each}
    <h3><Users size={16} />Community</h3>
    {#each books.listings.filter((l) => !l.system && matches(l.title)) as item}
      <div class="book">
        <div class="info">
          <strong>{item.title}</strong><small>{size(item.chapters, item.steps)}</small>
          <input
            aria-label="Release ID"
            readonly
            value={item.id + '@' + item.version}
            onfocus={(e) => e.currentTarget.select()}
          />
        </div>
        <button
          onclick={() =>
            work('Loading copy…', async () => edit(copyBook(await books.fetch(item.id, item.version))))}
        >
          Copy
        </button>
        <button class="open" onclick={() => download(item.id, item.version)}>Open</button>
      </div>
    {:else}<p>
        {books.owner ? 'No matching releases yet.' : 'Sign in to browse published courses.'}
      </p>{/each}
  {/if}
  {#if error}<p role="alert" class="warning">{error}</p>{/if}
</div>

<style>
  .library-page {
    overflow-wrap: anywhere;
  }
  .toolbar,
  .tools,
  h3,
  .book {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .toolbar {
    margin: 21px 0;
  }
  input {
    border: 1px solid var(--line);
    background: #101620;
    padding: 11px;
    border-radius: 9px;
    flex: 1;
    min-width: 120px;
    width: 100%;
  }
  .library-page button {
    width: auto;
    margin: 0;
    font-size: 13px;
    padding: 10px 12px;
  }
  .book {
    position: relative;
    background: #111822;
    border: 1px solid var(--line);
    padding: 15px 15px 15px 21px;
    border-radius: 12px;
    margin-top: 8px;
    overflow: hidden;
  }
  .stripe {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 4px;
  }
  .info {
    flex: 1;
    min-width: 175px;
  }
  strong {
    font: 600 19px var(--display);
  }
  small,
  p {
    display: block;
    color: var(--muted);
    line-height: 1.6;
  }
  .tools {
    gap: 2px;
  }
  .open,
  strong :global(svg),
  [role='status'] {
    color: var(--mint);
  }
  .open,
  .confirm {
    background: #19312f;
  }
  .confirm {
    padding: 14px;
    border-radius: 10px;
  }
  .confirm p {
    margin-top: 0;
  }
  details {
    font-size: 12px;
    color: var(--muted);
    margin: 6px 0 0;
  }
  summary {
    cursor: pointer;
  }
</style>
