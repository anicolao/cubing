# Feature audit 1

Reviewed [README](README.md), [VISION](VISION.md) and the implementation at `b07bcff`. This is a planning record. The ledger requirement is decided. Storage formats and implementation boundaries remain open.

The most important gap in the vision is the jump from **“I hesitated here”** to **“let me try that again.”** The trainer can record a solve, find a phase, suggest moves and play them back. A solver should be able to stop at any turn, pick up the same cube and practise from that position immediately. The same exercise should eventually work in a course, a room or a discussion thread.

## Order of work

1. **Review the design together.** Agree on event sourcing, course structure and the meaning of cube orientation before adding features. Include editing and sharing in the design examples. Defer their implementation.
2. **Add a per-user Up and Front setting.** This is the first user-facing change, ahead of reliability work.
3. **Make recordings and sync dependable.** Start with items 1–7.
4. **Connect replay to practice.** Start with item 8. Use one exercise format for retries and saved drills before expanding the course editor or building the discussion board.
5. **Deepen method training, measure progress, then share exercises.** Keep robot work independent. Leave competition for a later design.

The numbered backlog preserves the original audit references. The design review and orientation setting precede item 1.

## Design review

### Storage at the time of the audit

| Area | Current authority | Consequence |
| --- | --- | --- |
| Attempts | [Local history](src-tauri/src/history.rs) queues completed attempts. [Backup](src/lib/account/backup.ts) appends an immutable `AttemptRecorded` event and advances a private Firestore revision in one transaction. | A whole timed turn sequence is one event. A disconnect before completion can lose the attempt. Sign-in reads the entire stream. |
| Learning | [Course credit](src/lib/book.ts) and [spaced practice](src/lib/spaced.ts) are computed from recorded attempts. The event's `training` field holds a JSON array of evidence, chapter and lesson indices, and review details. | Results can be rebuilt. Interpreting the positional array depends on client code. Changing a lesson's start, moves, goal or grading can change which attempts count. |
| Drafts | [Course sync](src/lib/account/books.svelte.ts) writes a version and a single serialized `Book` to `users/{uid}/drafts/{id}`. | Two devices editing unrelated lessons can conflict on the entire book. A small edit rewrites the entire draft. |
| Releases | [Publication](src/lib/publication.ts) writes a catalogue entry and an immutable `catalog/{id}/releases/{version}` document. Its `payload` is the entire book as JSON text. | One fetch gets a reproducible course. [Rules](firestore.rules) check ownership, the matching draft, digest and a 512 KiB release limit. The [client](src/lib/validateBook.ts) checks the lesson content and replays the moves. |
| Methods and algorithms | Independent editions exist. A course embeds a method, references its stages by array index and stores solution moves and any selected algorithm snapshots inside lessons. | Reuse works by copying. Reordering stages can change what an index means. The database cannot answer which lessons depend on an algorithm by querying the payload. |
| Other state | Enrolment, sequence bookmarks and robot health use separate documents. Realtime Database carries room state, input and Bluetooth activity. | The private event log alone cannot recreate the whole account. Room activity is intentionally temporary. |

The [course type](src/lib/book.ts) already distinguishes methods, chapters, steps, triggers and review sets. **The storage boundary is the entire course.** A copy is useful for offline playback. The problem is using that same unit for editing, conflict detection, reuse and publication. Converting a JSON string to one large Firestore map would still leave most of those problems.

### Decision — every user action belongs in a replayable ledger

Record every user action, including authoring, in an event ledger. There can be separate ledgers by user, document or room. Taken together they must contain everything required to reconstruct **all application state**. Keep ordering, identities, versions, causality and any external inputs needed for deterministic replay. For example, record the chosen scramble, timing and result, and the exact revisions an author used.

Hydrated state, indexes, statistics, installed packages and snapshots are caches. Persist them for fast access together with their verified ledger positions. Losing every cache must affect only performance. Test this by deleting all derived state, replaying the logs and comparing the result with the live application, including drafts, preferences, progress, room actions and undo history. A snapshot must never be the only record of a user action.

The following is a proposed division of the ledgers and projections. This decision does not initiate the authoring refactor.

