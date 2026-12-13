<script lang="ts">
  import { onMount } from 'svelte'
  import { ArrowLeftRight, Bluetooth, RefreshCw, Square, Activity } from '@lucide/svelte'
  import {
    scan,
    stopScan,
    connectRobot,
    disconnect,
    wakeRobot,
    prepareRobot,
    robotRoute,
    uid,
    type Device
  } from './native.ts'
  import { initial, prepare, receive, other, type Round, type Slot, type RobotEvent } from './relay.ts'
  import { duration, rollingAverage, type Attempt } from './session.ts'
  import RobotHealth from './RobotHealth.svelte'
  import { claws, oneAxis } from './robotHealth.ts'
  import type { Plan } from './robotPlan.ts'
  import type { Cloud } from './cloud.svelte.ts'
  import { sequenceId, quarters, type Sequence } from './sequence.ts'
  import type { scrambleQueue } from './scrambleQueue.ts'
  import { apply, solved } from './cube.ts'
  import type { Method } from './method.ts'
  import Cube from './Cube.svelte'
  let {
    method,
    sequence,
    switchSequence,
    queue,
    save,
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
    save: (attempt: Attempt) => void
    exit: () => void
  } = $props()
  let addresses = $state<Record<string, string>>({})
  let devices = $state<Device[]>([])
  let robot = $state(''),
    first = $state(''),
    second = $state('')
  let scanning = $state(false),
    busy = $state(''),
    error = $state(''),
    connected = $state(false)
  let round = $state.raw(initial())
  // Bind a position to its cube when planning starts. Changing the picker
  // cannot relabel the active solve, a queued cube or a recovery attempt.
  let assigned = $state.raw<Partial<Record<Slot, Sequence>>>({})
  function availablePosition(current: Sequence | undefined): Sequence {
    if (current?.seed !== sequence.seed) return sequence
    return {
      seed: sequence.seed,
      number: Math.max(sequence.number, current.number + 1, cloud.positions.get(sequence.seed) ?? 1)
    }
  }
  let times = $state.raw<Attempt[]>([])
  const latest = $derived(times.at(-1))
  const ao5 = $derived(rollingAverage(times, 5))
  const ao12 = $derived(rollingAverage(times, 12))
  let clock = $state(0)
  let began: number | null = null
  let health = $state(false)
  let selection = $state<string | null>(null)
  let pinned = $state<string | null>(null)
  let settingsError = $state('')
  const robotName = $derived(name(robot))
  const enabled = $derived(pinned ?? selection ?? '')
  const disabled = $derived([...claws].filter((f) => !enabled.includes(f)))
  const profile = $derived(
    selection === null
      ? 'Checking health…'
      : disabled.length
        ? disabled.join(' · ') + ' off'
        : 'All claws enabled'
  )
  $effect(() => {
    const id = robot,
      advertised = robotName
    selection = null
    settingsError = ''
    if (!advertised) return
    return cloud.watchRobot(
      advertised,
      id,
      (value) => {
        selection = value
      },
      (message) => {
        settingsError = message
        selection = null
      }
    )
  })
  async function saveHealth(value: string) {
    await cloud.saveRobot(robotName, robot, value)
    selection = value
    health = false
  }
  let basePlan: Plan | null = null
  let canonical: string[] = []
  let routeRequest: number | undefined
  let plan = $state.raw<Plan | null>(null)
  let planning = $state(false)
  let worker: Worker | undefined
  let pace = $state('paced')
  const fast = $derived(pace === 'fast')
  let generation = 0,
    key = ''
  const slots = [0, 1] as const
  const label = (slot: Slot) => (slot === 0 ? 'Cube A' : 'Cube B')
  const isRobot = (d: Device) => /(^|\[)GAN-/i.test(d.name)
  const robots = $derived(devices.filter(isRobot))
  const cubes = $derived(devices.filter((d) => !isRobot(d)))
  function name(id: string) {
    return devices.find((d) => d.id === id)?.name ?? ''
  }
  const identifiers = $derived([robot, first, second])
  const available = $derived(identifiers.every((id) => name(id)) && first !== second)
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

  async function find() {
    const id = ++generation
    devices = []
    error = ''
    scanning = true
    try {
      await scan((d) => {
        if (id !== generation || devices.some((item) => item.id === d.id)) return
        devices.push(d)
        addresses[d.id] ??= localStorage.getItem('address:' + d.id) ?? ''
        if (isRobot(d)) {
          if (!name(robot)) robot = d.id
        } else if (!name(first) && d.id !== second) first = d.id
        else if (!name(second) && d.id !== first) second = d.id
      }, true)
      if (id === generation && !available) error = 'Wake both cubes and the robot, then scan again.'
    } catch (e) {
      if (id === generation) error = String(e)
    } finally {
      if (id === generation) scanning = false
    }
  }
  async function wake() {
    const id = ++generation
    busy = 'Waking mounted cube…'
    error = ''
    try {
      if (scanning) await stopScan()
      if (id !== generation) return
      scanning = false
      if (!enabled || selection === null) throw Error('No available claw for wake.')
      await wakeRobot(robot, enabled)
      if (id === generation) {
        busy = ''
        await find()
      }
    } catch (e) {
      if (id === generation) {
        busy = ''
        scanning = false
        error = String(e)
      }
    }
  }
  async function link() {
    if (!available || busy || selection === null) return
    const id = ++generation
    key = uid()
    busy = 'Connecting…'
    error = ''
    round = initial()
    assigned = {}
    basePlan = plan = null
    pace = 'paced'
    times = []
    try {
      if (scanning) await stopScan()
      if (id !== generation) return
      scanning = false
      const selected = identifiers.map((id) => devices.find((d) => d.id === id)!)
      if (selection === null) throw Error('Robot health unavailable.')
      pinned = selection
      await connectRobot(key, selected, [addresses[first], addresses[second]], enabled, (event) => {
        if (id === generation) update(event)
      })
      if (id === generation) error = 'Robot session ended.'
    } catch (e) {
      if (id === generation) error = String(e)
    } finally {
      if (id === generation) {
        generation++
        worker?.terminate()
        worker = undefined
        planning = false
        pinned = null
        connected = false
        busy = ''
        scanning = false
        devices = []
        round = initial()
        began = null
        clock = 0
      }
    }
  }
  // Keep the planner off the rendering and Bluetooth event thread. One
  // preparation at a time, with the same plan retained across recovery.
  function transition(next: Round, confirm = false) {
    const start = round.preparing === null && next.preparing !== null
    const recoverable = !!round.recovery
    const retry = recoverable || !!round.blocked
    round = next
    if (!start || next.preparing === null) return
    const id = generation,
      cube = next.preparing
    const undo = next.recovery === 'undoing'
    const fail = (error: unknown) => {
      if (id !== generation) return
      planning = false
      update({ kind: 'blocked', cube, reason: String(error), recoverable })
    }
    const send = () => {
      if (id !== generation || !plan) return
      if (selection !== pinned)
        return fail('Robot health changed. Reconnect before sending more commands.')
      planning = false
      void prepareRobot(key, cube, undo ? [] : plan.motors, confirm, undo, fast && !undo).catch(fail)
    }
    if (retry && basePlan) {
      plan = basePlan
      return send()
    }
    basePlan = plan = null
    planning = true
    const seq = assigned[cube] ?? availablePosition(assigned[other(cube)])
    assigned = { ...assigned, [cube]: seq }
    void queue
      .get(seq)
      .then((moves) => {
        if (id !== generation) return
        canonical = quarters(moves)
        route(
          'URFDLB',
          (data) => {
            basePlan = plan = data
            send()
          },
          fail
        )
      })
      .catch(fail)
  }
  function route(mount: string, done: (data: Plan) => void, fail: (e: unknown) => void) {
    try {
      worker ??= new Worker(new URL('./robotPlan.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Plan | string>) => {
        if (typeof data === 'string') return fail(data)
        done(data)
      }
      worker.onerror = () => {
        worker?.terminate()
        worker = undefined
        fail('Could not plan the scramble. No moves sent.')
      }
      worker.postMessage({ target: canonical, enabled, mount })
    } catch (e) {
      fail(e)
    }
  }
  function update(event: RobotEvent) {
    if (event.kind === 'linking') {
      busy = event.label
      return
    }
    if (event.kind === 'ready') {
      for (const id of [first, second]) {
        if (addresses[id]) localStorage.setItem('address:' + id, addresses[id])
        else localStorage.removeItem('address:' + id)
      }
      connected = true
      busy = ''
      return
    }
    if (!connected) return
    if (event.kind === 'mounted') {
      if (event.cube !== round.preparing || !plan || undoing) return
      planning = true
      const { request, frame } = event
      routeRequest = request
      const id = generation
      const respond = (data: Plan | null) => {
        if (id !== generation || routeRequest !== request) return
        routeRequest = undefined
        planning = false
        if (selection !== pinned) data = null
        if (data) plan = data
        void robotRoute(key, request, data?.motors ?? null).catch(() => {})
      }
      route(frame, respond, () => respond(null))
      return
    }
    if (event.kind === 'blocked') {
      planning = false
      if (routeRequest !== undefined) {
        worker?.terminate()
        worker = undefined
        routeRequest = undefined
      }
    }
    const result = receive(round, event, plan)
    if (event.kind === 'prepared' && event.cube === round.preparing) {
      const prepared = round.current ? result.round.next : result.round.current
      if (prepared && apply(canonical).some((v, i) => v !== prepared.target[i])) {
        update({
          kind: 'blocked',
          cube: event.cube,
          reason: 'Scramble does not match the sequence. Solve the cube and retry.'
        })
        return
      }
    }
    if (!playing && result.round.current?.turns.length) began = performance.now()
    if (result.finished) {
      const solve = result.finished
      began = null
      clock = 0
      const attempt: Attempt = {
        id: uid(),
        occurredAtMs: Date.now(),
        sequence: sequenceId(assigned[active]!),
        title: 'Robot session · ' + label(active),
        method,
        start: solve.target,
        turns: solve.turns,
        physical: true,
        stage: 0,
        lesson: 0
      }
      assigned = { ...assigned, [active]: undefined }
      times = [...times, attempt]
      save(attempt)
    }
    transition(result.round)
  }
  onMount(() => {
    void find()
    const tick = setInterval(() => {
      if (began !== null) clock = (performance.now() - began) / 1000
    }, 40)
    return () => {
      generation++
      worker?.terminate()
      clearInterval(tick)
      if (scanning) void stopScan().catch(() => {})
      if (busy || connected) void disconnect().catch(() => {})
    }
  })
</script>

{#if background}
  <div class="session-bar">
    <div>
      <b>Robot session</b>
      {#if connected}
        <span>{label(active)} · {playing ? clock.toFixed(2) + ' s' : status(active)}</span>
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
      name={name(robot)}
      {enabled}
      save={saveHealth}
      cancel={() => (health = false)}
    />
  {:else if !connected}
    <section class="setup">
      <div>
        <div class="eyebrow">01 / Pair devices</div>
        <h2>Choose two cubes</h2>
        <p>
          Start with two solved cubes. Seat cube A in the robot and keep cube B out. Check the names
          before connecting.
        </p>
        <label>
          GAN robot
          <select bind:value={robot} disabled={!!busy}>
            <option value="">Choose robot</option>
            {#each robots as d}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </label>
        <div class="health-row">
          <button
            class="link"
            disabled={!name(robot) || !!busy || selection === null}
            onclick={() => (health = true)}
          >
            <Activity size={16} />Robot health
          </button>
          <span>{name(robot) ? profile : 'Choose a robot'}</span>
        </div>
        <label>
          Cube A · in robot
          <select bind:value={first} disabled={!!busy}>
            <option value="">Choose cube A</option>
            {#each cubes as d}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </label>
        <label>
          Cube B · next
          <select bind:value={second} disabled={!!busy}>
            <option value="">Choose cube B</option>
            {#each cubes as d}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </label>
        {#if available}
          <details>
            <summary>Optional Bluetooth addresses</summary>
            {#each slots as slot}
              <label>
                {label(slot)} · {name(identifiers[slot + 1])}
                <input
                  placeholder="AA:BB:CC:DD:EE:FF"
                  disabled={!!busy}
                  bind:value={addresses[identifiers[slot + 1]]}
                />
              </label>
            {/each}
          </details>
        {/if}
        <div class="tools">
          <button
            class="link"
            disabled={!available || !!busy}
            onclick={() => {
              ;[first, second] = [second, first]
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
          onclick={link}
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
        <button class="outline" disabled={!name(robot) || !!busy || !enabled} onclick={wake}>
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
                  <Cube state={state ?? (slot === job ? round.partial : solved)} />
                {/if}
              </div>
              <small class="seed-name">{position.seed}</small>
              <small>{name(identifiers[slot + 1])}</small>
              <strong>{status(slot)}</strong>
            </section>
          {/each}
        </div>
        <div class="under">Yellow up · green front</div>
      </div>
      <article>
        <div class="eyebrow">
          {name(robot)} · {fast ? 'Fast' : 'Paced'} · {profile}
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
          <div class="stats">
            <span>{clock.toFixed(2)} s</span><small>
              {current?.turns.length}
              {current?.turns.length === 1 ? 'turn' : 'turns'}
            </small>
          </div>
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
            Hold yellow up and green front. Follow the highlighted turn.
          </p>
          <div class="eyebrow" role="status">
            {manual.length}
            {manual.length === 1 ? 'turn' : 'turns'} left · Untimed
          </div>
          <div class="tokens" aria-label="Remaining scramble">
            {#each manual as token, i}<span class:current={i === 0}>{token}</span>{/each}
          </div>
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
              <select bind:value={pace}>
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
    <section class="session-results" aria-label="Session times">
      <div class="numbers">
        <div><span>Solves</span><strong>{times.length}</strong></div>
        <div><span>Last</span><strong>{latest ? duration(latest) + ' s' : '—'}</strong></div>
        <div title="Last five solves without the fastest and slowest">
          <span>Ao5</span><strong>{ao5 ? ao5 + ' s' : '—'}</strong>
        </div>
        <div title="Last twelve solves without the fastest and slowest">
          <span>Ao12</span><strong>{ao12 ? ao12 + ' s' : '—'}</strong>
        </div>
      </div>
      {#if latest}
        <div class="times">
          {#each times.slice(-12).reverse() as attempt, i (attempt.id)}
            <button class="outline" onclick={() => review(attempt)} title="Review solve and splits">
              <span>#{times.length - i} · {attempt.title.split(' · ').at(-1)}</span>
              <b>{duration(attempt)} s · {attempt.turns.length} turns</b>
            </button>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
{/if}

<style>
  .health-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 13px;
    margin: -6px 0 22px;
  }
  .setup {
    display: grid;
    grid-template-columns: 1fr 1fr;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 18px;
    overflow: hidden;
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
  select {
    width: 100%;
    padding: 10px;
    color: var(--text);
    background: #0e1521;
    border: 1px solid var(--line);
    border-radius: 8px;
    font: inherit;
  }
  details {
    font-size: 13px;
    color: var(--muted);
    margin: 12px 0;
  }
  .tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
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
  .puzzle small,
  .times span,
  .numbers span {
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .puzzle strong {
    font-size: 13px;
    color: var(--mint);
  }
  .session-results,
  .session-bar {
    margin: 18px 0;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 16px;
    padding: 18px;
  }
  .numbers {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    font-variant-numeric: tabular-nums;
  }
  .numbers div {
    display: grid;
    gap: 4px;
    text-align: center;
  }
  .numbers div + div {
    border-left: 1px solid var(--line);
  }
  .numbers strong {
    font: 600 clamp(16px, 2.5vw, 25px) var(--display);
  }
  .times {
    display: flex;
    overflow: auto;
    gap: 8px;
    margin-top: 16px;
    padding: 4px;
  }
  .times button {
    display: grid;
    text-align: left;
    flex: none;
    gap: 5px;
  }
  .times b {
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
    .board,
    .session-results,
    .session-bar {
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
