# Firestore courses and the algorithm library

## First implementation

Open **Learn → Courses**. Start a course, resume one or copy an existing release. The starter library includes [Fridrich’s 74 lessons](src/lib/catalog/fridrich.json), [four Roux exercises](src/lib/catalog/roux.json) and [seven Petrus exercises](src/lib/catalog/petrus.json). The latter two teach one example per stage.

The [course reader](src/lib/book.ts) materializes the same format from an offline export, a private draft or an immutable Firestore release. Signed-out users can author and practise locally. Confirming Google sign-in transfers local drafts and attempts to the private account. The **Courses** dialog reads system releases and community listings from Firestore when signed in. Opening a course selects its method for analysis. The installed course stays pinned until the learner opens another version.

## Try a case

Open **Learn → Notation** on any lesson. The scramble starts with a solved cube in the learner’s chosen grip, initially yellow up and green in front. Virtual drills adapt the colours and colour cues while preserving the authored turn sequence. Colour examples below use the default grip. **From solved** goes to that first frame. **Lesson start** jumps to the position the learner sees. Play either track or select a turn to see the position immediately after it. Drag the cube to inspect the result.

For an example, make a new course and choose **Custom scramble**. Enter `U R2` for the scramble and `R2` for the solution. The top layer is still turned at the end. **Solved cube** correctly rejects this, while **Cross** accepts it. With the full cube as the goal, **Use inverse scramble** supplies `R2 U′`. You can also use **Generate from solution** to replace a custom setup with the inverse of your primary solution.

A few cross examples first mix the other pieces to avoid ending on a fully solved cube. The editor shows that sequence and then the inverse solution. Worked examples instead apply Fridrich’s published scramble followed by the specified cross. Editing the worked moves converts the example into one sequence and removes the block markers.

### Vary the starting alignment

In a lesson’s scramble settings, choose **Free face** and use **Preview adjustment** to inspect the four possibilities. The default is **None**. The optional `freeFace` field stores one of `U R F D L B`. The adjustment follows the full setup. For example, U gives the written start, U, U2 or U′. The preview includes the corresponding alignment in the solution. The saved moves stay unchanged.

**Learn** and guided **Practice** keep the written start. **Train** and spaced repetition randomly choose among the alignments that still need solving. Restarting a paused problem keeps its alignment. The recorded start includes the adjustment. All alignments and listed alternatives contribute to the same spaced history. Spaced repetition grades consecutive opening turns of the free face by their net rotation, including any first move on that face in the written solution. Timing and replay retain every turn. A symmetric case such as Line may accept the listed algorithm directly or after aligning U. Unlisted solutions and assisted attempts count as misses.

Each review set can specify a default `badgeGoal` of 1–100 perfect sessions, with five as the fallback. Enrollment stores per-set overrides, grading choices and confirmed targets per sticker variant. Each new attempt records mode, variant, length, badge goal and any timed challenge ID and targets. Replay preserves earlier moving-average grades. New learners start in Correctness and unlock timed modes per variant. Only unassisted listed solutions update averages. A single turn has no TPS. Credit requires a complete, consecutively numbered perfect run under one mode, variant and challenge at the current session length. See [spaced repetition](SPACED_REPETITION_REDESIGN.md).

[Alex’s F2L](src/lib/catalog/alex-f2l.json) uses ordinary review sets for cumulative practice. Each set lists the preceding cards followed by the newly taught mirror group. Both lessons link to that set through `review`. A self-mirroring position uses one card with a reflected alternative. This gives each distinct position the same scheduling weight. Learn can pause at earlier cases by comparing the first two layers’ pieces in all four U positions after each side turn. This works for alternate solutions too.

A step with `showYPrime` offers a rotated demonstration for each F/U solution containing a front turn. In Learn, guided practice and timed training, y′ moves the old front to the right. The viewer rotates the stickers, notation and virtual controls together. Bluetooth events, stored solutions, checkpoints and spaced grading stay in the original centre frame. A regrip adds no turn, graded answer or review card. Spaced presents the original view so the grip cannot give away the case.

