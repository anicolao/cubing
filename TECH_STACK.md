# Technology stack

Use **Tauri 2, Rust and SvelteKit** for an installed app. The first milestone is a complete practice session with a Bluetooth cube on **macOS and Linux**. Pair once, record a physical solve, then use the same cube to retry a position on screen. No account or network connection should be needed.

This document describes the intended architecture. In the first version, Rust handles native BLE, packet ordering, turn timestamps and SQLite. The puzzle model, goal checks and session logic currently run in TypeScript so the desktop and browser tests exercise the same code. Device support still needs to be verified on real hardware.

The initial [GAN adapter](src-tauri/src/gan.rs) implements the Gen 2 move stream with a fixed grip. Its protocol constants and test vector come from [BlueRoux](https://github.com/anicolao/blueroux/blob/main/tests/ganv2.unit.ts). The [GAN Web Bluetooth protocol implementation](https://github.com/afedotov/gan-web-bluetooth/blob/main/src/gan-cube-protocol.ts) also documents the state packet layout. We validate the packet and use its counter for synchronization. Physical mode assumes a solved starting cube. Virtual mode loads a lesson independently of the physical state. A connection loss invalidates the active attempt.

The [MoYu adapter](src-tauri/src/moyu.rs) targets the original WeiLong AI (`MHC`). On service `1000`, it subscribes to turns (`1003`), gyro (`1004`) and read notifications (`1002`) before announcing readiness. A turn-only subscription can succeed silently. Only `1003` packets reach the turn decoder. It uses the signed encoder increments and timestamps described in [tpscube](https://github.com/D0ntPanic/tpscube/blob/master/lib/src/bluetooth/moyu.rs) and the service mapping in [csTimer](https://github.com/cs0x7f/cstimer/blob/master/src/js/hardware/moyucube.js). Each layer has nine increments per quarter turn. Crossing the midpoint emits a turn. A reversal across it emits the inverse. Both adapters share the grip transform and cubie position tracker. MoYu starts with a relative position and a null solved reference. Physical practice requires a new solved reference after each connection. A malformed notification interrupts the attempt, but the stream has no sequence counter for detecting silent loss.

## Components

| Component | Responsibility |
| --- | --- |
| [Tauri 2 and SvelteKit](https://v2.tauri.app/start/frontend/sveltekit/) | Bundle Svelte and TypeScript with `@sveltejs/adapter-static` and client-side rendering. Show connection status, the virtual cube, timer, replay and training controls. |
| Native Bluetooth Low Energy (BLE) | Start with [btleplug](https://github.com/deviceplug/btleplug) in Rust. Use Core Bluetooth on macOS and [BlueZ](https://bluez.readthedocs.io/en/latest/adapter-api/) on Linux. Keep platform and cube-specific details behind separate interfaces. |
| Session engine | Rust orders and timestamps device reports. TypeScript handles the puzzle, timing, replay and stage detection. Web workers run scramble generation and solution search. |
| [Tauri commands and channels](https://v2.tauri.app/develop/calling-frontend/) | Use commands for requests such as connecting a cube or loading a case. Stream ordered updates to Svelte over a channel so animation speed cannot affect recorded times. |
| SQLite | Store attempts locally with their initial state, orientation, mode, moves, timestamps, timing source and completion status. Keep private device preferences separate from shareable records. |
| [Firebase](BACKEND.md) | Use Google sign-in for optional cloud storage. Commit durable solver events to Cloud Firestore. Use Realtime Database for transient Bluetooth activity, public availability, shared practice and watch-only rooms. |

## Dependency hierarchy

The [page](src/routes/+page.svelte) connects features and owns navigation. Each feature owns its state for the lifetime of its screen or session. Pass shared data and callbacks through the page when two features need to cooperate. For example, both practice modes use the same scramble queue and clock implementation, and each running session has its own clock.

| Layer | Responsibility |
| --- | --- |
| Routes | Compose screens, route input and manage dialogs. [Global styles](src/routes/style.css) import the shared rules in cascade order. |
| Feature folders in `src/lib` | `training`, `solves`, `methods`, `pairing`, `robot` and `rooms` each own their views and controllers. |
| Shared UI and accounts | [UI](src/lib/ui) provides the cube, playback, turn controls and timing. [Account](src/lib/account) coordinates authentication, backup, methods, progress and live rooms. |
| Platform and workers | [Platform](src/lib/platform) adapts native commands and device events. [Workers](src/lib/workers) run CPU-intensive jobs off the UI thread. |
| Core TypeScript | The files directly in [src/lib](src/lib) define cube moves, lessons, solve records, search, scoring and other shared logic. They run independently of Svelte and Tauri. |

Import from the same folder or a lower layer. The [architecture test](tests/architecture.test.ts) checks local TypeScript and Svelte dependencies, including type imports and worker entry points, for cycles and layer violations.

On the native side, [main.rs](src-tauri/src/main.rs) registers commands and application state. [Radio](src-tauri/src/radio.rs) owns adapter access and the active connection. [Relay](src-tauri/src/relay.rs) uses it to coordinate two cubes and delegates mounting, motion checks and recovery to [separate modules](src-tauri/src/relay). [SQLite history](src-tauri/src/history.rs) and [sign-in](src-tauri/src/signin.rs) operate independently of Bluetooth.

## Connecting a cube

The first time, show nearby supported cubes and let the user choose one. Remember that choice locally and offer an explicit way to switch or forget it. On subsequent launches, reconnect to the selected cube when it wakes. Distinguish permission denied, Bluetooth off, unsupported model and lost connection so the user knows what to do.

A BLE connection alone does not establish that the app can interpret turns. Each model adapter handles its protocol, subscribes to updates and reports its capabilities. Verify move delivery before showing the cube as ready. Test one model on both operating systems before adding more. Record which firmware versions provide turn counters, device timestamps, orientation or a full state snapshot.

## From a turn to a result

Rust converts each notification into zero or more ordered turns. Keep the device sequence and time when available, plus a local monotonic receipt time. Use a consistent clock per attempt. Mark timing as approximate if the only timestamps come from batched arrivals. Never time a solve from animation frames.

Keep the physical state, the virtual position and the current input mode separate.

| | Physical solve | Virtual controller |
| --- | --- | --- |
| Starting position | Establish the real state from a snapshot or a known solved reference. Guide the scramble and verify the result. | Load a generated case, saved position or shared replay at a chosen move. The physical sticker pattern is irrelevant. |
| Turn handling | Track the actual cube through the scramble, inspection and solve. | Map each new turn to the virtual frame and apply it to the on-screen position. Physical snapshots must never replace it. |
| Timing | Arm after scramble verification. Time from the first solving turn through the turn that solves the cube. | For timed drills, start on the first turn and stop when the selected goal is met, even if the physical cube is scrambled. |
| Retry | Guide the solver back to the target scramble. | Restore the saved virtual position and orientation. Start a fresh input sequence without requiring any physical setup. |

**Orientation.** Show the reference top and front faces. Start with a fixed grip for cubes that report only face turns. Use orientation data for regrips only after validating it for that model. Re-establish the real cube state before switching back to physical solving.

**Controls.** In menus and replay, map turns to actions such as selecting a case, stepping through moves and retrying. Show the active bindings. Once an attempt is armed, interpret every turn as puzzle input. Consume the selection gesture completely before arming, and ignore delayed events from the previous attempt.

**Recovery.** Detect duplicates and gaps using device counters where available. Pause on disconnect. Resume only if move continuity and timing can be verified. Otherwise mark the attempt incomplete, retain its partial replay and offer a retry. A fresh physical snapshot can restore a position but cannot reconstruct missing turns.

## Training and collaboration

Represent Roux and CFOP stages as goals over cube state and allowed orientations. Replay the recorded turns to derive splits, including skips. Save the starting position of any stage as a drill. Keep full-solve records separate from virtual practice results.

The [backend design](BACKEND.md) keeps signed-out practice entirely local. After Google sign-in, SQLite queues existing and new practice records for the solver’s private Firestore log. Replay and statistics use committed events and pending local changes. A separate Realtime Database stream carries short-lived activity. Local Bluetooth timing stays independent of network availability.

Each shared practice room has one virtual cube. Realtime Database transactions order participants’ moves, case changes and resets. A watch-only room sends a snapshot of the host’s live position, timer and turn count. Signed-in solvers can list a room publicly or publish a short-lived exact email lookup in Firestore.

In **Collaborate**, the host runs one trainer session for everyone. Approved guests render the [shared workspace](src/lib/rooms/workspace.ts) using their own layout and cube renderer. Their inputs return to the host through Realtime Database. Only changed view nodes travel back. Collaborative timings include network delay. Account and device management stay on each machine.

For later discussion, share a versioned copy of the initial position, orientation, selected move range and goal. A partner can open it in controller mode and attach their own recorded continuation as a reply. Exclude Bluetooth identifiers and unrelated history. Enforce the chosen audience on posts and embedded attempts.

## First hardware tests

Run these checks on both macOS and Linux with the same cube and firmware. Record the OS version, adapter, missed or duplicated turns and observed delay from turn to display.

1. **Pair and reconnect.** Test first launch, denied permissions, a sleeping cube, app restart and a second nearby cube. Confirm that the app reconnects to the chosen device.
2. **Record a solve.** Follow a guided scramble and solve offline. Check move order, first and last timestamps, stage splits and replay after restarting the app.
3. **Prove state independence.** Start with an arbitrarily scrambled physical cube. Load a virtual cube one clockwise right-face turn from solved. Turn the physical right face counterclockwise. Only the virtual cube needs to be solved. Retry from the same virtual position without resetting the hardware.
4. **Repeat a real drill.** Practise a Roux second-block case and a CFOP first-pair case. Use cube gestures to retry and advance. Verify that the selection gesture never appears in the solution and that a matching move sequence during a solve never triggers a command.
5. **Interrupt the stream.** Disconnect mid-turn, reconnect, and check for gaps or duplicates. Confirm that an uncertain result cannot become a personal best and that a physical state update cannot overwrite the virtual case.

After these checks, extend hardware coverage to Windows, Android phones and tablets, and iPhone and iPad. Validate Bluetooth permissions, reconnect behaviour and app lifecycle on each platform.
