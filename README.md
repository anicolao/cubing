# Cubing

Cubing is an open-source speedcubing trainer for a Bluetooth 3×3×3 cube. The first desktop version teaches **CFOP (Fridrich)** through 24 interactive cases. Practise a case with the physical cube as a controller or time a full physical solve. Completed attempts stay on your device for replay.

## Get started

With Nix and flakes enabled, launch the desktop trainer directly from GitHub.

```sh
nix run github:anicolao/cubing
```

The flake targets Apple Silicon Macs and Linux desktops on x86-64 and ARM64. The first run downloads dependencies and compiles the trainer. On macOS, allow Bluetooth access when prompted. On Linux, run in a graphical session with the host's BlueZ service enabled. Use `nix run --refresh github:anicolao/cubing` to pick up a recent update.

1. Open **Connect cube**, select **Scan for cubes** and turn the cube during the 15-second scan. Select the cube as soon as it appears. The native adapter targets Monster Go, GAN iCarry and GAN i3 with the GAN Gen 2 protocol. The Monster Go connected and sent live turns on macOS. Other models and Linux still need hardware verification. If the advertisement omits the device address, use the optional address field.
2. Hold yellow up and green facing you. Keep this grip even on an i3. The trainer uses face turns and ignores gyro data. The mirrors show hidden stickers in reverse. In the starting view, the left mirror shows Left, the right mirror shows Back and the bottom mirror shows Down. Drag the cube to change the viewing angle.
3. In **Learn**, use U and U′ to step forward and back, L to advance to the next case, B to follow along or R to begin timed virtual practice. After a timed case, R retries and U advances.
4. Without a connected cube, use the on-screen buttons or the U, R, F, D, L and B keys. Hold Shift to reverse a turn.

Watch the light beside the connected cube’s name. It flashes mint for each turn and blue for other incoming data, such as gyro readings. The last turn stays visible even when it has no action in the current mode. For example, F leaves the demo in place in **Learn**. Choose **Follow along** to perform the algorithm yourself. A grey light means the link is quiet.

Cubing looks for your saved cube on startup and retries once if the connection fails. If the cube was asleep, open **Connect cube**, choose **Reconnect** and turn a face during the scan. **Cancel connection** keeps the saved cube and its address. To switch cubes, choose **Scan for cubes**.

On macOS, quit the previous build before launching a different copy of Cubing. If a scan receives no Bluetooth traffic, quit all copies with ⌘Q, reopen one and scan again. The iCarry may appear as `GANicXXX` with its live name in brackets. Select it while it is awake.

Read the [beginner lessons](CFOP.md) or browse the [illustrated walkthrough](tests/baselines/darwin-arm64/learn/README.md). The [E2E guide](E2E_GUIDE.md) explains the shared testing library, screenshot review and hardware checks.

## Develop with Nix

From a fresh checkout, run the following commands.

```sh
nix develop
npm run tauri dev
```

The shell provides Node, Rust, the Tauri CLI, native libraries, Chromium and the dependencies pinned by both lockfiles. It links packages from the Nix store into `node_modules`. If you have an existing npm installation in this checkout, move `node_modules` aside before entering the shell. Skip `npm ci` and browser installation in the shell.

Use `nix run .` for the local release build or `nix build` to keep it under `result`. Run `nix flake check` to build and test the package. See the [testing guide](E2E_GUIDE.md) for browser and hardware tests. The browser preview (`npm run dev`) supports keyboard and on-screen turns. Bluetooth runs in the desktop app.

## Two ways to use the same cube

**Physical solves.** Start with the real cube solved. Select **Practice → Physical** and follow the scramble. The app tracks your turns from that solved reference and displays corrections. Timing begins with the first solving turn after setup and ends when the tracked state is solved. Use **History** to replay the attempt.

**Virtual controller mode.** Pick a case and look at the on-screen cube. Your physical cube can start in any state. Its turns drive the virtual cube, whose colours and position can be completely different. Retry instantly or advance to the next case without undoing moves or scrambling the physical cube.

For an untimed walkthrough, choose **Practice → Review lesson** or **Learn → Follow along**. Turn your cube to match the highlighted move. The trainer tracks your progress and shows how to undo a mistake. Turn the bottom face twice in the same direction (D2) or select **Reset to start** to repeat the case. Reviews stay out of solve history.

## Learn CFOP triggers

Open **Learn → Triggers**. Each lesson starts with a short sequence to practise as one gesture. Choose **Follow along** and turn your Bluetooth cube in any starting state. Once you can repeat the sequence smoothly, open the two examples to see it inside full algorithms.

In a demonstration, **Play trigger** jumps to the position just before the highlighted moves and stops after the last one. The cube’s play button continues the algorithm. Use **Timed practice** on a course example to record the original case. Sledgehammer also includes an untimed bonus algorithm, OLL 33. The trigger checkmarks count distinct sequences completed in **Follow along** during this session.