For a pair lesson with U free, authors can enable `flexibleInsert`. Spaced then accepts any net U adjustment inside the final R … R′ or F′ … F trigger that solves the actual deal. The written demonstration and guided practice stay exact. The setup still follows a listed solution, including an explicitly listed combined form where applicable.

## Algorithm library

**Case library** opens a searchable grid of the selected course’s lessons. A case keeps its original scramble, preferred demonstration and progress even when two cases use the same moves. Filter by chapter or search the case name, group or any listed solution.

**Algorithms**, **Learn → Courses → Algorithm library** and the editor’s picker all open the same grid. It combines [standalone algorithms](src/lib/catalog/algorithms.json) with primary and alternative solutions from available courses. Filter by category or select a course under **Algorithm source**. The community feed watches the newest 100 editions. Choose **Load older algorithms** for earlier pages. Identical turn sequences appear once. The standalone system library groups 196 named uses into 182 sequences. With the bundled courses the grid offers 273 distinct sequences. The **Same moves** selector retains the matching uses, credits and masks. Search and category filters apply before grouping. For example, **Right insert** and **Insert on the right** both use `R U R′`. Filter by F2L to focus on the pair and white cross. **New algorithm** records a connected cube or accepts typed face turns. Saving requires a name, category and legal moves. It has no stage or solved-state requirement.

Switch between **List** and **Grid** without losing the filters. Each grid card shows the category, starting cube without mirrors, one line of moves and the algorithm name. Pages fit the available window. In a shared room, everyone sees the same page sized to fit all participants’ screens. Longer sequences end in an ellipsis. Hover over a card to play the solution once. The moves scroll to keep the current turn in view and in bold. Moving away restores the starting position. Select a card to see its other uses, step through the moves or practise it. **Back to grid** returns to the selected card. Thumbnails show the authored starting position with the recognition mask by default. **Original** shows all stickers. Random backgrounds apply in the full preview and practice.

In **Method**, select a stage, choose a chapter and use **Add algorithm to this stage**. In **Lessons**, use **Add from library** for a new lesson or **Choose algorithm** for an existing solution. **Fits goal only** checks the chosen stage and starting position. Automatic setups are recomputed for each primary candidate. Custom setups stay fixed. An alternative uses the primary solution’s start.

Each saved edition gets an independent ID. **Edit a copy** creates a new edition. A lesson pins the selected edition’s ID, moves, any custom mask and credits so offline playback and published courses stay reproducible. Editing the moves detaches that solution from the library entry. **Save to algorithm library** saves the new moves independently of the lesson, even when the lesson still needs a different setup. Publishing a course shares its embedded solutions and credits. Publishing an algorithm separately shares the standalone entry.

### Practise with a facelet mask

Open **Edit mask** in the library or lesson editor. Use **Cubies** to select whole pieces or **Facelets** to select individual stickers. The net shows solved positions. Centres stay visible for orientation. **Save mask** saves a private algorithm edition. A lesson can override that selection.

New lessons default to **Goal → Selected facelets**. Each selected position must match its centre at the end. Selecting just the U sticker of the UR edge accepts any U-coloured edge there. Selecting both stickers requires the actual UR edge in the right orientation. The editor checks the scramble and every listed solution against the goal. Choose a stage or a named goal instead to practise a wider target while highlighting only part of it.

Cross highlights both stickers of all four white edges. F2L adds the pair being inserted. A worked example follows each pair as it is placed. Scrambled practice protects all four slots throughout the route. In the library, **Any solution** checks the selected colours and keeps F2L intact for F2L and OLL entries. The same protection applies when using those entries as a lesson’s facelet goal. **Exact moves** rehearses the written sequence. Spaced repetition still requires a listed solution.

In masked lessons and the library, **Line**, **L shape** and **Dot** show just the four U edge stickers plus centres. The second look shows all eight movable U stickers. With the default grip those stickers are yellow. The side colours may change and the first two layers must remain solved. For the corner step of PLL the hidden U edges may permute but must stay oriented.

