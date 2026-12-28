# Cubing

Cubing is an open-source speedcubing trainer for a Bluetooth 3×3×3 cube. The first desktop version teaches **CFOP (Fridrich)** through 74 interactive lessons. Practise a case with the physical cube as a controller or time a full physical solve. Completed attempts stay on your device for replay.

## Choose a mode

- **Learn** shows the demonstration and coaching for a case.
- **Practice** guides you through that case without a timer. Follow the highlighted moves or reset to try again.
- **Train** times a virtual case or a physical solve. Choose **Spaced** for a review set.
- **Algorithms** opens the searchable starting-position grid directly. Closing it returns you to your previous screen.
- **History** lets you replay a recording or inspect its splits.

## Courses

Open **Learn → Courses** to switch between CFOP essentials, Alex’s F2L, Roux and Petrus. Choose **New course** to start from a method or **Copy** to adapt an existing course. Add chapters, record algorithms on a connected cube, set completion rules and choose the cards for spaced practice. Save and open the draft to try it.

Open **Case library** to browse the current course by starting position. Filter by chapter or search by case name, group or moves, including alternative solutions. Each card shows your preferred solution. Select a card to open the lesson.

**Algorithms** and every course editor use the same library. It includes system algorithms, your private algorithms, community publications and solutions from your available courses, including drafts. Choose a course under **Algorithm source** to see its solutions. Identical moves share a card. Open it to choose a use, play or practise it, then choose **Back to grid** to resume browsing.

Both libraries open in **Grid** view. Hover over a card to watch the moves or choose **List** for a compact view.

In the course editor, select **Method → Add algorithm to this stage** or **Lessons → Choose algorithm**. Use **Fits goal only** to check candidates against the case.

In masked lessons, Cross highlights the four white edges and centres. F2L adds the current pair. OLL highlights only the U stickers needed for recognition, four edges for the first look and all eight stickers for the second. Scrambled practice varies the side colours while keeping F2L intact.

