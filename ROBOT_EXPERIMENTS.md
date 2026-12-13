# GAN robot scramble experiments

## Recommended scramble protocol

Mark any binding claw as disabled in **Robot health**. With no U motor and no L turns, the UL edge stays fixed in the robot frame. The app accounts for this with a manual finish. Native L2 failed the physical alignment check. D always denotes the physical bottom claw.

1. Require a known start. Verify the mount by probing two perpendicular enabled claws when available. Check for a return to the start before scrambling.
2. Use the regular practice scramble as the target. Run only the planned motor portion. The Monster Go trials below support direct transitions between side claws.
3. Require the exact sequence, a second of quiet, an empty queue, the expected counter change and a matching position. Fast mode also requires a matching command readback. The robot can finish all four queued turns before the bench can intervene.
4. Stop on any mismatch. Never send an automatic retry or a corrective D. If a skipped turn is followed by later turns, keep only the confirmed sequence for an operator-requested, paced undo. Verify the current position again before undo.

The operator saw D correct a slight misalignment once and stall on another attempt. Bluetooth confirms discrete cube positions and cannot measure how closely a claw is aligned.

## How the planner divides a scramble

The planner works in the robot frame. A worker first searches backward from the target with all twelve quarter turns, including disabled faces. With at least three working claws, it tracks the positions and orientations of the pieces that no motor touches. It also tracks edge flips when both faces of an axis are missing, using a coordinate frame where those faces are F and B. A breadth-first search of these states gives a lower bound on the number of hand turns.

A two-phase search then tries to reach that handoff using only working motors. Phase one orients the pieces and places the middle-slice edges in their required groups. Phase two finishes the permutations. Each uses iterative deepening and cached distance tables. A verified route at the lower bound minimizes manual quarter turns. The motor sequence itself can be longer than the shortest possible route. Half turns become two quarter-turn requests.

Each phase allows up to 30 moves and five million expanded nodes. The app accepts at most 80 motor quarter turns. If a limit prevents a join, the planner retains the executable prefix of the original scramble. With one or two claws it tries to improve that prefix by matching up to nine forward moves against backward searches of up to four turns from each original prefix. In those cases the hand portion can be longer than optimal. With zero claws the entire scramble is manual.

Before any write the planner checks the full labelled sticker permutation. After the robot stops, the app checks the actual reported prefix in the detected mount frame, then translates the remaining moves into the trainer’s yellow-up, green-front frame. Both the physical handoff and the full target are retained so only turns after setup enter History.

## Native L2 and reachability

**The operator observed substantial misalignment on the repeat trial.** All five native L2 writes across the two trials produced readback `L2`, two L reports and a matching immediate position. These checks missed the physical problem. Each write started with `0xAF` (GAN V1 half-turn opcode `0xA` followed by padding). No L or L′ quarter-turn commands were sent.

First trial

| Command | Cube reports | Interval between reports | Counter | Queue | Position |
| --- | --- | ---: | --- | --- | --- |
| L2 | L L | 77 ms | 176 → 178 | Empty | Half turn from start |
| L2 | L L | 70 ms | 178 → 180 | Empty | Restored |
| D at start of `l2-base` | None | — | 180 → 180 | 1 pending | Unchanged at last reading |

A separate status read still showed one pending D. The operator reset the robot and remounted the cube. The queue was empty and the wake sequence restored the same starting position at counter 182.

Repeat trial

| Command | Cube reports | Interval between reports | Counter | Queue | Position |
| --- | --- | ---: | --- | --- | --- |
| L2 | L L | 74 ms | 182 → 184 | Empty | Half turn from start |
| L2 | L L | 80 ms | 184 → 186 | Empty | Restored at first check |
| Between connections, no bench command | No live telemetry | — | 186 → 187 | Empty on reconnect | Changed by L′ |
| D | D | — | 187 → 188 | Empty | Matched |
| L2 | L L | 75 ms | 188 → 190 | Empty | Matched |
| D′ | None | — | 190 → 190 | 1 pending | Unchanged at last reading |

