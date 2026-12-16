<script lang="ts">
  import { Cloud as CloudIcon, Users, Eye, LogOut, Search } from '@lucide/svelte'
  import { demo, type Cloud } from '../account/cloud.svelte.ts'
  import type { Book } from '../book.ts'
  interface Props {
    book: Book
    cloud: Cloud
    count: number
    close: () => void
    stage: number
    index: number
    reset: () => void
  }
  let { book, cloud, count, close, stage, index, reset }: Props = $props()
  const rooms = $derived(cloud.rooms)
  let email = $state(''),
    label = $state('')
  let kind = $state<'practice' | 'watch' | 'collaborate'>('practice')
  let visibility = $state<'public' | 'email'>('email')
  function enter(action: () => Promise<void>) {
    void cloud.work('Opening room…', async () => {
      await action()
      if (rooms.onBoard) reset()
      close()
    })
  }
</script>

{#if cloud.error}<div role="alert" class="warning">{cloud.error}</div>{/if}
{#if cloud.busy}<p role="status">{cloud.busy}</p>
{:else if !cloud.owner}
  <h3><CloudIcon size={17} /> Private backup</h3>
  {#if cloud.email}
    <p>
      Back up {count} local {count === 1 ? 'solve' : 'solves'} to <b>{cloud.email}</b> and restore your saved
      history? These solves will belong to this account. Local algorithms, course drafts and method drafts
      will also move to your private library.
    </p>
    <button
      class="primary"
      onclick={() =>
        cloud.work('Opening history…', async () => {
          await cloud.confirm()
          reset()
        })}
    >
      Back up and continue
    </button>
    <button class="outline" onclick={() => cloud.work('Cancelling…', () => cloud.dispose())}>
      Choose another account
    </button>
  {:else}
    <p>
      Sign in to back up your solves, practise together or watch a friend. Choose Collaborate only with
      people you trust to see your history. After you confirm, Cubing remembers this account until you
      sign out.
    </p>
    {#if demo}<input
        aria-label="Emulator account"
        type="email"
        placeholder="Emulator account"
        bind:value={email}
      />{/if}
    <button
      class="primary"
      onclick={() => cloud.work('Continue in your browser, then return here…', () => cloud.login(email))}
    >
      Sign in with Google
    </button>
    <button class="outline" onclick={close}>Keep practising locally</button>
  {/if}
{:else}
  <p class="identity">
    <b>{cloud.email}</b><br />{cloud.pendingDetails && cloud.status === 'Backed up'
      ? 'History backed up'
      : cloud.status} · {rooms.connected ? 'Rooms online' : 'Connecting to rooms…'}
    {#if cloud.pendingDetails}<br />Sync pending · {cloud.pendingDetails}{/if}
    {#if cloud.books.cache.drafts.some((d) => d.conflict)}<br />Draft conflict · Choose Keep both in
      Courses.{/if}
  </p>
  {#if cloud.pendingDetails || cloud.status.includes('paused') || cloud.status.includes('pending') || cloud.status.includes('Waiting')}
    <button class="outline" onclick={() => cloud.retryBackup()}>Retry backup</button>
  {/if}
  {#if rooms.room}
    <h3>{rooms.room.label}</h3>
    <button
      class="outline"
      onclick={() =>
        cloud.work('Leaving…', async () => {
          await rooms.leave()
          close()
        })}
    >
      {rooms.hosting ? 'End room' : 'Leave room'}
    </button>
  {:else}
    <h3>Join a room</h3>
    <form
      onsubmit={(e) => {
        e.preventDefault()
        enter(() => rooms.find(email))
      }}
    >
      <input
        aria-label="Host email"
        type="email"
        placeholder="Host’s exact Google email"
        required
        bind:value={email}
      />
      <button class="outline" disabled={!rooms.connected}><Search size={16} /> Find room</button>
    </form>
    {#each rooms.listings as entry}
      <button class="row" onclick={() => enter(() => rooms.join(entry.id))}>
        {entry.label}<small>
          {entry.kind === 'practice'
            ? 'Join practice'
            : entry.kind === 'collaborate'
              ? 'Collaborate'
              : 'Watch'}
        </small>
      </button>
    {:else}<p>No public rooms open.</p>{/each}
    <h3>Host a room</h3>
    <input
      aria-label="Room name"
      placeholder="Room name (avoid personal details)"
      maxlength="40"
      bind:value={label}
    />
    <div class="toggle">
      <button class:active={visibility === 'email'} onclick={() => (visibility = 'email')}>
        By email
      </button><button class:active={visibility === 'public'} onclick={() => (visibility = 'public')}>
        Public
      </button>
    </div>
    <div class="toggle">
      <button class:active={kind === 'practice'} onclick={() => (kind = 'practice')}>
        <Users size={15} /> Shared practice
      </button><button class:active={kind === 'watch'} onclick={() => (kind = 'watch')}>
        <Eye size={15} /> Watch only
      </button>
    </div>
    <button
      class="outline"
      class:active={kind === 'collaborate'}
      aria-pressed={kind === 'collaborate'}
      onclick={() => (kind = 'collaborate')}
    >
      <Users size={15} /> Collaborate
    </button>
    {#if kind === 'practice'}<p>
        {book.title} · Shared practice uses the published course. Choose Collaborate to show a private draft.
      </p>{/if}
    {#if kind === 'collaborate'}
      <p>
        Approve guests by code. They can see and control your trainer, including history, replays,
        camera, private algorithms, course drafts, methods and timed solves. Results and edits are saved
        to your account. Only admit people you trust. Account and device controls stay local.
      </p>
    {:else}
      <p>
        {visibility === 'email' ? 'Signed-in users who know your email' : 'All signed-in users'}
        {kind === 'practice'
          ? 'can turn the same virtual cube, reset it and change lessons. Shared practice is untimed.'
          : 'can watch your cube and timer. Only you control the trainer. History is hidden.'}
      </p>
    {/if}
    <button
      class="primary"
      disabled={!rooms.connected}
      onclick={() => enter(() => rooms.host(kind, visibility, label, stage, index, book))}
    >
      Open room
    </button>
  {/if}
  <button
    class="outline"
    onclick={() =>
      cloud.work('Signing out…', async () => {
        reset()
        await cloud.logout()
        close()
      })}
  >
    <LogOut size={15} /> Sign out
  </button>
{/if}

<style>
  .identity {
    overflow-wrap: anywhere;
  }
  h3 {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .toggle,
  form {
    display: flex;
    gap: 6px;
    margin-top: 10px;
  }
  .toggle button {
    flex: 1;
    padding: 10px 4px;
    font-size: 13px;
  }
  form input {
    min-width: 0;
    flex: 1;
    margin: 0;
  }
  form button.outline {
    width: auto;
    margin: 0;
  }
  button.row {
    overflow-wrap: anywhere;
    text-align: left;
  }
  small {
    flex: none;
  }
</style>