In **Edit mask**, switch between **Cubies** and **Facelets**. New lessons use **Selected facelets** as the solve goal. Pick a separate stage goal when you want to hide pieces that must still be solved. In the algorithm library, **Any solution** checks the target colours and **Exact moves** rehearses the sequence. See the [mask guide](COURSE_DESIGN.md#practise-with-a-facelet-mask) for scrambled, masked and original views.

Open **Learn → Notation** to see where a lesson starts. In the editor, play the scramble from solved and the solution from the lesson start. Pause at any move and turn your cube or select **Try moves**. **Undo turn** backs up one turn. **Reset preview** returns to the paused position. Only explicit recording changes the move fields. For a partial solve like a cross, choose that stage as the goal. The [worked example](COURSE_DESIGN.md#try-a-case) shows how to diagnose a solution that leaves the top layer turned.

Drafts work offline. Google sign-in enables private sync and publishing. Choose **Publish → Publish release** on a synced draft to share an immutable version with signed-in solvers. See the [course design](COURSE_DESIGN.md) for the first version’s capabilities, storage and limits, and the [emulator guide](E2E_GUIDE.md#firebase-rules) to try publishing locally.

## Get started

With Nix and flakes enabled, launch the desktop trainer directly from GitHub.

```sh
nix run github:anicolao/cubing
```

The flake targets Apple Silicon Macs and Linux desktops on x86-64 and ARM64. The first run downloads dependencies and compiles the trainer. On macOS, allow Bluetooth access when prompted. On Linux, run in a graphical session with the host's BlueZ service enabled. Use `nix run --refresh github:anicolao/cubing` to pick up a recent update.

1. Open **Connect cube**, select **Scan for cubes** and turn the cube during the 15-second scan. For Monster Go, GAN iCarry or GAN i3 (GAN Gen 2), use the optional Bluetooth address field if the advertisement omits the address. For the original **MoYu WeiLong AI**, finish the wake-up turn, align the layers and choose **MoYu · MHC…**. Leave the address blank. MoYu support is experimental. Check the last turn beside the cube name after pairing.
2. Open **Connect cube → Cube orientation** and choose your **Up (U)** and **Front (F)** centre colours. Yellow up and green front are the defaults. Use the same grip on an i3. The trainer uses face turns and ignores gyro data. The mirrors show hidden stickers in reverse. In the starting view, the left mirror shows Left, the right mirror shows Back and the bottom mirror shows Down. Drag the cube to change the viewing angle.
3. In **Learn**, use U and U′ to step forward and back, L to advance to the next case, B to follow along or R to begin timed virtual practice. After a timed case, R retries and U advances.
4. Without a connected cube, use the on-screen buttons or the U, R, F, D, L and B keys. Hold Shift to reverse a turn.

Watch the light beside the connected cube’s name. It flashes mint for each turn and blue for other incoming data, such as gyro readings. The last turn stays visible even when it has no action in the current mode. For example, F leaves the demo in place in **Learn**. Choose **Practice** to perform the algorithm yourself. A grey light means the link is quiet.

When no cube is connected, the desktop app scans quietly in the background. Wake a previously paired cube by turning a face. Cubing recognizes saved Bluetooth IDs and reconnects automatically, including after a dropped connection. The previous version remembered only your most recent cube. Pair any others once to add them to the list.

Open the Bluetooth pill and choose **Switch cube** to keep the current pairing and select another cube. **Disconnect and forget** removes that cube and its saved address. The pairing dialog and robot sessions take priority over background scanning. A lost connection interrupts a timed attempt. Reset the attempt after reconnecting.

### Orientation and interrupted attempts

Open the Bluetooth button, even with no cube connected. Choose Up first. Front offers the four adjacent colours. The setting saves immediately for this profile and syncs across signed-in devices. While an attempt is underway, its grip stays fixed. Dragging the cube changes only the camera. [See the walkthrough](tests/baselines/darwin-arm64/orientation/README.md).

In controller mode a lesson keeps its move sequence, with the colours and cues adjusted to your grip. White up and green front puts red on your right and the basic cross on yellow underneath. In physical mode the scramble and moves are shown in your grip so that a shared sequence still produces identical stickers. The robot's mounting instructions stay independent.

A connected GAN cube reports its position when it connects. The trainer tracks subsequent turns against that position. If the reading disagrees with a solved start, solve the cube first. If each of the six faces is already one solid colour, choose **Use this position as solved**. This changes only the current connection's reference. After lost turns, reconnect and check the cube again.

The original MoYu WeiLong AI adapter tracks turns from the moment you connect. You can start a virtual lesson or spaced practice with the cube in any position. For **Train → Physical**, solve the cube and choose **Use this position as solved** once per connection. If you see missed turns, realign the layers and reconnect. The adapter cannot recover missing movements. Robot sessions still require two GAN Gen 2 cubes.

Open **History → Interrupted attempts** to replay the turns captured before a disconnect, reset or app restart. These recordings stay out of completed results, lesson credit, shared times and spaced statistics. Setup turns remain untimed. An interrupted solve does not advance the sequence. **New scramble** deliberately skips ahead. After signing in, open **Rooms** for backup status and **Retry backup** when waiting or paused.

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

**Physical solves.** Start with the real cube solved. Select **Train → Physical** and follow the scramble. The app tracks your turns from that solved reference and displays corrections. Timing begins with the first solving turn after setup and ends when the tracked state is solved. Use **History** to replay the attempt. After a solve or in History, turn the top layer **U U′** to start the next scramble in your sequence. During setup and timing these turns count as normal cube moves.

Physical practice and History show **Ao5**, **Ao12** and **Ao100** across sessions and sequences. They include completed physical solves with or without the robot. Virtual drills and interrupted attempts stay out. Ao5 and Ao12 drop the fastest and slowest time. Ao100 drops the five fastest and five slowest. A dash means you haven't completed enough solves yet.

**Virtual controller mode.** Pick a case and look at the on-screen cube. Your physical cube can start in any state. Its turns drive the virtual cube, whose colours and position can be completely different. Retry instantly or advance to the next case without undoing moves or scrambling the physical cube.

Open **Learn → F2L** for the four introductory drills, all 24 solutions from [Fridrich’s table](https://ws2.binghamton.edu/fridrich/Mike/middle.html), 19 mirrors and seven worked routes. Use the lesson selector to jump to a case. In **Worked solves**, play any block separately or practise all four pairs from the same starting cross. See [the F2L guide](CFOP.md#2-solve-the-first-two-layers-in-pairs).

For an untimed walkthrough, choose **Practice** or select **Practice with guidance** from a lesson. Turn your cube to match the highlighted move. The trainer tracks your progress and shows how to undo a mistake. Turn the bottom face twice in the same direction (D2) or select **Reset to start** to repeat the case. When D2 is the highlighted move, it counts towards the solution. Reviews stay out of solve history.

## Solve the same scrambles

Everyone starts on **cubing** at **#1**. If no sequence is selected, the app opens **cubing** at your saved number. A previously selected sequence stays selected on that device.

Open **Train → Physical → Sequence**. Select a saved sequence to resume, or type a name such as `club` to start another one. Each name has its own next scramble. Switch back to `cubing` to pick up where you left off. To practise with a friend, use the same name and starting number. Neither person needs an account or a network connection to generate the positions.

- Follow the displayed turns in your chosen grip. For a half turn such as R2, turn the face twice in either direction.
- Completing a solve or choosing **New scramble** advances your place. Leaving an unfinished scramble keeps it available. You can deliberately repeat an older scramble without moving your saved place backward. Progress stays on this device when signed out and syncs privately when signed in.
- In a robot session, **Sequence** changes the next unplanned scramble. The active cube, queued cube and retries retain their original positions.
- In **History**, select a solve and open **Compare results** to see your other attempts, repeat the scramble or continue from the following number. [Phone walkthrough](tests/baselines/darwin-arm64/sequence/README.md).
- Sign in with Google and choose **Share result** to post one time per scramble under a chosen alias. Signed-in solvers with the seed can compare times, turn counts and time differences. Use **Unshare result** to remove your entry. Sharing leaves your move history and email private. A memorable seed may be easy to guess.

The [generator](src/lib/scramble.ts) samples legal random 3×3 positions, excluding solved and single-move positions. It solves the target in two phases, reverses the solution and verifies all 54 labelled stickers. The scramble length varies. The app keeps lucky crosses and skips in the sequence. Official competitions require an approved scramble program.

## Train with spaced repetition

Open **Learn → Courses → Alex's F2L** to load version 8. On startup, a newer bundled system course replaces an older installed version. Private copies stay separate. Start with **Right Join** `R U R'` and **Front Join** `F' U' F` to bring separate pieces together. **Right Insert** `R U' R'` and **Front Insert** `F' U F` put an already joined pair in its slot.

The next four chapters group the 29 intermediate positions by what you see. With both pieces on top, check whether they are beside each other (8 cases) or apart (10). Otherwise, look for the corner (6) or edge (5) in the slot. Learn mirrors together. **m** marks a reflected Fridrich case. Cases 2, 5 and 7 each have one card with mirrored alternatives.

In **Apart on top**, cases 21 and 21m each have four solutions under **Compare routes**. Choose a route for practice, play it through, or tap a move or trigger to see it on the cube. The mixed solution takes six counted moves. The single-grip solutions take seven. For **Join first**, start with a free U2 from the written setup, then play `R U R' U R U' R'` for 21m or `F' U' F U' F' U F` for 21. Skip the opening U2 if the trainer has already dealt that angle.

In **Corner in slot**, find the edge directly above the white sticker. For case 10, repeat Front Join with a U between the triggers. For 10m, repeat Right Join with a U′ between them. Compare these with the shorter mixed route and the two-U2 alternative. Only the opening alignment is free.

In 9m, play **Right U2** then **Front U2** as a single six-move sequence, `R U2 R' F' U2 F`. Reverse the order for 9, `F' U2 F R U2 R'`. Go directly from one trigger to the next. Learn, the algorithm library and Spaced share the same solution list. You can play or practise every answer in Learn and edit the alternatives in a course copy.

Every F/U solution also has a **y′** demonstration. Rotate your Bluetooth cube so the front moves to the right, play R/U at the back right, then return to your usual grip. The two demonstrations share one graded answer. For cases with many choices, open **Compare routes → Picks**. Compare a short insert finish with a one-grip solution. **Try for speed** suggests a longer R/U alternative with fewer half turns. Time both to find out which works best for you. Choose **All** for the full list or filter by grip.

Spaced accepts listed solutions within two face turns of the shortest solution across all six faces. A route using only R and U gets one more turn. Half turns count once in either direction. Only the opening U alignment is free. The limit applies to the whole case, including any alignment at an intermediate checkpoint.

Longer demonstrations remain available for guided practice and carry a **Too long for Spaced** label. In 15m, compare the seven-move R/U default with the eight-move Right Join finish and a nine-move R/U alternative. In 5, three Joins take eleven moves. The default `R2 U R2 U R2 U2 R2` takes seven.

Choose **Spaced repetition** from either lesson in a pair. The selected set includes that group and every earlier group. **01 · Joins** has two cases, **02 · Inserts** has four and **22 · Four half turns** has all 41. Use **Algorithm set** to switch groups. Each case remembers recent practice across all sets that contain it, even when you return to a smaller set. Each set keeps its own reports and badges.

In **CFOP essentials**, open **Train → Spaced** and choose Basic cross, Basic F2L, 2-look OLL, 2-look PLL, Triggers or Full F2L. **Full F2L** trains 41 distinct pair positions. The basic set keeps its original four cases and progress. Each session presents 20 virtual problems. With a connected cube, turn U to change sets, F to cycle grading modes and R to start. Keep yellow on top and green in front. The physical cube can be in any state.

### Choose how to grade the session

Start with **Correctness** and choose a sticker badge. Earn it to unlock timed practice for that set and sticker choice. **Review goals** lets you accept or edit suggested targets based on up to five recent perfect Correctness sessions. Each set remembers your last grading mode. In every mode, a hint or an unlisted solution counts as a miss.

| Mode | What counts on a correct solve |
| --- | --- |
| Correctness only | Take as long as you like. Timing helps select cases without affecting your grade. |
| Recognition only | Make the first turn within your personal time limit. Finish at your own speed. |
| Execution only | Study the case as long as you like. Reach your turns per second (TPS) goal. |
| Combined | Meet both targets on the same attempt. |

Each set has 12 badges, three sticker choices for each grading mode. A **perfect session** means finishing every problem with no misses and no slow grades. The grey badge turns gold after five perfect sessions with that combination of grading and stickers. Perfect sessions need not be consecutive. Earlier sessions without sticker settings count toward **Full colour**. Previous **Masked + shuffled** sessions count toward **Masked**. Partial sessions still inform scheduling. They never earn badge credit.

Change **Perfect sessions per badge** on the start screen to set your own goal for that set (1–100). The new goal applies to your existing progress. Course authors can set the default alongside **Problems** and **Countdown** in **Review sets**. A full session is 20 problems unless the course specifies another length. **Train again** repeats the reviewed grading and sticker choices. Use **Choose set** to change either. Confirming new speed targets restarts the three timed counters for that sticker choice. Prior challenges and Correctness progress stay available.

### Practise and review

Choose one of three sticker badges. The choice stays fixed from the first countdown through the last problem, including restarts.

| Badge | Unrelated stickers | Background |
| --- | --- | --- |
| Masked | Grey | As authored |
| Full colour | Visible | As authored |
| Shuffled | Visible | Randomized for each deal |

Masking keeps the recognition pattern, centres and stickers required by the goal visible. Both OLL looks keep the first two layers in colour. Shuffling preserves the case and its solutions. The summary combines all three choices. Each choice has its own practice schedule and targets.

Wait for the three-second countdown. Recognize the case from the cube and perform any solution listed for that lesson. After **Solved!**, the next countdown starts automatically. Turns during a countdown or celebration are ignored. A disconnect pauses the current problem. Reconnect and turn R to restart it.

- **Recognition** measures the time from the reveal to the first turn. **Execution** divides quarter-turn intervals by seconds from first algorithm turn to last, excluding free-face alignment. Single-turn solutions contribute no TPS sample. A speed badge needs at least one measurable solution per round.
- **Listed solutions** all count, including the primary algorithm when you prefer an alternative. Full F2L accepts either 5a or 5b for case 5 and either 14a or 14b for case 14. Either direction works for a half turn.
- **Free face** varies the starting alignment in timed drills and spaced repetition. For Alex’s F2L and OLL, the trainer adds no turn, U, U2 or U′ after setup. In Spaced you can turn U as often as you like to find the angle. The net adjustment must fit a listed solution. Alex’s F2L accepts a solving U, U′ or U2 within the final three-move insert. For example, case 11 dealt with U2 accepts `R U2 R'`. Extra turns or corrections after the opening count as mistakes. Hints and replays reflect the actual starting position.
- **Wrong moves** means an unlisted sequence, even if it reaches the goal. Undoing a mistake helps finish the problem but still counts as a miss. **Hint** guides you through the moves and marks the attempt as assisted, which also counts as a failure.
- Only correct unaided solutions contribute recognition and TPS. **Session review** shows arithmetic means. **All sessions** gives each new valid sample 20% weight after the first.

The [scheduler](SPACED_REPETITION_REDESIGN.md) mixes difficult cases with new material and retention checks. During Correctness it looks first for actual misses, then hesitation, then slow execution. Check your badge summary for coverage and recall after a day or more.

Under **Cases to revisit**, select **Learn** to reopen a missed lesson or trigger. The list starts with the most frequently missed case in this session. Expand a problem in **Session review** to see your turns, the matched solution (or the suggested one for a miss). **All sessions** shows per-case averages and failure counts. Reopen completed or partial sessions from **Past sessions** in the selected set. Results stay local when signed out and use private backup when signed in.

## Learn CFOP triggers

Open **Learn → Triggers** from any course. The examples and spaced practice use the course that teaches the trigger. Choose **Cases** to return to your current lesson. Each lesson starts with a short sequence to practise as one gesture. Choose **Practice** and turn your Bluetooth cube in any starting state. Once you can repeat the sequence smoothly, open the two examples to see it inside full algorithms.

In a demonstration, select the name under a group of moves to play just that group. The cube’s play button continues the algorithm. Use **Train this case** on a course example to record the original case. Sledgehammer also includes an untimed bonus algorithm, OLL 33. The trigger checkmarks count distinct sequences completed in **Practice** during this session.

With a connected cube, B starts **Practice**. R also starts it for an isolated trigger or bonus algorithm and starts timed practice for a course example. L advances during a demonstration or after you complete a sequence. D2 restarts a review.

See the [trigger lessons](CFOP.md#learn-six-triggers) and [illustrated walkthrough](tests/baselines/darwin-arm64/triggers/README.md).

## Control a GAN robot from the terminal

From the repo root, run `./robot --dry-run` to try the keys without Bluetooth. Use `./robot --scan` to find the robot name. Release the robot in any other app, then run `./robot GAN-901e` with your robot’s exact name. The launcher uses Nix on macOS and Linux. Connecting sends no turns.

Tap one key at **Ready**. No Enter is needed. Directions are viewed looking straight at each face of the robot.

| Motor | Clockwise | Counterclockwise |
| --- | --- | --- |
| Front | `f` or `1` | `F` or `!` |
| Right | `r` or `2` | `R` or `@` |
| Back | `b` or `3` | `B` or `#` |
| Left | `l` or `4` | `L` or `$` |
| Down | `d` or `5` | `D` or `%` |

For the bottom face, clockwise means looking up from underneath. From the front, `d` moves the bottom row to the right and `D` moves it to the left.

Press `?` for help or `q` to quit. Each tap sends one quarter turn. The CLI waits a second, checks the queue and readback, and discards input received during the turn. It exits on errors without retrying. This mode talks only to the robot. **Check alignment before each turn and keep hands clear.** An empty queue cannot confirm physical alignment. If it jams, switch off power before handling it. Quitting cannot cancel a command already sent.

## Alternate two cubes with a GAN robot

In the desktop app, leave any shared room, choose your method and open **Train → Physical → Robot session**. This releases the single-cube connection. Start with two solved GAN Gen 2 compatible cubes, including the Monster Go and iCarry.

1. Select the robot and open **Robot health** before waking or connecting. Switch off any claw that cannot turn freely in both directions. All five installed claws start enabled. Top has no claw. **Save health** syncs to your signed-in account for this robot. Signed-out settings stay local and separate. Check the selection when you change accounts. The separate bench CLI has its own controls.
2. Seat cube A. With only one working axis, mount white up and green front. Otherwise the app checks orientation by turning two perpendicular enabled faces and undoing each. To wake a sleeping cube, clear your hands and choose **Wake mounted cube**. This uses an enabled claw. If all claws are off, wake both cubes by hand.
3. Select A and B, choose **Connect all three**, then choose a speed. Connecting leaves the motors idle. Clear your hands and choose **Scramble cube A**.
4. Wait for the motors to stop. If **Finish Cube A by hand** appears, remove A and hold it in your chosen grip. Follow the highlighted turns. Bluetooth advances the list and adds a correction for a wrong turn. These moves are untimed.
5. At **Swap the cubes**, mount solved B and clear your hands. **The first solve turn on A starts the timer and preparation of B.** Finish A before completing any remaining setup turns on B. Repeat until **End session**.

The robot uses the position selected in **Physical → Sequence**. The two cubes take consecutive numbers. A different mount changes the motor route while preserving the same coloured target. The [planner](src/lib/robotPlan.ts) works backward from that target to find a short manual finish. It uses enabled motors alone to reach the handoff. For example, when L is off, the robot cannot move the UL edge, so the hand turns put that edge in its target position. The app checks the complete combined result before sending a motor command. The motor route can take more turns than the displayed scramble. A fully reachable scramble may need no hand turns at all.

**Paced** checks every quarter turn. Mount checks and undo always use this speed. **Fast** sends up to four quarter turns per write, without forcing a bottom turn between side turns. After a second of quiet the app checks the queue, command readback, reported turns, counter and position. [See the mixed-turn bench results](ROBOT_EXPERIMENTS.md#monster-go-without-forced-bottom-turns).

**Keep hands clear through all pauses.** Ending a session stops future commands. Up to four turns already sent can still finish. Wait for all movement to stop before touching the cube. Wake sends a turn and its inverse with a one-second pause.

**If a quarter turn doubles during a mount check or scramble**, the app waits for a second of quiet and verifies the robot command, cube reports and fresh position. It sends one opposite quarter turn and continues only after verifying the correction. For example, if the robot received `D'` and the cube reports `D' D'`, the robot sends `D` once. The display counts only the intended turn. Robot and cube face names can differ with the mount.

In **Fast** mode, a later move in the packet can prevent a single inverse from restoring the intended position. In that case the app stops for recovery. Conflicting feedback, a failed correction or an extra turn during **Undo to solved** also stops motion. Bluetooth readings cannot establish physical claw alignment.

**If a turn stalls**, the app stops sending commands. For in-place recovery, keep the cube mounted in the same orientation. Wait for motion to stop. Only continue if the mechanism is free, the layers are aligned and hands are clear.

- If the cube is solved, choose **Already solved · restart**. The app verifies its position before retrying the same scramble.
- Otherwise, choose **Undo to solved**. The app reads the cube to see which turns completed, then checks each inverse turn. When the robot stops, check the faces and choose **Confirm solved and restart**. If undo is interrupted, the next undo checks the position again. Your solve on the other cube can continue throughout.
- If a fast group misses a turn but later moves finish, the app can recover from the reported sequence when it matches the order of the original commands and the fresh cube position. It never retries a missed turn automatically.
- If the correction stalls or loses feedback, **Undo to solved** checks the cube against the recorded positions to determine how many turns to reverse.
- If either check finds a Bluetooth position that matches neither the solved reference nor a step of the interrupted scramble, the robot stays still. If all six faces are solved, leave the cube mounted, clear your hands and choose **Cube A is solved · calibrate and restart** (or cube B). The app checks the reading again, verifies the mount and restarts the same scramble. Calibration lasts for this session only.

If the position doesn't match the interrupted scramble, the app refuses to guess. If the mechanism is physically stuck, disconnect power before clearing the jam. Check the grippers against the centre caps using [GAN's claw adjustment guide](https://www.youtube.com/watch?v=gwcz_phITTY). A disconnect ends the session and clears the recovery record.

**If a solved cube fails the position check**, check the device name and all six faces. If each face is a single colour, seat the cube, clear your hands and choose **Cube A is solved · calibrate and scramble** (or cube B). This starts the robot. The app remembers that cube's solved position for the rest of the session without changing its firmware. If you turn a face after the warning, use **Retry** for a fresh check.

The session shows both cubes. The queued cube advances as the robot verifies each group of turns. The timer follows the active cube. **Ao5** and **Ao12** use the last five and twelve completed solves across both cubes in this session. Each drops one fastest and one slowest time. A dash means there are too few solves.

Select a recent time or open **History** to review any solve and its splits. Both cubes remain connected. The timer, turn capture and automatic preparation keep running while you review. The first solve turn still starts the robot, so keep your hands clear. Choose **Return to session** or **Train** to see both cubes again. **End session** disconnects the devices. Each completed solve stays in History with its starting position, method and timed turns. [See the two-cube walkthrough](tests/baselines/darwin-arm64/robot/README.md).

## Choose a method and review splits

In **Train**, open **Method · CFOP** before starting a timed solve. Choose **CFOP**, **Roux**, a private draft or a community method. Select **Use for training**. The first timed turn locks the choice for this attempt. The method controls analysis for both physical solves and virtual drills. Virtual drills use the selected lesson’s starting position and goal.

**Build your own method.** Choose **New method** or **Duplicate**. Name the method and its ordered stages. Click stickers on the unfolded cube to mark which ones must match their centres. Grey stickers can be any colour. Each stage describes its whole target, so include any pieces from earlier stages you want to preserve. New stages inherit the previous target. Use the arrows to reorder them. The last stage always requires a solved cube.

For example, duplicate CFOP and add a **Yellow cross** stage. Apply the **Yellow cross** preset, then move the stage above OLL. Save it and solve a last-layer drill. You can now see how much time you spent orienting the edges before the corners. [See the editor walkthrough](tests/baselines/darwin-arm64/method/README.md).

**Read a split.** The trainer checks the initial position and each recorded quarter turn in order. Each stage ends at its first match after the preceding stage. **Allow a U adjustment** also accepts a position that would match after turning the top face. This option leaves the recording unchanged. Physical solves detect the orientation from the first completed target.

- For a standard CFOP opening, **Cross colour** shows the first completed cross.
- For a standard Roux opening, **First block · side / bottom** shows the face with the solid 2×3 block and the bottom centre. For example, **Blue / White** means blue on the side and white underneath. The second block and CMLL keep those block colours even if the middle slice has turned. If the blocks point sideways or up, replay turns the cube so the blocks sit underneath the corners. **Rotated view** identifies the centre colours now on top and on the left. Both move lists follow that view. The recording stays unchanged.

If another target formed incidentally, choose the intended colours in the split table. This also works on existing solves in **History**. Replay uses the grip recorded at the time of the attempt, with a labelled rotation when needed for Roux analysis.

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

Choose **Sign in → Sign in with Google**, continue in your browser and return to Cubing. Check the email and local solve count before choosing **Back up and continue**. This attaches your local solves and method drafts to that account and restores its private history. Cubing remembers the confirmed account across restarts. Use **Rooms → Sign out** on a shared device. Signed-out practice stays on this device in a separate profile.

Open **Rooms** and choose how others can find you. **By email** lets signed-in users enter your exact Google email under **Find room**. **Public** lists your room for all signed-in users. Use a name you are comfortable sharing. Anyone signed in who knows an unlisted room’s address or ID can find it. Collaborate requires host approval before sharing the trainer.

- **Collaborate** shares the host’s trainer. Both participants can navigate, move the camera, select and play lessons, turn the same cube, time a solve, run spaced exercises, edit methods, open history and explore replay splits. Both cubes work inside shared algorithm drills and editor previews. Drag the preview to change its camera.
- **Shared practice** gives everyone control of one untimed virtual cube. Take turns on your Bluetooth cubes, select a lesson, switch between **Guided practice** and **Free practice**, or reset for everyone. Camera angles are personal.
- **Watch only** lets guests follow your cube, timer and turn count as you practise or solve. You keep control. Opening history, replay or spaced repetition pauses sharing.

Select **Open room** to start and **End room** to close it for everyone. Guests choose a public room or enter the host’s email and select **Find room**. Choose **Leave room** to return to solo practice.

### Working together

Choose **Rooms → Collaborate → Open room**. The guest joins from the list or by email and reads their six-character guest code to the host. Match the code and select **Allow**. Select **Remove guest** to revoke that person’s access.

**Only admit people you trust.** Guests can see the host’s history, private method drafts and sequence names through the shared screens. Either person can navigate there. Timed attempts, sequence progress and saved edits belong to the host. Changes already saved stay with the host after the guest leaves.

Try opening **History**, picking a solve and playing a split. Have the other person drag the cube, focus on a pair or step through the suggested moves. Each device lays out the same view at its own screen size. Use matching app versions. Both cubes send turns to one session. The host timestamps inputs on arrival, so network delay can affect training times. For a physical solve, have one person turn the cube.

Pairing and accounts are local. Opening these dialogs on the host pauses the shared view. Only the host can confirm publication or deletion and share or withdraw results. Leave the room before using the robot.

See [Firebase storage and privacy](BACKEND.md) and the [emulator tests](E2E_GUIDE.md#firebase-rules).

## Longer-term goals

The [vision](VISION.md) and [technology stack](TECH_STACK.md) describe the broader project. Roux lessons, competitive play and the discussion board are planned.

For example, suppose you hesitate during a Roux second block. Step back through the recorded solve to just before the pause. Open that position in controller mode, try three insertions and share the one you like. A friend can open your post and try a fourth with their own cube.

- **Keep the cube in hand.** Remember a paired cube and reconnect when it wakes. Between attempts, use cube gestures to choose a drill, repeat a case or step through a replay. During an attempt, every turn counts as a move.
- **Track full solves.** Keep scrambles, times, penalties, notes and personal bests across sessions. Include +2 penalties and did-not-finish results in the rolling averages.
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