With a connected cube, B starts **Follow along**. R also starts it for an isolated trigger or bonus algorithm and starts timed practice for a course example. L advances during a demonstration or after you complete a sequence. D2 restarts a review.

See the [trigger lessons](CFOP.md#learn-six-triggers) and [illustrated walkthrough](tests/baselines/darwin-arm64/triggers/README.md).

## Choose a method and review splits

In **Practice**, open **Method · CFOP** before starting a timed solve. Choose **CFOP**, **Roux**, a private draft or a community method. Select **Use for practice**. The first timed turn locks the choice for this attempt. The method controls analysis for both physical solves and virtual drills. Virtual drills still use the selected CFOP lesson’s starting position and goal.

**Build your own method.** Choose **New method** or **Duplicate**. Name the method and its ordered stages. Click stickers on the unfolded cube to mark which ones must match their centres. Grey stickers can be any colour. Each stage describes its whole target, so include any pieces from earlier stages you want to preserve. New stages inherit the previous target. Use the arrows to reorder them. The last stage always requires a solved cube.

For example, duplicate CFOP and add a **Yellow cross** stage. Apply the **Yellow cross** preset, then move the stage above OLL. Save it and solve a last-layer drill. You can now see how much time you spent orienting the edges before the corners. [See the editor walkthrough](tests/baselines/darwin-arm64/method/README.md).

**Read a split.** The trainer checks the initial position and each recorded quarter turn in order. Each stage ends at its first match after the preceding stage. **Allow a U adjustment** also accepts a position that would match after turning the top face. This option leaves the recording unchanged. Physical solves detect the orientation from the first completed target.

- For a standard CFOP opening, **Cross colour** shows the first completed cross.
- For a standard Roux opening, **First block · side / bottom** shows the face with the solid 2×3 block and the bottom centre. For example, **Blue / White** means blue on the side and white underneath. The second block and CMLL keep those block colours even if the middle slice has turned. If the blocks point sideways or up, replay turns the cube so the blocks sit underneath the corners. **Rotated view** identifies the centre colours now on top and on the left. Both move lists follow that view. The recording stays unchanged.

If another target formed incidentally, choose the intended colours in the split table. This also works on existing solves in **History**. Virtual lessons keep their original orientation. Move notation always uses yellow up and green front.

- **At start** means the starting position already met the target. **Skipped** means the preceding stage finished it on the same turn.
- **Partial** means a drill ended while working on a stage. **Not reached** means there were no turns left to begin the next stage.
- Time runs from the first timed turn or the last split. TPS counts quarter turns per second. Zero-duration splits show a dash for TPS.

Choose **Review splits** or open a solve in **History**. **Moves by phase** groups the recorded turns by stage. Tap a turn to jump there in the full replay, or use the skip icon to see the end of a phase. **Analyse as** lets you try another method without changing the recording. Older solves open with CFOP as a starting point.

**Compare moves.** Expand a phase or select a bar in **Phase times**. The mint bar shows your actual time. The purple bar estimates how long the suggested route would take at your pace. Both use the same scale. The worker searches completed phases automatically. After practice, **Compare** opens the selected phase directly.

Play **Yours** or **Suggested** from the same recorded starting cube. Tap a move to jump ahead, use the arrow keys or turn U / U′ on a paired cube. Playback stops at the phase boundary. **Focus pieces** keeps the relevant cubies and centres in colour on the cube and in its mirrors. For example, CMLL highlights the four remaining corners while the completed blocks stay grey. Toggle it off to check the other pieces. **Full solve** restores the whole recording.

Each suggested route only needs to reach that phase’s target. A blue cross needs the four correctly placed and oriented blue edges. Everything else can change, so savings across phases don’t necessarily add up.

In the method editor, set **Allowed moves into this stage** separately for each target. For example, choose **R U** to allow both directions and half turns on those two faces. Toggle individual moves to refine the set. Built-in and older methods allow all 18 outer face turns. Your recording keeps every turn, and the comparison flags moves outside your set.

The shortest sequence counts a half turn as one move. The split table still counts both Bluetooth quarter turns. The estimate uses your recent recorded turn intervals, including the transition from the preceding split. Fewer moves can take longer. The trainer ranks a selection of tied shortest solutions by estimated time. It reuses search tables across comparisons, so a second comparison with the same target and allowed moves can be faster. If the search reaches its limit, you’ll see how many moves it ruled out. For long stages like F2L, try adding a target after each pair to compare smaller decisions.

**Publish a method.** After Google sign-in, open a saved draft and choose **Publish → Confirm publication**. All signed-in solvers can browse the community list, search loaded methods by name or use **Find by ID** with a shared ID. **Copy ID** identifies that exact version. Publications are permanent. Edit the private draft and publish again for a new ID. Publishing shares the definition and Firebase author ID. Solve history stays private.

## Back up and practise together

Choose **Sign in → Sign in with Google**, continue in your browser and return to Cubing. Check the email and local solve count before choosing **Back up and continue**. This attaches your local solves and method drafts to that account and restores its private history. Sign-in lasts until you sign out or quit. Signed-out practice stays on this device in a separate profile.

Open **Rooms** and choose how others can find you. **By email** lets signed-in users enter your exact Google email under **Find room**. **Public** lists your room for all signed-in users. Use a name you are comfortable sharing. Anyone signed in who knows an unlisted room’s address or room ID can join.

- **Shared practice** gives everyone control of one untimed virtual cube. Take turns on your Bluetooth cubes, select a lesson, switch between **Follow along** and **Free practice**, or reset for everyone. Camera angles are personal.
- **Watch only** lets guests follow your cube, timer and turn count as you practise or solve. You keep control. Opening history or replay pauses sharing.

Select **Open room** to start and **End room** to close it for everyone. Guests choose a public room or enter the host’s email and select **Find room**. Choose **Leave room** to return to solo practice.

See [Firebase storage and privacy](BACKEND.md) and the [emulator tests](E2E_GUIDE.md#firebase-rules).

## Longer-term goals

The [vision](VISION.md) and [technology stack](TECH_STACK.md) describe the broader project. Roux lessons, competitive play and the discussion board are planned.

For example, suppose you hesitate during a Roux second block. Step back through the recorded solve to just before the pause. Open that position in controller mode, try three insertions and share the one you like. A friend can open your post and try a fourth with their own cube.

- **Keep the cube in hand.** Remember a paired cube and reconnect when it wakes. Between attempts, use cube gestures to choose a drill, repeat a case or step through a replay. During an attempt, every turn counts as a move.
- **Track full solves.** Keep scrambles, times, penalties, notes and personal bests across sessions. Show rolling averages of 5 and 12, with clear handling of +2 penalties and did-not-finish results.
- **Train a specific skill.** Choose a stage, filter cases, try a solution before revealing alternatives and save difficult cases for another session. Keep drill results separate from full-solve records.
- **Review progress.** Compare stage times across sessions. Jump from a long pause to the exact position that preceded it. Flag incomplete recordings so missing moves cannot silently distort the results.
- **Practise together.** Share a set of scrambles with a group, compare independent attempts and annotate a particular move. Let a partner turn a suggested solution into a drill.
- **Build a searchable discussion board.** Organize threads by method, stage and topic. Embed playable positions and reconstructions in posts and replies so readers can try the advice. Give members reporting tools and moderators the ability to manage threads.

## Training by method

| Method | Skills to practise | Example drill |
| --- | --- | --- |
| Roux | First and second blocks, last-layer corners (CMLL), last six edges (LSE) | Compare first blocks from different orientations, then try each opening through the first pair of the second block. |
| CFOP | Cross, first two layers (F2L), orientation (OLL) and permutation (PLL) of the last layer | Plan the cross and track the first F2L pair during inspection. Replay the transition and try a different pair. |

Both methods should support untimed exploration, timed repetitions and full solves. A solver learning a new case should be able to hide the answer, vary the setup and revisit it later in a mixed set.

## Across devices

Test pairing, timing and controller mode on macOS and Linux desktops and laptops first. Extend the same experience to Windows, tablets and phones. Core practice should work offline without an account. Offer optional sync and data export, keep history private by default and let the solver choose exactly what to share.

## Projects we studied

| Project | What informed these goals |
| --- | --- |
| [TPS Cube](https://github.com/D0ntPanic/tpscube) | Its [Bluetooth layer](https://github.com/D0ntPanic/tpscube/blob/master/lib/src/bluetooth.rs) separates cube models behind a common interface. Its [CFOP analysis](https://github.com/D0ntPanic/tpscube/blob/master/lib/src/analysis/cfop.rs) tracks individual F2L pairs and two-look last-layer solves. |
| [BlueRoux](https://github.com/anicolao/blueroux) | Its [pairing code](https://github.com/anicolao/blueroux/blob/main/src/lib/bluetooth/pair.ts) looks for previously connected cubes. Its [reconstruction code](https://github.com/anicolao/blueroux/blob/main/src/lib/components/MethodReconstruction.ts) checks moves against configurable stage goals and orientations. |
| [Onionhoney’s Roux Trainers](https://github.com/onionhoney/roux-trainers) | Filters for piece positions, alternative block solutions and the option to finish a second-block pair before CMLL make it possible to practise recognition in context. |
| [Tao Yu’s Alg Trainer](https://github.com/tao-yu/Alg-Trainer) | Case subsets, custom algorithm lists and scrambles that conceal the answer are useful models for recognition drills. |
| [CubeDesk](https://github.com/kash/cubedesk) | Its timer, algorithm trainer and head-to-head races show how solo practice and shared sessions can fit in one app. |

## License

Cubing is licensed under the [GNU General Public License, version 3 (GPLv3)](LICENSE).