### Proposed boundaries

| Information | Proposed source of truth | What can be rebuilt |
| --- | --- | --- |
| What a solver did | Private, immutable attempt events with stable IDs, named versioned fields, original timing, start, turns, outcome, grip and enough evidence to interpret the goal. Record later corrections separately. | History, splits, credit, rolling statistics and review schedules. Keep checkpoints so startup can fetch only newer revisions. |
| What an author created | Ordered authoring events for independently identified methods, stages, algorithms, cases, lessons and review sets. Keep course order and prerequisites separate from these definitions. | A resolved course for playback, dependency listings and comparisons between editions. |
| What was published | Publication events pinning exact revisions and digests in a manifest. Pin the release a learner installed. | A validated, self-contained offline package. A trainer must be able to open it and grade a turn without a network request. |
| Current personal choices | Private preference and navigation events for grip, resume location and similar settings. Give each an explicit conflict rule. | A local profile cache. Include a choice in an attempt when it affects the meaning of that recording. |
| Live interaction | Ordered actions for devices and rooms, including camera and control changes. | A replacement live view on reconnect. Keep raw pairing secrets outside the action data. |

Moving a lesson, changing a solution, undoing an edit and publishing a course are events. Revisions and diffs are derived views. A penalty applied yesterday and withdrawn today changes the computed result without erasing the original time.

### A course example to test the design

Use the same `R U R′` sequence in a trigger drill and an F2L lesson.

- The **algorithm edition** owns the moves and credits. Both uses can refer to it.
- A **method stage** has a stable ID, a completion test and allowed comparison moves. The method orders its stages independently of how a course teaches them.
- An **exercise** defines the start or setup, orientation, relevant cubies, goal and accepted solutions. The trigger may require the exact moves. The F2L case can accept any insertion that preserves the cross and solves the pair. Each can show a different mask.
- A **lesson** adds cues, grading and progression. A **course** orders lessons into chapters and specifies prerequisites and review sets. A **release** pins all dependencies, including the edition of the algorithm.
- A solver copies the course and replaces one solution. Only the changed definitions and references need new revisions. The original release still works offline. Renaming a lesson preserves credit. An exact-sequence exercise with new moves needs fresh evidence. Decide separately how to handle a new alternative for the same goal.

### Decisions to settle together

1. **Ledger boundaries.** How should private, authoring and room streams be ordered, linked and replayed? Decide how interrupted recordings survive a crash locally and when they become durable account events.
2. **Identity and reuse.** Can two courses share exercise credit? Which changes affect skill identity, and which only change presentation? How do authors adopt a newer dependency, fork it or retain attribution?
3. **Publication and privacy.** How can a release include an author's private algorithm with explicit consent while keeping other drafts private? With Firebase billing off, demonstrate ownership, immutable dependencies and an atomic catalogue update using rules and client validation. A missing or invalid dependency must leave the last good installation usable.
4. **Storage cost and offline use.** Compare whole releases, per-entity reads and a manifest with cached packages on a cold install, one lesson edit and a second device joining offline. Measure reads, bytes, validation time and conflict scope. Decide how to regenerate the bundled system courses. A legacy migration is optional.
5. **Shared orientation.** When two people hold their cubes differently, which directions should each see? Agree how to handle colour-specific instructions, the host's shared view and the solver's physical grip.

Before the authoring refactor, walk through an offline solve followed by a correction on another device, two authors changing different lessons, and reopening an old replay after its course changes. Record the agreed ownership, event examples, release format and failure handling in [BACKEND.md](BACKEND.md) and [COURSE_DESIGN.md](COURSE_DESIGN.md).

## First feature after review — preferred cube orientation

The [cube engine](src/lib/cube.ts) uses yellow up and green front, converts GAN turns from white up and green front, and defines goals in that fixed frame. [Phase replay](src/lib/phase.ts) already rotates stickers and move labels together. Camera drag, detected solve orientation and robot mounting each serve different purposes.

