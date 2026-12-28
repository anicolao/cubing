# Testing Cubing

Use Playwright stories to establish what a learner can see and do. Use Rust tests for the GAN and MoYu wire protocols, TypeScript tests for puzzle rules and hardware sessions for the radio. A green browser suite alone cannot establish Bluetooth compatibility.

## Run locally

From a clean checkout, enter the Nix development shell. It provides the locked npm modules, offline Cargo sources and the Chromium headless shell matching Playwright. Run the following commands from the repository root.

```sh
nix develop
npm run check
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run build
npm run e2e
```

When updating Playwright, match the Chromium version and revision in `nix/playwright.nix` to `node_modules/playwright-core/browsers.json` and refresh the archive hashes with `nix store prefetch-file`. When updating the shared E2E library, refresh its source archive hash in `nix/node-modules.nix`. Re-enter the shell after changing a lockfile.

The production web build runs in software-rendered Chromium. [Playwright](playwright.config.ts) disables partial rasterization, and the helper parks the pointer outside the controls to avoid hover differences. The browser supplies simulated turns to the same controller used by the desktop app. Exercise the actual controls and verify goals, move counts and saved results. Keep visual checks off a running clock. Use deterministic cases and fixed times, isolated profiles, local fonts, one worker, zero retries and no arbitrary sleeps. Actions and assertions each get 2,000 ms. Readiness, layout and byte verification share a 2,000 ms deadline.

## Write a story

Keep stories in [tests/e2e](tests/e2e/trainer.spec.ts). Give each story a stable ID and declare its ordered steps in [tests/suite.json](tests/suite.json). Use the [step helper](tests/e2e/story.ts) for the action, observable expectation, layout check, PNG and walkthrough caption. The helper owns numbering and filenames. A step should show a decision or result a learner cares about. Include the position before a turn and its effect. Check that no content overflows horizontally.