Change the display in the library, in a lesson, or under **Learn → Courses** for ordinary practice.

- **Masked** follows selected stickers through turns on the cube and its mirrors.
- **Scrambled** varies the other colours while preserving the pattern and any protected layers. **Reshuffle** draws another legal arrangement when one exists.
- **Original** displays the authored case in full colour.

Spaced repetition offers three badges per grading mode. Choose **Masked**, **Full colour** or **Shuffled** before starting. Older sessions recorded with both options enabled count as **Masked** during replay. Masking keeps the recognition pattern and all stickers needed for the goal in colour, including the first two layers in OLL. Spaced opens with **Shuffled** if you chose **Scrambled** in ordinary practice, otherwise **Full colour**. The choice stays fixed for the session. **Train again** restores the reviewed settings.

The [generator](src/lib/facelets.ts) assigns pieces and orientations that preserve the selected colours, equal edge and corner permutation parity, zero net corner twist and even edge flip count. Whole-piece masks can use the existing 20-bit order. Partial masks use the same 54 positions as a method target, with the six centre bits clear. Timed and spaced attempts record the actual deal for scoring and replay. A variation that would invalidate a listed solution falls back to the authored arrangement. Physical solves are unaffected.

## Authoring

1. Select **New course** or **Copy**. Copies get an independent ID, a source reference and separate progress.
2. In **Method**, start from a built-in, private or published method. Edit the snapshot directly, including stage order, target stickers, optional U adjustment, piece tests and permitted comparison moves. The final stage must solve the cube. Replacing a whole method requires remapping lesson targets.
3. In **Lessons**, add chapters, instructions and cases. Choose a method stage or a practice goal. Record an algorithm with a connected cube or enter face turns. **Record from cube** replaces the current algorithm. Two identical quarter turns become a half turn. Review the starting cube and save explicitly.
4. The automatic starting state reverses the primary solution from a solved cube or a specified finish. An explicit setup overrides it. An alternative must work from that same start. Learners can select a preferred algorithm. Worked routes preserve their starting scramble, cross and clip boundaries.
5. Choose the number of successes, completion rule, prerequisite and optional status. A prerequisite must precede its dependent lesson. Free practice stays available. The player awards credit for reaching the target, following along, matching the selected sequence or solving without hints, as configured. Optional lessons do not block completion.
6. Under **Review sets**, choose cards, session length and countdown. The default is 20 problems with a three-second countdown. A lesson can recommend a set even when the lesson itself is outside that set. The scheduler prioritizes execution errors, assisted attempts and slow recognition or execution.
7. Save privately. Publish after sync to make a permanent release readable and copyable by signed-in solvers. Share the ID shown under Community. The same release can teach any number of people.

**Reuse a lesson** copies its algorithm, setup, cues and source attribution from an available course. Open a community course once to install it as a source. Each release embeds its dependencies. Editing the source cannot change a published course. Use the separate solve method editor to publish a method independently.

## Content and evaluation

A course has a stable ID, version, method snapshot, ordered chapters, review sets and optional trigger examples. Each lesson has an ID independent of its title or position. The method’s solve stages and the teaching progression are separate. Fridrich can teach the yellow cross before the yellow face while analysis records a single OLL split.

The [validator](src/lib/validateBook.ts) runs in the editor and in the publisher. It checks IDs, references, bounds, method definitions, prerequisites and turns. It replays every primary and alternative solution, rejecting already-complete starts, early finishes and missed goals. Goals and moves are data. The engine supplies all executable operations. The current vocabulary covers outer face turns in the yellow-up, green-front frame.

### Petrus

