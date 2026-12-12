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

## Review visual changes

1. Run `npm run e2e:candidate` after building. Inspect the generated walkthroughs and PNGs in `.e2e/candidate/`. Compare the cube orientation, emphasis, wording, controls and layout with the accepted stories.
2. Fix unintended differences. For a deliberate change, run `npm run e2e:accept` after review. Check the manifest and README changes in Git.
3. Run `npm run e2e` independently against the accepted files. Inspect failure artifacts under `test-results/`. Never loosen the comparison or regenerate during verification.

For this small first suite we keep each environment’s reviewed PNGs alongside its manifest and generated walkthrough, following the Food layout. This keeps review usable without access to a separate release store. Use distinct baselines for macOS and Linux. An unrecorded environment needs a reviewed candidate before it can pass.

## Firebase rules

Run the [backend contract tests](tests/firebase/rules.test.mjs) independently from the desktop suite. This shell pins the Firebase CLI, Java, Node and emulator binaries. It needs no Google login. The tests use the demo project and loopback addresses even if the CLI has an active production account.

```sh
nix develop .#firebase -c firebase emulators:exec --non-interactive \
  --only auth,firestore,database --project demo-cubing \
  "node --test tests/firebase/rules.test.mjs"
```

The Auth emulator supplies mock Google identities and an anonymous identity for denial tests. The tests send ordinary client requests to both database emulators. They check UID isolation, paired head and event writes, immutable history, allowed preferences, removal events, frame order, expiration checks and cleanup. When updating Nix, match the JAR names and SHA-256 values in [nix/firebase.nix](nix/firebase.nix) to the pinned CLI’s `lib/emulator/downloadableEmulatorInfo.json`.

When the [sync client](BACKEND.md) lands, add stories with two isolated profiles. Verify zero Firebase requests before sign-in, import an existing SQLite history twice and compare replays on a second device. Drop the reply after a successful write, restart offline and confirm a single committed attempt after reconnect. Switch accounts with unsent changes. Check that neither the next account nor a signed-out session can see or upload the first account’s records. Simulate delayed live updates and check they cannot change a saved time.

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