- Let each user choose the centre colours for **U** and **F**. Offer six choices for U and the four adjacent choices for F. Derive the other faces. Default to yellow up and green front.
- Save locally for signed-out use. Sync the signed-in preference privately across devices and isolate accounts. Apply changes at a clear attempt boundary.
- Keep one internal frame for positions, masks and seeded scrambles. Translate input and presentation consistently across Bluetooth, keyboard, turn buttons, gestures, notation, mirrors, drills, manual scramble steps and replay. Preserve recorded attempts when a preference changes.
- Keep physical robot mounting independent. Camera rotation must not remap turns. Test a room where participants have different preferences.
- Verify all 24 grips with round trips for every face turn, inverse and double. With white up and green front, a physical white turn should read as U and the red face should be on the right. Confirm the same scramble ID reaches the same physical state in every grip.

The first implementation keeps virtual moves fixed and adapts colours and coaching to the grip. Physical solves preserve canonical stickers and rotate the displayed directions. The recorded grip travels with the attempt. Revisit explicit colour requirements in the course-format review.

## Reliability verification

- **History and statistics (#4).** Warm startup reads per-profile totals and checkpoints. History loads 50 recordings at a time. Spaced practice updates only the chosen set. The [large-profile test](tests/e2e/reliability.spec.ts) measures reads and compares incremental results with a full rebuild.
- **Continuous integration (#6).** The [workflow](.github/workflows/check.yml) builds the desktop app and runs the automated checks on Ubuntu 24.04 and macOS 15. Both compare 69 screenshots with reviewed platform-specific images. See the [testing guide](E2E_GUIDE.md#reliability-checks) for approval and reproduction.
- **Offline sync (#3).** Rooms lists pending writes and offers retry. Courses can keep both versions of a conflicting draft. The [emulator tests](tests/firebase/rooms.spec.ts) cover account boundaries, duplicate and conflicting IDs, interrupted acknowledgements, a missing revision, and devices reconnecting in both orders.

The [backend guide](BACKEND.md) covers checkpoints, conflict handling and production verification. Physical state checking starts with the GAN connection packet and follows subsequent turn reports. Testing real devices remains item 7. The full ledger design above is separate future work.

## Backlog

### Reliability

- [x] **1. Interrupted attempts.** Preserve partial turns, timestamps and interruption reasons through disconnects and restarts. Allow replay and exclude incomplete attempts from normal results.
- [x] **2. Physical state.** Check the starting position when supported. Explain calibration, gaps in turn reports and how to recover when the physical and virtual cubes disagree.
- [x] **3. Offline sync.** Make pending writes, retry and conflicts visible. Test account changes, duplicate delivery, two devices editing offline and reconnecting in either order.
- [x] **4. Large histories.** Page local history, checkpoint confirmed revisions and rebuild statistics incrementally. Compare a fresh rebuild with a resumed one.
- [x] **5. Production releases.** Make rules deployment, system content installation, readback and release verification reproducible with billing disabled.
- [x] **6. Continuous integration.** Run the Nix build, type checks, unit, Rust, rules, emulator and browser tests on supported runners. Keep screenshot approval explicit.
- [ ] **7. Hardware coverage.** Record pairing, wake, reconnect, turn timing and dropped-report results for Monster Go, GAN iCarry and i3 on macOS and Linux.

### Practice and learning

- [ ] **8. Practise from any replay position.** Pause before a hesitation or at a phase boundary, retry from the exact stickers and grip in controller mode, compare recorded and suggested paths and save the exercise. No physical setup or move entry.
- [ ] **9. Personal exercises.** Collect replay positions, library algorithms, suggestions and shared cases into sets for spaced practice.
- [ ] **10. Roux.** Expand the four starter examples into first and second block construction, CMLL and LSE progressions with varied cases.
- [ ] **11. Notation.** Support slices, wide moves, rotations and regrips. Specify which Bluetooth turn sequences count as equivalent executions.
- [ ] **12. CFOP.** Build full teaching progressions for 57 OLL and 21 PLL cases from the library. Add inspection planning, cross-to-pair transitions, lookahead and alternative solutions.
- [ ] **13. Recognition.** Vary initial top-layer alignment, select subsets, conceal answers and collect weak cases automatically.
- [ ] **14. Spaced practice.** Add due dates, daily queues, resumable runs, learner controls for length and countdown, mastery criteria and per-case recognition and execution trends.

### Timing and analysis

- [ ] **15. Sessions.** Group ordinary solves into named sessions with the active cube, recent times and rolling results available during practice.
- [ ] **16. Results.** Add averages of 5, 12, 50 and 100, personal bests, standard deviation, +2 penalties, did-not-finish results and notes. Define how each affects aggregates.
- [ ] **17. Inspection.** Add an optional inspection clock, warnings and a clear start rule.
- [ ] **18. History.** Search and filter by date, cube, method, session, sequence, case and outcome.
- [ ] **19. Progress.** Compare stage times, turn counts, recognition and execution over time. Separate drills from physical solves.
- [ ] **20. Pauses.** Detect long gaps and jump directly to the preceding position for review or retry.
- [ ] **21. Finer splits.** Recognize individual F2L pairs, Roux squares and other substeps without forcing a fixed solution order.
- [ ] **22. Solver.** Benchmark search limits and table reuse. Support remaining goal predicates such as edge orientation and corner placement. Preserve proof of shortest length and label interrupted searches accurately.
- [ ] **23. Personal estimates.** Rank equally short alternatives using measured turn combinations, triggers and regrips. Compare estimated gains with actual retries.
- [ ] **24. Portability.** Export and import recordings, personal content and settings. Test round trips and duplicate handling.

### Authoring and publishing

- [ ] **25. Reusable content.** Make triggers independently authorable. Provide version selection, dependency inspection and explicit updates for shared content.
- [ ] **26. Algorithm library.** Add favourites, tags, side-by-side previews, finger tricks, decks and pagination beyond the current community query limits.
- [ ] **27. Editor.** Add autosave, undo, previews, actionable validation, archive and deletion controls, conflict resolution and release comparisons.
- [ ] **28. Publishing.** Strengthen validation, source attribution, reporting and moderation. Test malformed releases and missing references.

### Sharing

- [ ] **29. Playable exercises.** Use the exercise from item 8 across personal sets, courses, rooms and posts. Include optional moves, timing and annotations. Share only what the solver chooses.
- [ ] **30. Discussion board.** Search by method, stage and topic. Embed playable positions in posts and replies. Include reporting and moderation.
- [ ] **31. Collaboration.** Review guest cube input while shared dialogs are open, control handoff, permissions, reconnect and saving annotations without exposing private controls.
- [ ] **32. Competition.** Design independent simultaneous attempts and scoring later. Preserve shared practice and observation.

### Platforms and access

- [ ] **33. Windows.** Verify packaging, Bluetooth, authentication and storage.
- [ ] **34. Android.** Test permissions, pairing, lifecycle and offline training on phones and tablets.
- [ ] **35. iOS and iPadOS.** Verify the same flows on Apple devices.
- [ ] **36. Layouts.** Check real touch devices, landscape and portrait layouts, small windows, mirrors and camera controls.
- [ ] **37. Bluetooth support.** Isolate device protocols and add recorded fixtures for new cube families.
- [ ] **38. Gyro.** Explore optional orientation tracking on capable cubes while retaining a manual grip.
- [ ] **39. Accessibility.** Expand cube gestures outside attempts, keyboard navigation, visible focus, colour cues and reduced motion.
- [ ] **40. First session.** Guide a new solver through pairing, grip selection, controller mode, a timed solve and replay.

### Independent work

- **Robot.** Track per-motor reliability, improve diagnostics and recovery, and simulate missed, extra and delayed turns. Keep the known left-arm fault separate from general scramble planning.
- **Maintenance.** Split large UI components along tested feature boundaries. Consolidate shared playback and orientation code, benchmark startup and analysis, and include all test inputs in the Nix test fileset.
- **Documentation.** Reconcile the README's planned Roux lessons and CFOP-specific wording with the current Fridrich, Roux and Petrus courses. Move detailed robot operation to its own guide. Refresh the event examples and deployment instructions. Keep [VISION.md](VISION.md) brief.