The [seven Petrus stages](https://lar5.com/cube/) exercise the distinction between solving a piece, orienting it and placing it. The [method evaluator](src/lib/method.ts) checks a 2×2×2 block, extension to 2×2×3, edge orientation, F2L, corner placement, corner orientation and finish. It compares possible grips for physical solves and uses later boundaries to break ties. A virtual exercise uses its authored frame.

The [edge step](https://lar5.com/cube/fas3.html) preserves the block and checks orientation independently of permutation. In the canonical grip, U and R preserve orientation. The F2L example restricts comparison to U and R turns. Placement accepts twisted corners in their own slots. The sticker-based shortest-path search does not support those two additional piece tests. Analysis shows the measured split and replay and marks the shortest comparison unavailable.

## Storage and authority

| Path | Responsibility |
| --- | --- |
| `system/algorithms` | Administrator-provided system entries with a bundled offline copy. |
| `users/{uid}/algorithms/{id}` | Private algorithm editions. Local entries transfer on confirmed sign-in. |
| `algorithms/{id}` | Immutable community editions. The library shows the latest 100. |
| `users/{uid}/drafts/{id}` | Owner-only saved working copy. A Firestore transaction checks the base version. Conflicting edits remain local and can be saved as a copy. |
| `catalog/{id}` | Latest release metadata, author, system flag and digest. The library lists the most recent 50 entries. Older versions are available by ID. |
| `catalog/{id}/releases/{version}` | Immutable, self-contained JSON payload with a SHA-256 digest. Readers verify the digest and validate the contents. |
| `users/{uid}/enrollments/{id}` | Private resume location, release, preferred algorithms and per-set training options. |
| `users/{uid}/events/{eventId}` | Existing private attempt stream with course, version, step, grading inputs, outcome, timed turns and any spaced run metadata. |
| `users/{uid}/methods/{id}` and `methods/{id}` | Independent private and published solve methods. |

[Publishing](src/lib/account/books.svelte.ts) uses one Firestore transaction to create the release and advance its catalogue entry. The [rules](firestore.rules) require a verified Google account and a matching private draft. They check the owner, version, exact payload, SHA-256 digest, matching metadata and server timestamps across both writes. Clients cannot overwrite a release, roll back the catalogue or assign themselves system status. See the Firebase references for [atomic writes](https://firebase.google.com/docs/firestore/security/rules-conditions#access_other_documents) and [hashing](https://firebase.google.com/docs/reference/rules/rules.hashing).

Firestore treats the JSON as opaque text, limited to 512 KiB. [The app](src/lib/publication.ts) validates the course before publication and again on download, including the lesson goals, method, title and lesson counts. A modified client could publish invalid course data under its own name. Readers reject such releases before installing them.

Profile-specific local storage holds drafts, installed courses, resume positions and pending draft writes. Attempts use desktop SQLite or browser storage. The player never waits on a Firestore call for a turn. A skill key includes the lesson ID, starting position, chosen algorithm, target and grading rule. Reordering and renaming preserve credit. Replacing a solution changes the key. Spaced reports and badges also use the set ID. Scheduling uses the latest 12 observations per matching case and sticker choice across sets, including earlier sets that have since been removed. A local index points to the original attempt records and can be rebuilt from them.

There is no history migration or legacy room protocol. The new reader ignores virtual attempts without course evidence. Prior data is left in place. Shared practice pins an immutable release and derives the board bounds from the course. Realtime Database carries the transient controls. Collaborate mirrors the host’s UI, including draft editing. The host confirms saves and publication.

## Running and testing

The [E2E guide](E2E_GUIDE.md) covers the local Firebase emulators, including the [system seed](tests/firebase/seed.mjs). The checked-in exports provide offline startup and reproducible Nix builds. Production uses Firestore and Realtime Database rules with billing disabled. Follow [production release verification](BACKEND.md#production-release-verification) to install approved system releases and the algorithm library. Community publication needs no Cloud Functions deployment. The seed script explicitly refuses production targets.

## Further work

The current editor uses explicit saves and self-contained copies. It does not yet offer a shared dependency graph, automatic update diffs, independent trigger authoring, or streak and speed thresholds for course completion. System exports ship in the application and are installed separately in production Firestore. A maintainer export flow from production Firestore, catalogue pagination and a larger disk cache would support a larger library.
