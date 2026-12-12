# Cubing

Cubing is an open-source speedcubing app in the design stage. A **Bluetooth 3×3×3 cube** is the primary control for the whole practice session. Turn it to solve, navigate a replay or practise a position someone shared. The app captures the moves, so nobody needs to type, copy or paste algorithms to take part.

We’re starting with **Roux** and **CFOP (Fridrich)** on **macOS and Linux**. See the [vision](VISION.md) and [technology stack](TECH_STACK.md) for the intended experience and the first hardware tests.

## Two ways to use the same cube

**Physical solves.** Follow a guided scramble on the real cube. The app checks the position, offers inspection, starts timing on the first solving turn and stops when the cube is solved. The replay, move counts and stage times come from that attempt.

**Virtual controller mode.** Pick a case and look at the on-screen cube. Your physical cube can start in any state. Its turns drive the virtual cube, whose colours and position can be completely different. Retry instantly or advance to the next case without undoing moves or scrambling the physical cube.

For example, suppose you hesitate during a Roux second block. Step back through the recorded solve to just before the pause. Open that position in controller mode, try three insertions and share the one you like. A friend can open your post and try a fourth with their own cube.

## Goals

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
