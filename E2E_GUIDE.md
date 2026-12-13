# Testing Cubing

Use Playwright stories to establish what a learner can see and do. Use Rust tests for the GAN wire protocol, TypeScript tests for puzzle rules and hardware sessions for the radio. A green browser suite alone cannot establish Bluetooth compatibility.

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

The [controller story](tests/baselines/darwin-arm64/controller/README.md) supplies GAN turns at the Tauri channel boundary. It verifies that starting practice consumes the gesture, a retry restores the original case, a dropped connection blocks completion and only the saved attempt survives a reload. The [physical story](tests/baselines/darwin-arm64/physical/README.md) uses deterministic scramble generation and a controlled clock. The [narrow layout](tests/baselines/darwin-arm64/phone/README.md) checks a phone-sized viewport.

The [reconnection story](tests/baselines/darwin-arm64/reconnect/README.md) simulates two failed connections, another nearby cube and a cancelled attempt. It checks that each retry needs a fresh advertisement and that cancellation preserves the saved address.

The [review story](tests/baselines/darwin-arm64/review/README.md) follows Sune with simulated GAN turns. It checks the next move, correction after a mistake, a partial U2, untimed completion and both ways to restart.

The [trigger story](tests/baselines/darwin-arm64/triggers/README.md) repeats a four-turn drill on a simulated cube, checks that it counts once, advances to Line and opens Chameleon on a phone. It also follows OLL 33 through Sledgehammer and opens timed practice for the Y permutation. A controlled clock checks both highlighted U2 inserts, the starting and stopping positions, playback resumption and cancellation when changing lessons. [Trigger tests](tests/triggers.test.ts) verify the case counts and run all six isolated drills and twelve examples through the quarter-turn review logic.

The [phase analysis story](tests/baselines/darwin-arm64/analysis/README.md) checks actual and potential bars for all four Roux phases, expands CMLL and verifies the highlighted corners and the common start for both routes. The [phase tests](tests/phase.test.ts) check focus across CFOP and Roux orientations, cubie identity during moves and partially specified goals. The controller story steps the suggested route in both directions using simulated Bluetooth turns.

The [method story](tests/baselines/darwin-arm64/method/README.md) edits the target net and stage order, checks persistence and selection locking, verifies the split time and jumps to the corresponding cube in replay. The comparison step restricts allowed moves, records a detour and checks bar lengths and colours, the shorter route, estimated saving, focused replay and automatic stop at the phase boundary. A phone test edits and deletes the draft, reopens a saved attempt and checks that consecutive comparisons reuse the same worker. The physical story overrides the detected cross and carries that choice into replay. A phone replay test opens a synthetic Roux recording from History, checks the blue block and CMLL boundaries, verifies that both the cube and suggested moves remain visible, and switches orientations. The [Roux orientation tests](tests/rolled-blocks.test.ts) cover all four middle slice positions in each of the 24 grips, mismatched blocks, true CMLL skips and top adjustments. A browser test replays upside-down blocks and checks the rotated position and move labels on both routes. The puzzle tests check CFOP masks, Roux blocks and corner alignment, zero-turn stages and partial drills. [Optimizer tests](tests/optimizer.test.ts) check a ten-to-six blue cross, directed moves, timing, cache reuse across scrambles, isolation across move sets and top adjustments, interrupted searches and the 13-move Y permutation. They compare short searches with an independent breadth-first traversal of full sticker states.

## Review visual changes

1. Run `npm run e2e:candidate` after building. Inspect the generated walkthroughs and PNGs in `.e2e/candidate/`. Compare the cube orientation, emphasis, wording, controls and layout with the accepted stories.
2. Fix unintended differences. For a deliberate change, run `npm run e2e:accept` after review. Check the manifest and README changes in Git.
3. Run `npm run e2e` independently against the accepted files. Inspect failure artifacts under `test-results/`. Never loosen the comparison or regenerate during verification.

For this small first suite we keep each environment’s reviewed PNGs alongside its manifest and generated walkthrough, following the Food layout. This keeps review usable without access to a separate release store. Use distinct baselines for macOS and Linux. An unrecorded environment needs a reviewed candidate before it can pass.

## Firebase rules