The pinned [shared E2E library](https://github.com/anicolao/e2e) checks the ordered inventory, PNG SHA-256, byte count and dimensions. Exact bytes are required. A selected story is diagnostic. Run the complete suite before accepting changes.

The [controller story](tests/baselines/darwin-arm64/controller/README.md) supplies GAN turns at the Tauri channel boundary. It verifies that starting practice consumes the gesture, a retry restores the original case, a dropped connection blocks completion and a reload keeps the interrupted attempt separate from completed solves. The [physical story](tests/baselines/darwin-arm64/physical/README.md) uses deterministic scramble generation and a controlled clock. The [physical average tests](tests/e2e/reliability.spec.ts) mix 101 solves with virtual and interrupted attempts, check the averages across pages and rebuild the index. Simulated Bluetooth turns verify that U U′ resumes the next scramble after a solve and in History, while setup and timing keep their normal turn handling. The [narrow layout](tests/baselines/darwin-arm64/phone/README.md) checks a phone-sized viewport.

The [reconnection story](tests/baselines/darwin-arm64/reconnect/README.md) simulates a silent failure, a manual failure, another nearby cube and a cancelled attempt. It checks that each retry needs a fresh advertisement and that cancellation preserves the saved address. The background tests exercise empty scan windows, multiple saved IDs, switching, forgetting and dropped connections during timed practice. The Firebase emulator test reloads before and after confirmation and after explicit sign-out, checking that automatic restore leaves unclaimed solves local.

The [review story](tests/baselines/darwin-arm64/review/README.md) follows Sune with simulated GAN turns. It checks the next move, correction after a mistake, a partial U2, untimed completion and both ways to restart.

The [spaced repetition story](tests/baselines/darwin-arm64/spaced/README.md) uses a controlled screen clock and independent GAN turn timestamps. It runs 20 problems, ignores input during transitions, corrects a mistake, takes a hint, checks recognition and TPS separately, then reopens the review after reload. A disconnect test checks that the same case restarts. The [scheduler tests](tests/spaced.test.ts) cover every algorithm, both half-turn directions, fixed personal targets, single-turn exclusions, invalid attempts, legacy averages, badge isolation and review order across sessions. The editor tests cover all four alignments, saved hints and both listed solutions with the alternate demonstration selected. The OLL test checks all 54 stickers by default, masks unrelated stickers while keeping F2L visible, and verifies that masking stays fixed after the first turn. It solves Line directly from the U2 alignment and verifies the recorded start, recognition time and grade. The badge tests verify all twelve combinations, credit for older masked sessions, progress after projection loss and repeating the original sticker settings from history. The cross-set tests practise ten cases after a larger set, rebuild the history index and check sticker isolation. On a phone, the review test follows grouped misses into a lesson and a standalone trigger. The Firebase suite checks restoration of an assisted trigger on another device. It also verifies that a guest can select a masked session before the countdown and both participants see the same locked mask.

The [algorithm grid story](tests/baselines/darwin-arm64/algorithm-grid/README.md) checks the initial position and visible stickers on each sampled card. It opens a case from the second page, returns to that card, then filters for OLL and starts Line on a phone. The facelet tests author a single-sticker goal, reload it and place a different edge of the same colour. Sune tests check the yellow pattern, legal side-colour variation and F2L preservation. Timed drills compare the saved position against the visible deal. A separate test checks that the course picker uses a custom lesson scramble. The collaboration test checks that a guest can choose a card and the host can return both users to the grid.

The [Fridrich story](tests/baselines/darwin-arm64/fridrich/README.md) opens a numbered insert, selects its reflection, checks a worked route on a phone and follows Cross I through the written D2. [Table tests](tests/fridrich.test.ts) compare the target pieces up to top-layer adjustment, check the published openings and trainer finishes, and verify the last-layer variants. The same table tests compare Alex’s 41 cases to those positions, check mirror groups and cumulative decks, and try every listed solution from all four U angles. The [course browser test](tests/e2e/course.spec.ts) uses three U turns to correct a U deal, verifies recognition time and the recorded start, then switches sets on a phone. It checks free opening turns in playback, jumps to a familiar position mid-solution and checks the combined alternative. The unit tests derive all four intermediate groups from sticker positions and check flexible inserts against the actual goal. See [algorithm sources](data/README.md) before updating fixtures.

The [trigger story](tests/baselines/darwin-arm64/triggers/README.md) repeats a four-turn drill on a simulated cube, checks that it counts once, advances to Line and opens Chameleon on a phone. It also follows OLL 33 through Sledgehammer and opens timed practice for the Y permutation. A controlled clock checks both highlighted U2 inserts, the starting and stopping positions, playback resumption and cancellation when changing lessons. [Trigger tests](tests/triggers.test.ts) verify the case counts and run all six isolated drills and twelve examples through the quarter-turn review logic.

The [phase analysis story](tests/baselines/darwin-arm64/analysis/README.md) checks actual and potential bars for all four Roux phases, expands CMLL and verifies the highlighted corners and the common start for both routes. The [phase tests](tests/phase.test.ts) check focus across CFOP and Roux orientations, cubie identity during moves and partially specified goals. The controller story steps the suggested route in both directions using simulated Bluetooth turns.

The [method story](tests/baselines/darwin-arm64/method/README.md) edits the target net and stage order, checks persistence and selection locking, verifies the split time and jumps to the corresponding cube in replay. The comparison step restricts allowed moves, records a detour and checks bar lengths and colours, the shorter route, estimated saving, focused replay and automatic stop at the phase boundary. A phone test edits and deletes the draft, reopens a saved attempt and checks that consecutive comparisons reuse the same worker. The physical story overrides the detected cross and carries that choice into replay. A phone replay test opens a synthetic Roux recording from History, checks the blue block and CMLL boundaries, verifies that both the cube and suggested moves remain visible, and switches orientations. The [Roux orientation tests](tests/rolled-blocks.test.ts) cover all four middle slice positions in each of the 24 grips, mismatched blocks, true CMLL skips and top adjustments. A browser test replays upside-down blocks and checks the rotated position and move labels on both routes. The puzzle tests check CFOP masks, Roux blocks and corner alignment, zero-turn stages and partial drills. [Optimizer tests](tests/optimizer.test.ts) check a ten-to-six blue cross, directed moves, timing, cache reuse across scrambles, isolation across move sets and top adjustments, interrupted searches and the 13-move Y permutation. They compare short searches with an independent breadth-first traversal of full sticker states.

## Reliability checks

The [orientation story](tests/e2e/reliability.spec.ts) selects white up and green front, follows the white face, reloads during an attempt and replays the partial result. Other tests exercise physical calibration and replay after changing grips. The [grip tests](tests/grip.test.ts) check all 24 orientations and move permutations. The [history tests](tests/reliability.test.ts) verify that interruptions cannot advance results. The large-profile story instruments IndexedDB reads, checks keyset pages and compares resumed statistics with a fresh rebuild after clearing projections. SQLite tests cover inserts during paging, duplicate IDs and claiming older signed-out attempts.

[Course tests](tests/e2e/course.spec.ts) follow one case from Learn through Practice and Train, open Algorithms directly and try temporary turns from a paused editor preview. F2L tests check exact moves and alternative insertions. [Focus tests](tests/focus.test.ts) replay library cases, lesson alternatives and worked routes against randomized backgrounds.

The [Firebase browser suite](tests/firebase/rooms.spec.ts) exercises the following failures against the loopback emulators. The rules suite also denies publication of incomplete times.

- Join a collaboration room with a simulated guest cube. Rotate the preview, try a turn, reset, and complete a library drill with alternating host and guest inputs. Check that the demo behind the dialog stays at its original position.
- Reconnect two offline solvers in either order. Confirm that both attempts survive, the last committed grip wins and removing the local history and preferences yields the same results after replay.
- Edit the same course on both devices. Restart during the conflict and use **Keep both**. Confirm that each device has the original and a private copy, then reverse the order.
- Switch accounts with unsent attempts and grip changes. Verify that only the original account can see and upload them. Check pending algorithm and sequence counts offline and verify the results from another device.
- Interrupt the IndexedDB acknowledgement after Firestore commits. Retry and redeliver the same journal entry. Verify a single event and unchanged revision. A different recording with the same ID must pause backup and leave both copies intact.
- Omit revision 151 from a 201-event stream. Verify that revision 100 remains the checkpoint. Supply the missing event, retry and verify the final revision and grip after restart.

[CI](.github/workflows/check.yml) builds with Nix on Apple Silicon and x86-64 Linux, runs type checks, the desktop package tests, browser stories and the Firebase emulator suites. Both runners compare every screenshot with the approved PNG for their platform. A failed run uploads diagnostics. Approval remains manual. No credentials are required. Deploy changed rules from an authenticated maintainer shell after emulator checks so PRs can use the production backend. See [release verification](BACKEND.md#production-release-verification).

## Reproducible scramble tests

The [position tests](tests/scramble.test.ts) check the v1 fixture, parity, orientation sums, all 54 sticker identities, both directions of half turns and 24 mounts with L disabled. Keep the v1 fixture stable when changing the solver. The physical and robot stories pin the account’s starting ID before entering practice. The [sequence story](tests/baselines/darwin-arm64/sequence/README.md) uses the picker on a phone, reloads after a solve and repeats the same position through History.

The switch tests cover the shared `cubing` default, continuing `club` and `private` independently after reload, clearing the selection, and keeping the next position after replaying an older solve. The robot test switches with two prepared cubes and verifies the identities of both recordings and the next motor job.

Run the Firebase suite below to test two devices resuming the same account’s saved positions, two accounts using the same seed and index, opt-in comparison, fresh-device restore and removal. The rules tests reject other writers and results that disagree with the private event. These tests use simulated cube input and the demo project.

## Review visual changes

1. Run `npm run e2e:candidate` after building. Inspect the generated walkthroughs and PNGs in `.e2e/candidate/`. Compare the cube orientation, emphasis, wording, controls and layout with the accepted stories.
2. Fix unintended differences. For a deliberate change, run `npm run e2e:accept` after review. Check the manifest and README changes in Git. To review a hosted run, download its candidate folder into `.e2e/candidate/` and inspect every image. Use `npm run e2e:accept -- linux-x64` for a reviewed x86-64 Linux candidate from a different host. Run the strict suite on the originating platform after committing the baseline.
3. Run `npm run e2e` independently against the accepted files. Inspect failure artifacts under `test-results/`. Never loosen the comparison or regenerate during verification.

When a hosted browser story fails, CI saves the original failure in `browser-results-<os>` and runs a separate capture for `screenshot-candidates-<os>`. Extract the latter into `.e2e/candidate/` for review. Capturing candidates leaves the job failed and never changes the checked-in baselines.

For this small first suite we keep each environment’s reviewed PNGs alongside its manifest and generated walkthrough, following the Food layout. This keeps review usable without access to a separate release store. Use distinct baselines for macOS and Linux. [Environment selection](tests/environment.mjs) keeps the original macOS 26 captures in `darwin-arm64` and separates macOS 15 in `darwin-arm64-kernel24`. The host renderer changes some edge pixels even with the same pinned Chromium. An unrecorded environment needs a reviewed candidate before it can pass.

## Firebase rules

Run the [rules tests](tests/firebase/rules.test.mjs) and the [two-account stories](tests/firebase/rooms.spec.ts) from the repository root. The Firebase shell pins the CLI, Java and emulator binaries. The application shell supplies the browser. The demo project needs no Google login.

```sh
nix develop -c bash -ec 'VITE_FIREBASE_EMULATORS=true npm run build'
nix develop .#firebase -c firebase emulators:exec --non-interactive \
  --project demo-cubing --only auth,firestore,database \
  'node tests/firebase/seed.mjs && node --test tests/firebase/rules.test.mjs && nix develop -c node_modules/.bin/playwright test -c tests/firebase/playwright.config.ts'
nix develop -c npm run build
```

The algorithm tests cover playthrough of an incorrect scramble, repair by inversion, partial goals, library reuse, private sync and explicit publication. The course test creates a private Petrus copy, publishes it in a Firestore transaction, exercises a shared lesson and checks credit from a separate browser context. The rules tests exercise a full Fridrich copy, a second revision, partial writes, stale drafts, invalid digests, forged ownership and rollback. The local seed refuses any project except demo-cubing on the configured loopback Firestore port. Give a changed system export a new version before seeding. A release test uses an isolated emulator database to check read-only verification, atomic failure on a concurrent write, installation, repeated installation and refusal to overwrite an immutable release. For an interactive preview, start the same emulators with `emulators:start`, then run `GCLOUD_PROJECT=demo-cubing FIRESTORE_EMULATOR_HOST=127.0.0.1:18312 node tests/firebase/seed.mjs` and `VITE_FIREBASE_EMULATORS=true npm run dev -- --host 127.0.0.1` from a development shell.

The build flag enables simulated Google identities on `127.0.0.1` only. The last command restores the ordinary preview build. The rules tests cover private logs, atomic writes, exact email discovery, guest permissions, live updates and cleanup. The browser story imports an offline solve, joins a public room, shares a case and overlapping turns, then finds a watch-only room by email. It signs out and restores the original account on the other device. The method story publishes an imported draft, selects it by ID under a different account and verifies the saved analysis on a fresh profile. The rules tests cover publication immutability, private draft isolation, invalid move sets and ten-stage snapshots with move restrictions. Run the Rust tests for SQLite migration and local account separation.

The [collaboration test](tests/firebase/rooms.spec.ts) uses two signed-in contexts and the [shared GAN simulator](tests/radio.ts). It checks admission, guest Bluetooth turns, host and guest camera control, a mixed-input solve, history, replay, editing on a phone, spaced practice, privacy pauses and revocation. The rules tests also try reading before admission, self-approval, forged input, guest frame writes and access after removal.

When updating Nix, match the JAR names and SHA-256 values in [nix/firebase.nix](nix/firebase.nix) to the pinned CLI’s `lib/emulator/downloadableEmulatorInfo.json`.

### Manual room checks

Use two test accounts and clean application profiles. Confirming backup binds any existing unclaimed solves to the selected account. Production sign-in uses the default browser and real Firebase storage.

1. Run `nix run .` on both machines. Sign in, check each address and confirm backup. Verify a new timed solve reaches **Backed up**.
2. Open a public practice room. Join from the second account. Turn both cubes, change lessons and reset. Verify the same sequence and progress on each screen. Confirm that practice leaves both histories unchanged.
3. Open **By email → Watch only**. Confirm the room is absent from the public list. Find it with the host’s exact address. Check that guest turns have no effect, the host’s timer updates, and opening history hides the solve.
4. Open **Collaborate** and compare the guest code before allowing access. Drag from both devices, select a lesson and open a replay from the host’s history. Check that opening the host’s account dialog hides the trainer and returning restores it. Remove the guest and verify that their own history is unchanged.
5. Disconnect the host from the network. Confirm the room disappears, record a solo solve offline, reconnect and verify it appears only once on another device signed into the same account.

## Check real cubes

Run `npm run tauri dev` on macOS and Linux. Repeat with a Monster Go, GAN iCarry, GAN i3 and original MoYu WeiLong AI. Record OS, cube, firmware and results. Keep a fixed grip. The trainer ignores gyro orientation.

- Deny permission, restore it, choose the right cube with two awake and reconnect after sleep. Check the app reports failures and never attributes a move to a different device.
- With a cube connected in development, reload the webview while keeping the native process running. Check that startup can reconnect to the saved cube. Repeat and select the other cube during discovery. Verify the selected cube alone updates the activity light and moves the virtual puzzle.
- Take the saved cube out of range during connection. Verify startup retries once, then offers a fresh scan. Bring it back, choose **Reconnect**, turn a face and check that the next turn works without restarting the app.
- Test the default yellow up and green front, then white up and green front and a side colour on top. Turn each face once and back. Confirm notation and direction. Turn rapidly, including double turns. Compare to a video for misses and duplicates.
- In **Learn**, turn F twice with a pause between turns. Check for two mint flashes and an F beside the device name while the demo stays still. On the i3, check that gyro traffic lights up blue without changing the last turn or advancing the lesson.
- Leave the physical cube scrambled. Finish a virtual cross, retry and complete a pair. Check that retry restores only the on-screen case. Reopen a saved attempt and step through the recorded moves.
- Open **Practice** on the first cross case. Turn U, then R by mistake. Check that the trainer asks for R′ and keeps F2 highlighted. Undo R and finish with two F′ turns. Check that D2 restarts the case, **Reset to start** works midway through F2 and neither review appears in history.
- Disconnect mid-attempt. Verify the interrupted sequence cannot become a valid result. Reconnect and repeat from a fresh position.
- For physical practice, first connect an unsolved cube and verify the warning. On GAN, solve it and check the warning clears. On MoYu, confirm the solved position as described below. Follow the scramble, solve and compare the saved sequence with the real turns. Check first and last turn times, including rapid final turns.

### Original MoYu WeiLong AI

The [decoder tests](src-tauri/src/moyu.rs) replay a captured white turn and undo alongside synthetic reports. The [MoYu browser test](tests/e2e/reliability.spec.ts) starts at the Tauri channel, completes a physical solve and checks recalibration after automatic reconnect.

1. Close other Bluetooth clients and diagnostic listeners first. A second listener can enable the missing subscriptions and hide a silent connection. Wake the cube, square the layers and choose the `MHC…` device without an address. Wait ten seconds before the first move. The connection should stay open.
2. With white up and green front selected, try F and F′ in Learn. Check the last turn and direction. Try a small movement short of halfway and return to alignment. It should produce no turn. Repeat the six-face and rapid-turn checks above.
3. Verify virtual practice works immediately. Enter Physical with an unsolved cube. Solve it while connected and check the scramble still waits for **Use this position as solved**. Confirm, complete the scramble and solve. Reconnect and verify that a new confirmation is required, even if the cube is already solved.

Record untested combinations as pending. A generated walkthrough covers the browser view. Inspect the native webview separately.

## Test alternating robot practice

`tests/e2e/robot.spec.ts` simulates the Tauri command channel. The [visual story](tests/baselines/darwin-arm64/robot/README.md) checks device order, explicit first scramble, concurrent timer and robot progress, handoff and history. The narrow layout test covers wake, retry and stale events after disconnect. `tests/relay.test.ts` also finishes a solve before the next scramble is ready. Rust tests in `relay.rs` and `robot.rs` cover mount rotations, bad feedback, solved-state checks and motor packets. These tests send no Bluetooth commands.

The 12-solve test navigates to History during preparation, opens analysis during a solve and verifies that live events still advance both cubes. Check the trimmed averages, recent times, direct replay links and absence of a disconnect until explicit exit. The Firebase suite checks the default profile, live sync between different adapter IDs, account isolation and rejection of invalid motors.

The [health walkthrough](tests/baselines/darwin-arm64/robot-health/README.md) saves the working motor set, checks wake after rescan, finishes the seeded scramble by hand and corrects a wrong turn. It verifies that the next cube waits for the first timed turn and that only solve turns reach History. The phone test disables all motors. The planner tests compare labelled sticker permutations for all 32 motor profiles. Rust tests check every mount rotation for each profile with two perpendicular claws.

For a hardware check, close other clients and start the desktop app with a GAN robot and two solved, aligned cubes. **Keep hands clear before wake, scramble, retry and the first turn of each solve.** The robot identifies the mounted cube through turn feedback. It cannot detect an empty gripper before the initial movement.

1. Open **Train → Physical → Robot session**, choose the robot, save the working claws in **Robot health**, select both cubes and seat A. Verify that connecting leaves the motors idle. If only one axis works, mount white up and green front.
2. Request the first scramble. Check that all probes and motor turns use enabled claws. Compare A with the display in the yellow-up, green-front frame once motion stops. If any hand turns remain, follow them and verify the timer stays idle.
3. At **Swap the cubes**, mount solved B. Check that the first solve turn of A starts one timer and one preparation of B. Finish A, complete any hand turns on B and swap again. Open **History** during the session, replay both solves and select **Return to session**. Confirm the connections and time list survive, then end the session. Check the full starting positions, timed turns and selected method.
4. In a fresh session, try an unsolved A. Check that it blocks before motion. Restore it to solved, reseat it and retry explicitly. Check a disconnect while idle ends the session. On exit during preparation, allow the current packet to finish and verify no further packet starts.
5. If a physically solved cube reports a different position, verify all six faces and the selected device. With the cube seated and hands clear, choose **calibrate and scramble**. The next swap back to that cube should accept the same solved position. Calibration is local to that cube and session. The automated tests simulate this mismatch, a turn that invalidates a pending confirmation and a later swap.

Test stalls in simulation only. The native test withholds feedback on scramble turn three and checks that no fourth command is sent. The recovery tests in `src-tauri/src/relay/recovery/tests.rs` distinguish an incomplete turn from a lost acknowledgement, exercise a stalled mount check and interrupt the undo itself. An unknown position must produce zero commands. Both **Undo to solved** and **Already solved** should offer calibration in this case. Changing the turn counter must invalidate that offer. A known partial scramble must still use undo. Browser tests check that the other solve completes, undo waits for confirmation, and either route restarts the same scramble.

For **Fast** with L disabled, check that the mount is paced, each packet has one to four turns and no packet requests motor L. The face in the cube frame can still be L. Verify that a missing readback, stale position or skipped turn blocks the next packet. Test a skip at each offset and confirm that explicit undo follows the verified moves one at a time. The browser test also checks that both slots use the selected mode.

The [simulated motion tests](src-tauri/src/relay/recovery/tests.rs) inject a double at every mount check and every scramble step. At check 4, the command sequence should be `R R' D D' D` before the first scramble move. Verify a single opposite turn, the correct final position in the mounted frame and unchanged scramble progress. Repeat with a batched report and two separate notifications. Both require a full second of quiet after the last report.

A missing or conflicting readback, a reversal, an unexpected face or a stale position must prevent automatic correction. If the inverse doubles, stalls or fails verification, stop without retrying. Simulate a lost acknowledgement both before and after the correction lands, then check that explicit undo reverses only the remaining turns. In Fast mode, test a double at the end of a packet and one before a later turn that prevents single-turn repair. The latter must stop and retain the confirmed sequence for undo.

If a stall occurs on hardware, capture the whole warning before taking any recovery action. [GAN V1](https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/docs/gan-robot.md) uses `0x6F` for one `D` and `0x7F` for `D2`. The optional FFF3 readback describes the last queued command. Compare it with the requested motor turn, the cube’s reports, their timing and the position check. Record the physical result separately. Only try in-place recovery with the mount unchanged, layers aligned, mechanism free and hands clear. Check that **Undo to solved** stops for confirmation before restarting. If the cube is already solved, check the direct restart. Disconnect power before manually clearing a jam.

## Test a GAN robot separately

The [robot example](src-tauri/examples/gan_robot.rs) runs in its own process. It has no app session, database or Firebase connection. The example accepts Monster Go, GAN i3 and iCarry names. It uses the exact selected names and does not read the trainer’s saved health settings. The robot packet format follows [cubing.js](https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/smart-robot/GanRobot.ts).

In `nix develop`, run the offline checks and list nearby devices.

```sh
cargo test --locked --manifest-path src-tauri/Cargo.toml --example gan_robot
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- scan
```

Use the exact advertised names, including any bracketed suffix. The following commands check the robot queue, then request the cube’s current state while connected to both devices. Neither sends motor commands.

```sh
robot='GAN-0123'
cube='GANi3XXX [GANi3abc]'
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- status "$robot"
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- check "$robot" "$cube"
```

**Both commands below move the robot.** Seat the cube in the robot, check that the faces are aligned and keep hands clear. If the cube is asleep, use `wake` to send one R and its inverse to the robot alone, then scan for the cube. Wake mode can check the robot queue only.

```sh
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- wake "$robot"
```

With both devices awake, choose one motor in the robot’s frame (`R`, `F`, `D`, `L` or `B`).

```sh
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- round-trip "$robot" "$cube" R
```

The test requests a quarter turn and its inverse in one command. It checks for two inverse turns in the cube’s own frame, an empty robot queue and a fresh matching cube position and counter. The reported face depends on how the cube was mounted. On failure, check the physical position before retrying. Disconnecting the test cannot cancel moves already sent to the robot.

### Compare single-axis commands

Use the standalone [bench program](src-tauri/examples/gan_robot/bench.rs) with the trainer disconnected from both test devices. **These trials move the robot.** Check alignment and keep everyone clear. Start with one cycle. Every command in a packet uses the same claw. The bench cannot stop the second part of a packet once sent. A mismatch ends the trial without sending another packet, including any planned inverse. Check the physical cube before further motion.

```sh
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- trial "$robot" "$cube" B quiet 1
```

Choose one motor and one mode. The optional final argument bounds the run to one through four cycles. The examples below use B.

| Mode | Commands in each cycle | First robot status read after writing |
| --- | --- | --- |
| `single` | `B`, then a separate `B'` | After the first cube report |
| `quiet` | Same as single | After one second of quiet |
| `paired` | `B B'` in one packet | After the first cube report |
| `quiet-pair` | Same as paired | After one second of quiet |
| `compound` | `B' B2`, then a separate `B B2` | After one second of quiet |
| `cw` or `ccw` | One `B` or `B'` only, leaves the position changed | After one second of quiet |

The last two one-way modes accept one cycle only. The compound mode tests the [cubing.js single-move workaround](https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/smart-robot/GanRobot.ts#L243-L261). Each packet must produce three same-face quarter turns with the first in the requested compensating direction and the last two in the same direction. This experimental encoding is confined to the bench.

Each packet trace shows elapsed host times from before the pre-write busy check. Cube intervals come from the sensor, so the first interval can include time before the test. After feedback settles, compare the robot readback, the number of reported turns, the counter change and the freshly read cube position. `state_match` compares with the observed sequence. `home` compares with the position at trial start, which can be unsolved. The test separately checks the requested sequence. A matching position alone cannot pass a trial with a missing turn.

### Test a scramble and its inverse

Use the same standalone setup. **These commands move multiple claws.** The bench expects the robot motor names to match the cube's native GAN frame. Verify the mount using separate `quiet` trials on B and D. Stop if either reports a different face, there is visible strain, or any layer remains misaligned.

```sh
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- route "$robot" "$cube" switch
```

Select one fixed route at a time. Each route in the table sends a single quarter turn, waits for a second of quiet, then checks the queue, face, direction, counter and position before the next write. The return trip uses the same checks and starts only after the forward sequence passes. A failed check stops the trial and leaves the cube in place.

| Route | Forward sequence | Total quarter turns including return |
| --- | --- | --- |
| `switch` | Four turns alternating B and D | 8 |
| `sides` | Eight turns using all four sides and the base | 16 |
| `scramble` | Twenty turns alternating sides with the base | 40 |
| `no-left` | Twenty turns using R, F, B and D | 40 |
| `session` | Four mount checks followed by a different twenty-turn scramble | 44 |
| `session-readback` | Same packets as `session`, plus a command readback after every turn | 44 |
| `session-delay` | Same packets as `session`, plus 150 ms after each queue check | 44 |

The first four routes also read the robot's last command after each turn. The `session` and `session-delay` routes skip that read during normal motion. Check that the mount sequence restores the initial position, the forward scramble changes it and the final inverse restores it. Keep hands clear until the program finishes and the motors have stopped.

### Test a native left half turn

The standalone `route "$robot" "$cube" l2` probe is for a freely moving, aligned mechanism with the cube’s L face on the left claw. **Do not run on a binding mechanism. Keep everyone clear throughout.** This sends exactly one native L2, with no automatic return or subsequent D turn.

Require two same-direction L reports (`L L` or `L' L'`), an empty queue, readback `L2`, a counter increase of two and a matching fresh position. After the initial quiet interval and queue check, the probe monitors matching reports for another ten seconds for late motion before requesting the position. Any late turn fails the trial. A successful electronic result cannot establish physical alignment. Disconnecting Bluetooth cannot cancel a queued command. Switch off power before inspecting the mechanism.

The separate `route "$robot" "$cube" l2-l` probe sends native L2 followed by L in one packet (`0xA9` followed by padding). **The bench cannot interrupt the packet between moves.** Use the same setup and checks, requiring readback `L2 L`, a counter increase of three and either `L L L` or `L' L' L`. The resulting position should be one L′ from the start. There is no automatic return. Record physical alignment and any strain separately.

For a comparison with the green center (sensor F) at the left claw, use `route "$robot" "$cube" l2-l-green` under the same conditions. The motor packet and required readback stay `L2 L`. Require `F F F` or `F' F' F` from the cube and a net F′. Compare physical alignment with the original orientation.

With orange at L, `route "$robot" "$cube" left-ccw` sends a single L′ (`0xBF`). Require one L′ report and a matching fresh position. The separate `left-ccw-3` route sends three counterclockwise quarter turns in one uninterrupted packet (`0xBB 0xBF` followed by padding). Apply the same precautions and checks. Require exactly `L' L' L'` in both the readback and the cube reports, a counter increase of three and a net L. A single L report fails the trial even though the resulting position is equivalent.

To compare clockwise turns with orange at L, use the same setup and precautions. Run `route "$robot" "$cube" left-cw` for a single L (`0x9F`). Each invocation ends after one write and observation. Check physical alignment between individual trials. Stop on strain or offset and record any realignment between trials. For the separate one-packet comparison, start aligned and use `route "$robot" "$cube" left-cw-3` (`0x99 0x9F` followed by padding). This queues all three turns without an opportunity to intervene. Require three L reports, readback `L L L`, a counter increase of three and a net L′. Neither probe sends a return move.

The isolated `base-cw` route sends one D (`0x6F`) with the same queue, readback, counter, position and ten-second observation checks. Use only with an aligned cube and a free base. It never queues a follow-up L′ or a corrective move. Check the physical result before a separate trial.

The bench-only `left-seven-base` route sends seven L turns followed by D and D′ in a single packet. **There is no opportunity to stop before D.** Use only on a free, aligned mechanism with L and D matching the cube frame and the base known to turn freely after seven L turns. Require exact readback and all nine reports in order, a counter increase of nine, an empty queue and a fresh position one L′ from the start. A lost notification history or a turn count mismatch fails the test. There is no automatic return or retry.

The supervised `repeat-seven` experiment tests a different hypothesis with the same nine-command packet. Each trial requires six L reports followed by D and D′, a counter increase of eight, ten seconds without late turns and an electronic position alternating between L2 and the start. The robot must still read back all nine commands and clear its queue. A matching position alone cannot prove the D pair ran. The bench stops at the first failure. It accepts 1–50 trials, pausing after three and each ten before proceeding. At each pause confirm physical alignment and free movement, then recheck the position and counter. Do not run on a mechanism that binds or use an offset layer as a starting position.

Run `npm test` for the offline [reachability checks](tests/robot-reachability.test.ts). These exercise the trainer’s sticker permutations without connecting to hardware.

### Test full-speed packets

The standalone `burst` route uses the same mount and sequence as `switch`. **The robot executes four turns per packet without pauses. The bench cannot interrupt a packet.** Keep everyone clear through both packets and the verification pause. Only run on a free, aligned mechanism with B and D confirmed in the native cube frame.

```sh
cargo run --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- route "$robot" "$cube" burst
```

Expect `B D B' D'`, then a second of quiet and verification of the complete sequence, four counter increments, robot queue, readback and fresh position. Only then should the bench send `D B D' B'`. Check that the second packet restores the initial position. For each packet, sum the last three cube intervals to compare the first-to-fourth turn time with `switch`. The first interval includes time outside the packet.

The same command accepts `burst-sides`, `burst-scramble` and `burst-no-left` for the corresponding paced sequences. Verify each group before sending the next one. Expect four packets total for `burst-sides` and ten for either complete scramble and return. Use only `burst-no-left` for full scrambles on a robot with an unreliable left claw. Stop on any mismatch and check the physical position before further motion.

Record hardware observations and recommendations in [ROBOT_EXPERIMENTS.md](ROBOT_EXPERIMENTS.md).
