<script lang="ts">
  import { viewState } from '../phase.ts'
  import { orientation } from '../ui/orientation.ts'
  const facing = orientation()
  import SolveStats from '../ui/SolveStats.svelte'
  import MoveTokens from '../ui/MoveTokens.svelte'
  import { ArrowLeftRight, Bluetooth, RefreshCw, Square, Activity } from '@lucide/svelte'
  import { robotDevices } from './robotDevices.svelte.ts'
  import { other, prepare, type Slot } from '../relay.ts'
  import type { Attempt } from '../session.ts'
  import type { Recording } from '../platform/recording.ts'
  import { robotRun, label } from './robotRun.svelte.ts'
  import RobotTimes from './RobotTimes.svelte'
  import RobotHealth from './RobotHealth.svelte'
  import { claws, oneAxis } from '../robotHealth.ts'
  import type { Cloud } from '../account/cloud.svelte.ts'
  import { type Sequence } from '../sequence.ts'
  import type { scrambleQueue } from '../workers/scrambleQueue.ts'
  import { solved } from '../cube.ts'
  import type { Method } from '../method.ts'
  import Cube from '../ui/Cube.svelte'
  let {
    method,
    sequence,
    switchSequence,
    queue,
    journal,
    exit,
    cloud,
    background,
    resume,
    review
  }: {
    switchSequence: () => void
    sequence: Sequence
    queue: ReturnType<typeof scrambleQueue>
    cloud: Cloud
    background: boolean
    resume: () => void
    review: (solve: Attempt) => void
    method: Method
    journal: Recording
    exit: () => void
  } = $props()
  let health = $state(false)
  const slots = [0, 1] as const
  const station = robotDevices(() => cloud)
  const { state: devices, find, name, wake, link } = station
  const { robot, scanning, busy, error, connected, selection, pinned, settingsError } = $derived(devices)
  const { robots, cubes, identifiers, available, enabled, robotName } = $derived(station.display)
  const fast = $derived(devices.pace === 'fast')
  const run = robotRun(() => ({
    sequence,
    positions: cloud.progress.positions,
    method,
    journal,
    queue,
    enabled,
    authorized: selection === pinned,
    fast
  }))
  const disabled = $derived([...claws].filter((f) => !enabled.includes(f)))
  const profile = $derived(
    selection === null
      ? 'Checking health…'
      : disabled.length
        ? disabled.join(' · ') + ' off'
        : 'All claws enabled'
  )
  async function saveHealth(value: string) {
    await cloud.saveRobot(robotName, robot, value)
    devices.selection = value
    health = false
  }
  const { clock, transition, availablePosition } = run
  const { round, assigned, times, plan, planning } = $derived(run.display)
  const active = $derived(round.active)
  const current = $derived(round.current)
  const manual = $derived(current?.setup ?? [])
  const playing = $derived(!!current?.turns.length)
  const waiting = $derived(other(active))
  const target = $derived(current ? waiting : active)
  const job = $derived(round.preparing)
  const undoing = $derived(round.recovery === 'undoing')
  const restored = $derived(round.recovery === 'restored')
  const motor = $derived(!!busy || job !== null)
  const status = (slot: Slot) => {
    if (slot === target && restored) return 'Confirm solved'
    if (slot === job && undoing)
      return round.progress ? 'Turns undone · ' + round.progress : 'Checking position'
    if (job === slot) {
      if (planning) return 'Planning…'
      return round.progress
        ? 'Scrambling · ' + round.progress + ' / ' + plan?.motors.length
        : 'Checking mount'
    }
    if (slot === active && manual.length) return 'Finish by hand'
    if (slot === target && round.blocked) return 'Needs attention'
    if (slot === active && current) return playing ? 'Solving' : 'Ready to solve'
    if (slot !== active && round.next)
      return round.next.setup.length ? 'Hand turns left · ' + round.next.setup.length : 'Ready in robot'
    if (slot !== active && current && !playing && !manual.length && enabled) return 'Mount now'
    return slot === active ? 'Mount first' : 'Stand by'
  }
</script>