Comparing the two positions across the gap with `gan::after` gives exactly L′. The cause of that change is unknown. The mixed route accepted the changed position as a fresh start. Both trials stopped on a pending base turn with no retries. These results do not establish motor weakness. The [revised bench](E2E_GUIDE.md#test-a-native-left-half-turn) removes the mixed route and automatic return, isolates one L2 and watches for delayed movement.

### Isolated L2 after realignment

**Failed physical check.** After realignment, a power cycle and the R R′ wake sequence, the iCarry reported the previous trial’s last position at counter 192. The bench sent a single native L2. The robot read back L2 with zero pending moves. The cube reported L L 73 ms apart, with no additional report during the ten-second watch. The fresh position matched the expected half turn at counter 194.

The operator observed visible misalignment or strain. No return or base turn followed L2. The problem can occur before any subsequent command, even when the electronic position stays correct throughout the observation window. Do not use the absence of delayed turns as evidence of mechanical alignment.

### L2 followed by L in one packet

**Failed physical check.** The operator saw visible misalignment after the packet. Adding the clockwise quarter turn did not resolve the alignment problem in this trial.

The bench sent one `0xA9` packet after the R R′ wake sequence. The robot read back `L2 L` and reported an empty queue. The iCarry reported `L L L` at intervals of 73 and 133 ms, with the counter advancing from 196 to 199. The fresh position matched a net L′ after ten seconds without further reports. No return move was sent.

### Same left claw with green in place of orange

The operator rotated the iCarry so that the green center (sensor F) occupied the left claw. After the same R R′ wake sequence, the bench repeated the exact motor packet. Both trials ended with an empty queue, a matching electronic position and no further reports during the ten-second watch.

| Center at left | Robot readback | iCarry reports | Counter | Intervals | Physical result |
| --- | --- | --- | --- | --- | --- |
| Orange | L2 L | L L L | 196 → 199 | 73, 133 ms | Visibly misaligned |
| Green | L2 L | F F F | 201 → 204 | 73, 133 ms | Visibly misaligned like orange |

The sensor face changed and the failure persisted. An orange-specific fault cannot explain both observations. The left drive or its engagement with the cube is suspect. These two trials alone cannot isolate the motor, claw, seating or a problem common to multiple cube faces. The sensor intervals measure time between turn reports and give no final angle.

### Orange with a replacement left claw

The operator restored green to F and orange to L and swapped the removable left claw. After the same R R′ wake sequence, the bench sent one `0xA9` packet. The robot read back `L2 L` with an empty queue. The iCarry reported L L L at 72 and 135 ms intervals (counter 206 → 209). Its position matched L′ after ten seconds with no further reports. No return move was sent.

**The operator observed the same visible misalignment.** The original claw alone cannot account for all three failures. The shared left drive and its mounting remain suspects. These trials cannot distinguish a motor problem from a mechanical alignment or engagement problem.

### Three counterclockwise left quarters in one packet

**Less misalignment, still visibly off.** With orange realigned at L, the bench sent `0xBB 0xBF` followed by padding after the R R′ wake sequence. The robot read back `L' L' L'` and reported an empty queue. The iCarry reported three L′ turns at 134 and 133 ms intervals (counter 211 → 214). After ten seconds without further reports, the electronic position matched a net L and the starting position of the previous replacement-claw trial. No return command followed.

The operator saw less misalignment than after `L2 L`. Both the direction and the use of separate quarter-turn commands changed, so this comparison cannot identify which mattered. The remaining offset rules out relying on this packet for mixed scrambles.

### Separate clockwise left quarters

The bench sent three separate `0x9F` writes with orange at L. Each readback was L and each produced one matching L report, a matching fresh position, zero pending commands and no delayed reports during ten seconds of observation. The cube counter advanced from 216 to 219.

The first turn left a slight visible offset. The second increased it despite a reported interval of 62,112 ms between turns. The operator squared the layer manually before the third turn. This correction left the electronic position and counter unchanged at 218. The third turn again left too much visible offset. The three electronic results compose to L′, but the physical sequence included manual intervention.

### Individual inverse left turn

The operator squared orange again. After the R R′ wake sequence the bench sent a single L′ (`0xBF`). The robot read back L′ with an empty queue. The iCarry reported one matching turn (221 → 222) and a matching position with no late turns during ten seconds. The operator saw a very slight offset.

### Bottom turn followed by an individual inverse left turn

The operator confirmed the cube was square before the D trial. An R R′ wake restored the electronic position recorded after the first L′. The bench sent D alone (224 → 225). The operator observed a clean turn and confirmed alignment. The next write was a single L′ (225 → 226). Both commands had exact readbacks, one matching report, an empty queue and a matching position after ten seconds without late motion. Because the cube started square, this trial cannot show whether D would correct an offset.

**D jammed when attempted with a slight offset.** The operator saw another slight offset after L′. To test whether D would square the layer without intervening turns, the bench attempted one D. The iCarry connection timed out before motion and the cube stopped advertising. A temporary bench command used D itself as the wake turn to avoid disturbing the setup with R R′. The robot reported an empty queue initially and one pending command a second after the D write. The operator confirmed a jam. The bench disconnected without a retry. No live cube feedback was available. The temporary wake command was removed. The queued clockwise triple was not attempted. Do not rely on D to correct a visible offset.

### Seven clockwise left turns and a base round trip

**Aligned finish, incorrect scramble.** The operator confirmed D and D′ turned freely and the layers finished square. The bench sent one packet beginning `99 99 99 96 8F`. The robot read back `L L L L L L L D D'` with zero pending moves. The iCarry reported `L L L L L L D D'`, advancing from 202 to 210. Its intervals between L reports were 141, 141, 167, 138 and 137 ms. D followed 144 ms later and D′ another 150 ms later. No further turns arrived during the ten-second watch.

The [recorded-position test](src-tauri/examples/gan_robot/bench.rs) verifies a net L2. The requested sequence would give L′. Seven L commands produced six registered quarter turns in this trial. The data cannot distinguish cumulative under-rotation from a missed turn or establish whether the result repeats. The bench stopped without retry or undo.

### Repeatability of the seven-L packet

**Stopped on trial 1 of 50.** The exploratory trial above was excluded. The criterion for each new trial was the same nine-command readback, exactly six L reports followed by D and D′, an empty queue and a net L2. A D pair cancels in the final position, so the reports and queue matter independently of that position.

| Trial | Counter | Intervals between L reports (ms) | Base reports | Pending | Net electronic change |
| --- | --- | --- | --- | --- | --- |
| Exploratory | 202 → 210 | 141, 141, 167, 138, 137 | D D′ | 0 | L2 |
| Repeat 1 | 212 → 218 | 140, 138, 142, 175, 140 | None | 2 | L2 |

The R R′ wake sequence accounted for the two counts between trials. The first repeat started at the previous final position. The robot read back the full packet and the fresh cube position matched the six L reports. The operator confirmed a stall and corrected it manually. The bench disconnected without retry or undo. The remaining 49 trials were not started. The six-turn observation recurred, but the complete packet failed the repeatability check. Both trials commanded D first. Whether reversing the base pair would change the outcome remains unknown.

### Reachability

The [offline reachability test](tests/robot-reachability.test.ts) uses the trainer’s 54 labeled stickers. It verifies that R, F, B and D leave both UL stickers fixed and that L2 exchanges the UL and DL positions. Using only the pairs `R D`, `F D`, `B D` and `L2 D`, a stabilizer chain accounts for all 43,252,003,274,489,856,000 legal states. The group is finite, so inverses can be expressed by repeating a generator. The result holds with unrestricted sequence length. It does not imply uniform sampling or that ten pairs suffice for any target.

## Single-turn trials after realignment

The standalone [bench program](src-tauri/examples/gan_robot/bench.rs) controlled the GAN V1 and iCarry. All six trials began with the same sensor position and matching robot and sensor face labels. Counts exclude wake movements. A verified turn required the expected report, counter and position. All but the final trial also checked the command readback on each turn.

| Trial | Verified / requested | Result |
| --- | ---: | --- |
| B and B′, two cycles | 4 / 4 | Restored |
| D and D′, two cycles | 4 / 4 | Restored |
| `switch`, B and D, then reverse | 8 / 8 | Restored |
| `sides`, all five claws, then reverse | 16 / 16 | Restored |
| `scramble`, 20 turns, then reverse | 40 / 40 | Restored |
| `session`, four mount turns then a different scramble | 14 / 15 | Stopped at scramble turn 11 |

The complete forward scramble was `B D R' D F D' L D B' D' F' D R D' L' D' B D F' D`. The cube reported 27.35 seconds between the first and twentieth turns. Allow roughly 29 seconds for all 20 commands and checks, plus the mount check and connection time.

In the final trial the mount check returned to the initial position. The cube then confirmed `L' D' F D B' D' R D' R D`. The robot acknowledged `L` (0x9F), the queue was empty and a subsequent readback showed `L`. The operator heard the motor but saw no movement and the layers looked aligned. The counter stayed at 115 and the position was unchanged. No inverse or retry was sent. Earlier L and L′ turns had succeeded.

Across the first five trials the median interval between successive cube reports was 1,441 ms (67 intervals). The final trial had a median of 1,414 ms (13 intervals). These intervals exclude the first report of each connection. The failed turn has no report interval. Different moves, elapsed operating time and the extra read all varied, so the results do not establish that reading back a command prevents stalls.

## Full-speed B and D test

The [standalone burst route](E2E_GUIDE.md#test-full-speed-packets) started from the position left by the missed L, ten turns into the session scramble. After wake, the iCarry reported the same position at counter 117. The robot ran each four-turn packet at its native speed, with a verification pause between packets.

| Packet | Cube reports | Intervals within packet | First to fourth report | Counter |
| --- | --- | --- | ---: | --- |
| `C6 E8` | `B D B' D'` | 130, 158, 131 ms | 419 ms | 117 → 121 |
| `6C 8E` | `D B D' B'` | 130, 155, 133 ms | 418 ms | 121 → 125 |

Both readbacks matched. Both queues were empty at verification, and both positions matched the reports. The inverse restored the pretest position. The equivalent forward sequence in the paced `switch` test took 4,347 ms between its first and fourth reports. The runs started in different positions. These figures exclude the time to start the first turn and verify the packet.

## Full-speed scramble trials

The all-claw test started at counter 127. The first packet `R D F' D'` passed. The robot read back `L D B' D'` for packet two, but the iCarry reported only `D B' D'`. Its counter reached 134 and its fresh position matched the seven reported turns. The bench stopped before packet three. The first L failure was during paced operation, so speed alone does not explain the two misses.

After a visual alignment check, the standalone `burst-no-left` trial started from that partial position. The robot executed the following five packets, then five inverse packets. Each write was followed by a separate verification. The iCarry reported every requested move, and all ten readbacks, counters and positions matched.

| Forward packet | Moves | First to fourth turn |
| --- | --- | ---: |
| 1 | `B D R' D` | 391 ms |
| 2 | `F D' R D` | 395 ms |
| 3 | `B' D' F' D` | 369 ms |
| 4 | `R D' F' D'` | 411 ms |
| 5 | `B D F' D` | 388 ms |

The first-to-twentieth interval was **7.576 seconds** forward and **8.068 seconds** on return. These sensor intervals include gaps between packets, excluding connection, mount checks, initial movement latency and the final check. The counter advanced from 134 to 174 and the final position matched the start of the no-left trial. It was still partially scrambled. This is one verified round trip on the iCarry. This trial used the standalone bench. The Monster Go run below uses a different sequence.

## Monster Go at full speed without the left claw

**All 30 packets passed on December 13, 2026.** The Monster Go was mounted white up, green front and orange left. The operator reported rough gear engagement on the left arm. The standalone `ramp-no-left` route alternated R, F or B with D, varying both directions. Each trial was a single native-speed write. The [GAN wire format](https://github.com/cubing/cubing.js/blob/main/src/cubing/bluetooth/smart-robot/GanRobot.ts) fits 36 commands in 18 bytes. The bench advanced after five verified writes of each length.

| Turns per write | Verified | Median first-to-last report | Turns/s within packets |
| ---: | ---: | ---: | ---: |
| 2 | 5/5 | 141 ms | 7.32 |
| 4 | 5/5 | 384 ms | 7.89 |
| 8 | 5/5 | 903 ms | 7.77 |
| 16 | 5/5 | 1,933 ms | 7.76 |
| 32 | 5/5 | 4,003 ms | 7.73 |
| 36 | 5/5 | 4,540 ms | 7.71 |

[Per-packet log](robot-mg-ramp.csv) records every sequence, readback, report, counter and timing. Rates use the sum of the intervals between consecutive reports within each packet, excluding the first report’s gap from the previous packet. The 460 intervals averaged 7.73 turns/s across the run. The 30 writes took 102.8 seconds in total including a second of quiet and verification per packet. Connection and two separate wake requests (R and R′) are excluded.

The cube reported all 490 requested quarter turns in order. Its counter advanced from 5 to 239 with one wrap. Every fresh position agreed with the reports, and the robot returned the expected command and an empty queue every time. The bench left the cube in its final position. No retry or undo was sent.

This supports single-packet scrambles of up to 36 alternating quarter turns on this mount. It leaves UL fixed. The run cannot establish the cause of the earlier jams, detect sub-turn offsets or predict results with other move patterns. Once sent, a packet can finish before the host detects a fault.

## Monster Go without forced bottom turns

**All ten 36-turn packets passed on December 13, 2026.** Same mount and robot as the preceding run. The [mixed packet log](robot-mg-mixed.csv) lists the requests, readbacks, sensor reports and intervals. The standalone `mixed-no-left` route drew quarter turns with replacement from R, F, B and D in either direction. It used xorshift32 with seed `0x36da2026`, preserving consecutive same-face moves and immediate inverses as separate commands.

Across the 350 transitions within packets, 138 switched directly between different side faces. Of these, 103 switched between perpendicular side faces. The longest stretch without D was 15 turns. All 360 reports matched in order. Every packet had a matching readback, turn count and fresh position, with zero pending commands. The counter advanced from 242 to 90 across two wraps. No retry, undo or corrective move was sent.

| 36-turn pattern | Passed | Median first-to-last report | Turns/s within packets |
| --- | ---: | ---: | ---: |
| Alternating side and base | 5/5 | 4.540 s | 7.71 |
| Mixed | 10/10 | 4.480 s | 7.81 |

The ten mixed writes and checks took 59.36 seconds. This run supports removing mandatory D turns for this setup. It does not establish a speed advantage or test native half-turn commands.

**Unobserved movement between runs.** The previous run ended at counter 239. After separate R and R′ wake requests, the first fresh position at 242 differed by a net R′ from that prior position. There was no cube telemetry during the gap. The extra count cannot be attributed to any specific command. Verify the starting position after wake before generating a scramble.

## Next comparison

Compare `no-left` and `burst-no-left` on the same mount and starting position before attributing a speed difference to packet size. The older `session` timing routes require a working left claw. A single successful scramble is insufficient evidence for unattended operation.

## Earlier paired-command trials

Each run used `trial "$robot" "$cube" B paired 2` with the same initial cube position. All four writes of `0xCE` read back as `B B'`. Elapsed times include Bluetooth delivery and host scheduling.

| Cycle | B report | First empty queue | B′ report | Counter change | Fresh position |
| --- | --- | --- | --- | --- | --- |
| Original 1 | 267 ms | 319 ms | 448 ms | +2 | Back at start |
| Original 2 | 268 ms | 320 ms | None | +1 | One B from start |
| Retest 1 | 268 ms | 320 ms | 418 ms | +2 | Back at start |
| Retest 2 | 298 ms | 350 ms | 448 ms | +2 | Back at start |

The operator observed strain or misalignment during the second cycle of the original run. The bench stopped without a corrective command. After a power cycle, claw realignment and reseating the iCarry, both retest cycles passed. These changes happened together, so the retest cannot isolate a cause or rule out an intermittent fault. In both retest cycles, the first empty queue reading preceded the B′ report by 98 ms. A zero queue count alone cannot establish that all turns completed.