Run the [rules tests](tests/firebase/rules.test.mjs) and the [two-account stories](tests/firebase/rooms.spec.ts) from the repository root. The Firebase shell pins the CLI, Java and emulator binaries. The application shell supplies the browser. The demo project needs no Google login.

```sh
nix develop -c bash -ec 'VITE_FIREBASE_EMULATORS=true npm run build'
nix develop .#firebase -c firebase emulators:exec --non-interactive \
  --project demo-cubing --only auth,firestore,database \
  'node --test tests/firebase/rules.test.mjs && nix develop -c node_modules/.bin/playwright test -c tests/firebase/playwright.config.ts'
nix develop -c npm run build
```

The build flag enables simulated Google identities on `127.0.0.1` only. The last command restores the ordinary preview build. The rules tests cover private logs, atomic writes, exact email discovery, guest permissions, live updates and cleanup. The browser story imports an offline solve, joins a public room, shares a case and overlapping turns, then finds a watch-only room by email. It signs out and restores the original account on the other device. The method story publishes an imported draft, selects it by ID under a different account and verifies the saved analysis on a fresh profile. The rules tests cover publication immutability, private draft isolation, invalid move sets and ten-stage snapshots with move restrictions. Run the Rust tests for SQLite migration and local account separation.

When updating Nix, match the JAR names and SHA-256 values in [nix/firebase.nix](nix/firebase.nix) to the pinned CLI’s `lib/emulator/downloadableEmulatorInfo.json`.

### Manual room checks

Use two test accounts and clean application profiles. Confirming backup binds any existing unclaimed solves to the selected account. Production sign-in uses the default browser and real Firebase storage.

1. Run `nix run .` on both machines. Sign in, check each address and confirm backup. Verify a new timed solve reaches **Backed up**.
2. Open a public practice room. Join from the second account. Turn both cubes, change lessons and reset. Verify the same sequence and progress on each screen. Confirm that practice leaves both histories unchanged.
3. Open **By email → Watch only**. Confirm the room is absent from the public list. Find it with the host’s exact address. Check that guest turns have no effect, the host’s timer updates, and opening history hides the solve.
4. Disconnect the host from the network. Confirm the room disappears, record a solo solve offline, reconnect and verify it appears only once on another device signed into the same account.

## Check real cubes

Run `npm run tauri dev` on macOS and Linux. Repeat with a Monster Go, GAN iCarry and GAN i3. Record OS, cube, firmware and results. Keep a fixed grip on all three. This version ignores i3 gyro events.

- Deny permission, restore it, choose the right cube with two awake and reconnect after sleep. Check the app reports failures and never attributes a move to a different device.
- With a cube connected in development, reload the webview while keeping the native process running. Check that startup can reconnect to the saved cube. Repeat and select the other cube during discovery. Verify the selected cube alone updates the activity light and moves the virtual puzzle.
- Take the saved cube out of range during connection. Verify startup retries once, then offers a fresh scan. Bring it back, choose **Reconnect**, turn a face and check that the next turn works without restarting the app.
- With yellow up and green facing you, turn each face once and back. Confirm notation and direction. Turn rapidly, including double turns. Compare to a video for misses and duplicates.
- In **Learn**, turn F twice with a pause between turns. Check for two mint flashes and an F beside the device name while the demo stays still. On the i3, check that gyro traffic lights up blue without changing the last turn or advancing the lesson.
- Leave the physical cube scrambled. Finish a virtual cross, retry and complete a pair. Check that retry restores only the on-screen case. Reopen a saved attempt and step through the recorded moves.
- Open **Review lesson** on the first cross case. Turn U, then R by mistake. Check that the trainer asks for R′ and keeps F2 highlighted. Undo R and finish with two F′ turns. Check that D2 restarts the case, **Reset to start** works midway through F2 and neither review appears in history.
- Disconnect mid-attempt. Verify the interrupted sequence cannot become a valid result. Reconnect and repeat from a fresh position.
- For a physical solve start from solved, follow the scramble, solve and compare the saved sequence with the real turns. Check first and last turn times, including rapid final turns.

Record untested combinations as pending. A generated walkthrough covers the browser view. Inspect the native webview separately.