{#if background}
  <div class="session-bar session-panel">
    <div>
      <b>Robot session</b>
      {#if connected}
        <span>{label(active)} · {playing ? clock.text + ' s' : status(active)}</span>
        <span>{label(waiting)} · {status(waiting)}</span>
      {:else}<span>{error || busy || 'Pair devices'}</span>{/if}
      {#if round.blocked}<strong>{round.blocked}</strong>
      {:else if motor}<strong>Keep hands clear</strong>
      {:else if current && !playing && !manual.length && enabled}<strong>
          Next solve turn starts the robot
        </strong>{/if}
    </div>
    <button class="outline" onclick={resume}>Return to session</button>
  </div>
{:else}
  <div class="headline">
    <div>
      <div class="eyebrow">Physical practice <span>/</span> {method.name}</div>
      <h1>Robot session</h1>
      <button class="link" onclick={switchSequence} aria-label="Sequence">
        Sequence · <span class="seed-name">{sequence.seed}</span>
      </button>
    </div>
    <button class="outline" onclick={exit}>
      <Square size={14} />
      {connected || busy ? 'End session' : 'Back to practice'}
    </button>
  </div>
  {#if health}
    <RobotHealth
      signedIn={!!cloud.owner}
      name={robotName}
      {enabled}
      save={saveHealth}
      cancel={() => (health = false)}
    />
  {:else if !connected}
    <section class="setup robot-panel">
      <div>
        <div class="eyebrow">01 / Pair devices</div>
        <h2>Choose two cubes</h2>
        <p>
          Start with two solved cubes. Seat cube A in the robot and keep cube B out. Check the names
          before connecting.
        </p>
        <label>
          GAN robot
          <select class="full-select" bind:value={devices.robot} disabled={!!busy}>
            <option value="">Choose robot</option>
            {#each robots as d}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </label>
        <div class="health-row casebar">
          <button
            class="link"
            disabled={!robotName || !!busy || selection === null}
            onclick={() => (health = true)}
          >
            <Activity size={16} />Robot health
          </button>
          <span>{robotName ? profile : 'Choose a robot'}</span>
        </div>
        {#each slots as slot}
          <label>
            {label(slot)} · {slot === 0 ? 'in robot' : 'next'}
            <select class="full-select" bind:value={devices.selectedCubes[slot]} disabled={!!busy}>
              <option value="">Choose cube {slot === 0 ? 'A' : 'B'}</option>
              {#each cubes as d}<option value={d.id}>{d.name}</option>{/each}
            </select>
          </label>
        {/each}
        {#if available}
          <details>
            <summary>Optional Bluetooth addresses</summary>
            {#each slots as slot}
              <label>
                {label(slot)} · {name(identifiers[slot + 1])}
                <input
                  placeholder="AA:BB:CC:DD:EE:FF"
                  disabled={!!busy}
                  bind:value={devices.addresses[identifiers[slot + 1]]}
                />
              </label>
            {/each}
          </details>
        {/if}
        <div class="tools casebar">
          <button
            class="link"
            disabled={!available || !!busy}
            onclick={() => {
              devices.selectedCubes.reverse()
            }}
          >
            <ArrowLeftRight size={15} /> Swap cubes
          </button>
          <button class="link" disabled={scanning || !!busy} onclick={find}>
            <RefreshCw size={15} /> Scan again
          </button>
        </div>
        {#if settingsError}<p class="warning" role="alert">
            Cannot load robot health. {settingsError}
          </p>{/if}
        {#if error}<p class="warning" role="alert">{error}</p>{/if}
        <button
          class="primary wide"
          disabled={!available || !!busy || selection === null}
          onclick={() => link(run)}
        >
          <Bluetooth size={17} />{busy || 'Connect all three'}
        </button>
        <p class="note" role="status">
          {busy
            ? 'Keep both cubes awake.'
            : scanning
              ? 'Scanning for 15 seconds…'
              : 'Connecting does not turn the robot.'}
        </p>
      </div>
      <aside>
        <div class="eyebrow">02 / Swap between solves</div>
        <h2>One cube ahead</h2>
        <p>
          Request a scramble for A. Finish any hand turns, then mount solved B. Your first solve turn on
          A starts the timer and the robot prepares B. Swap again after each solve.
        </p>
        <p>
          Keep hands clear during mount checks and scrambling. Wait for the motors to stop before
          removing a cube. Setup turns are untimed.
        </p>
        {#if oneAxis(enabled)}<p class="warning">
            Only one axis works. Mount both cubes white up and green front.
          </p>{/if}
        <hr />
        <b>Mounted cube asleep?</b>
        <p>
          {enabled
            ? 'Wake turns ' + enabled[0] + ' and turns it back, then scans again.'
            : 'All claws are off. Wake both cubes by hand.'}
        </p>
        <button class="outline" disabled={!robotName || !!busy || !enabled} onclick={wake}>
          Wake mounted cube
        </button>
      </aside>
    </section>
  {:else}
    {#if pinned !== selection}
      <p role="alert" class="warning">
        Robot health changed. End the session and reconnect to use the updated motors.
      </p>
    {/if}
    <section class="workspace">
      <div class="visual board">
        <div class="models">
          {#each [active, waiting] as slot}
            {@const front = slot === active}
            {@const state = front ? current?.state : round.next?.state}
            {@const position =
              assigned[slot] ?? (front ? sequence : availablePosition(assigned[active] ?? sequence))}
            <section class="puzzle" class:front aria-label={front ? 'Active cube' : 'Queued cube'}>
              <div class="cube-heading">
                <span class="eyebrow">
                  {front ? 'Active' : 'Queue'} · #{position.number}
                </span>
                <b>{label(slot)}</b>
              </div>
              <div class="model">
                {#if (round.blocked && slot === target) || (undoing && slot === job)}
                  <span>Checking position</span>
                {:else}
                  <Cube
                    palette={[0, 1, 2, 3, 4, 5]}
                    state={viewState(state ?? (slot === job ? round.partial : solved), facing().view)}
                  />
                {/if}
              </div>
              <small class="seed-name">{position.seed}</small>
              <small>{name(identifiers[slot + 1])}</small>
              <strong>{status(slot)}</strong>
            </section>
          {/each}
        </div>
        <div class="under">{facing().name(0)} up · {facing().name(2).toLowerCase()} front</div>
      </div>
      <article>
        <div class="eyebrow">
          {robotName} · {fast ? 'Fast' : 'Paced'} · {profile}
        </div>
        <h2>
          {playing
            ? 'Solve ' + label(active)
            : manual.length
              ? 'Finish ' + label(active) + ' by hand'
              : current
                ? 'Swap the cubes'
                : restored
                  ? 'Is ' + label(active) + ' solved?'
                  : undoing
                    ? 'Returning ' + label(active) + ' to solved'
                    : job !== null
                      ? 'Preparing ' + label(active)
                      : round.blocked
                        ? 'Check ' + label(active)
                        : 'Start with cube A'}
        </h2>
        {#if playing}
          <SolveStats time={clock.text} count={current!.turns.length} />
          <p>
            {round.next?.setup.length
              ? label(waiting) +
                ' needs ' +
                round.next.setup.length +
                (round.next.setup.length === 1 ? ' hand turn' : ' hand turns') +
                ' after this solve.'
              : round.next
                ? label(waiting) + ' is ready. Finish your solve before swapping.'
                : 'Keep solving. Only turns on ' + label(active) + ' count.'}
          </p>
        {:else if manual.length}
          <p>
            {#if current?.motorCount}
              Robot finished {current.motorCount}
              {current.motorCount === 1 ? 'turn' : 'turns'}. Remove {label(active)} once the motors stop.
            {:else}
              Complete this scramble by hand.
            {/if}
            Hold {facing().name(0).toLowerCase()} up and {facing().name(2).toLowerCase()} front. Follow the
            highlighted turn.
          </p>
          <div class="eyebrow" role="status">
            {manual.length}
            {manual.length === 1 ? 'turn' : 'turns'} left · Untimed
          </div>
          <MoveTokens label="Remaining scramble" moves={manual.map(facing().relative)} current={0} />
          <p class="note">A wrong turn adds its correction to the front.</p>
        {:else if current}
          <p>
            {#if enabled}
              {current.handCount ? 'Setup complete.' : 'Take ' + label(active) + ' out.'}
              Mount solved {label(waiting)}{oneAxis(enabled) ? ' white up and green front' : ''} and clear
              your hands. The first turn on {label(active)} starts the timer and the robot.
            {:else}
              Setup complete. Your next turn on {label(active)} starts the timer.
            {/if}
          </p>
        {:else if undoing}
          <p>Keep hands clear. The robot will stop at the solved position.</p>
        {:else if job !== null}
          <p>Keep hands clear. Wait for the robot to finish and the cube to confirm its scramble.</p>
        {:else if !round.blocked && !restored}
          <p>
            Start with solved cube A. {enabled
              ? 'Keep hands clear. The robot prepares the next cube on your first timed turn.'
              : 'All motors are off. Complete the scramble by hand.'}
          </p>
          {#if oneAxis(enabled)}<p class="warning">
              Mount white up and green front for the single working axis.
            </p>{/if}
          {#if enabled && !round.solved}
            <label>
              Scramble mode
              <select class="full-select" bind:value={devices.pace}>
                <option value="paced">Paced · Check every turn</option>
                <option value="fast">Fast · Check every four turns</option>
              </select>
            </label>
            {#if fast}
              <p class="note">
                Experimental. The robot makes up to four turns at full speed before each check. Ending
                the session cannot stop a group already sent.
              </p>
            {/if}
          {/if}
        {/if}
        {#if job !== null && !undoing && plan?.motors.length}<progress
            max={plan.motors.length}
            value={round.progress}
            aria-label="Robot scramble"
          ></progress>{/if}
        {#if restored}
          <p role="status">
            {label(target)} reports solved. Check the faces and alignment. Confirm only when hands are clear.
          </p>
          <button class="primary wide" onclick={() => transition(prepare(round))}>
            Confirm solved and restart {label(target)} scramble
          </button>
        {:else if round.blocked}
          <p class="warning" role="alert">{label(target)} · {round.blocked}</p>
          {#if round.confirmable}
            <p>
              If each face is one colour, use this position as solved for {label(target)} for this session.
              Check the mount and keep hands clear. Confirming starts the robot.
            </p>
            <button class="primary wide" onclick={() => transition(prepare(round), true)}>
              {label(target)} is solved · calibrate and {round.recovery ? 'restart' : 'scramble'}
            </button>
          {:else if round.recovery === 'available'}
            <p>
              Leave {label(target)} mounted in the same orientation. Only continue if the layers are aligned,
              the mechanism is free and hands are clear.
            </p>
            <button class="primary wide" onclick={() => transition(prepare(round, true))}>
              Undo to solved
            </button>
          {/if}
          {#if round.confirmable && round.recovery}
            <p>If any face is mixed, solve the cube before retrying.</p>
          {:else}
            <button class="outline wide" onclick={() => transition(prepare(round))}>
              {round.recovery
                ? 'Already solved · restart ' + label(target) + ' scramble'
                : 'Retry ' + label(target) + ' scramble'}
            </button>
          {/if}
        {:else if !current && job === null}
          <button class="primary wide" onclick={() => transition(prepare(round))}>
            Scramble cube A
          </button>
        {/if}
        <p class="note">
          {motor
            ? fast && !undoing
              ? 'Up to four turns can finish after ending. Wait for all motion to stop before touching the robot.'
              : 'One turn at a time. Ending stops future commands. Wait for all motion to stop before touching the robot.'
            : 'Completed solves are saved in History. Ending disconnects all three devices.'}
        </p>
      </article>
    </section>
    <RobotTimes {times} {review} />
  {/if}
{/if}

<style>
  .tools,
  .health-row {
    gap: 10px;
  }
  .health-row {
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 13px;
    margin: -6px 0 22px;
  }
  .setup {
    grid-template-columns: 1fr 1fr;
  }
  .setup > div,
  aside {
    padding: clamp(20px, 4vw, 48px);
    min-width: 0;
  }
  aside {
    background: #111925;
  }
  label {
    display: grid;
    gap: 6px;
    margin: 15px 0;
    font-size: 13px;
    font-weight: 600;
  }
  details {
    font-size: 13px;
    color: var(--muted);
    margin: 12px 0;
  }
  .tools {
    margin: 16px 0 20px;
  }
  hr {
    border: none;
    border-top: 1px solid var(--line);
    margin: 26px 0;
  }
  .board {
    min-width: 0;
  }
  .models {
    display: grid;
    grid-template-columns: 1.5fr 1fr;
    gap: 12px;
    align-items: center;
    width: 100%;
  }
  .puzzle {
    display: grid;
    min-width: 0;
    text-align: center;
    gap: 6px;
    background: #10172399;
    padding: 14px 6px;
    border-radius: 14px;
    border: 1px solid var(--line);
  }
  .puzzle.front {
    background: #14312f44;
    border-color: #30685e;
  }
  .cube-heading {
    display: grid;
    gap: 6px;
    font-size: 17px;
  }
  .model {
    width: 100%;
    aspect-ratio: 1.05;
    display: grid;
    place-items: center;
    min-width: 0;
  }
  .puzzle small {
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .puzzle strong {
    font-size: 13px;
    color: var(--mint);
  }
  .session-bar {
    position: sticky;
    top: 8px;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    border-color: #30685e;
    background: #112728;
    font-variant-numeric: tabular-nums;
  }
  .session-bar div {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
  }
  .session-bar b {
    color: var(--mint);
  }
  .session-bar strong {
    color: #ffce85;
  }
  .session-bar button {
    flex: none;
  }
  progress {
    width: 100%;
    margin-bottom: 15px;
  }
  .note {
    font-size: 13px;
    margin: 14px 0 0;
    color: var(--muted);
  }
  @media (max-width: 760px) {
    .setup {
      grid-template-columns: 1fr;
    }
    .models {
      grid-template-columns: 1.24fr 1fr;
      gap: 6px;
    }
    .board {
      padding: 10px;
    }
    .session-bar {
      font-size: 12px;
      flex-wrap: wrap;
    }
    .puzzle strong {
      font-size: 11px;
    }
    .puzzle small {
      font-size: 10px;
    }
  }
</style>
