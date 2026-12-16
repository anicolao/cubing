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

**Learn** and guided **Practice** keep the written start. **Train** and spaced repetition randomly choose among the alignments that still need solving. Restarting a paused problem keeps its alignment. The recorded start includes the adjustment. All alignments and listed alternatives contribute to the same spaced history. A symmetric case such as Line may accept the listed algorithm directly or after aligning U. Unlisted solutions and assisted attempts count as misses.

## Algorithm library

**Algorithms** opens the grid. **Learn → Courses → Algorithm library** opens the list of [standalone algorithms](src/lib/catalog/algorithms.json). Search by move sequence, title or source. Filter by category or by system, community and personal entries. Identical turn sequences appear once. The system library groups 196 named uses into 182 sequences. The **Same moves** selector retains the matching uses, credits and masks. Search and category filters apply before grouping. For example, **Right insert** and **Insert on the right** both use `R U R′`. Filter by F2L to focus on the pair and white cross. **New algorithm** records a connected cube or accepts typed face turns. Saving requires a name, category and legal moves. It has no stage or solved-state requirement.

Switch between **List** and **Grid** without losing the filters. Each grid card shows the category, starting cube without mirrors, one line of moves and the algorithm name. Pages fit the available window. In a shared room, everyone sees the same page sized to fit all participants’ screens. Longer sequences end in an ellipsis. Hover over a card to play the solution once. The moves scroll to keep the current turn in view and in bold. Moving away restores the starting position. Select a card to see its other uses, step through the moves or practise it. **Back to grid** returns to the selected card. Thumbnails show the authored starting position with the recognition mask by default. **Original** shows all stickers. Random backgrounds apply in the full preview and practice.

In **Method**, select a stage, choose a chapter and use **Add algorithm to this stage**. In **Lessons**, use **Add from library** for a new lesson or **Choose algorithm** for an existing solution. **Fits goal only** checks the chosen stage and starting position. Automatic setups are recomputed for each primary candidate. Custom setups stay fixed. An alternative uses the primary solution’s start.

Each saved edition gets an independent ID. **Edit a copy** creates a new edition. A lesson pins the selected edition’s ID, moves, any custom mask and credits so offline playback and published courses stay reproducible. Editing the moves detaches that solution from the library entry. **Save to algorithm library** saves the new moves independently of the lesson, even when the lesson still needs a different setup. Publishing a course shares its embedded solutions and credits. Publishing an algorithm separately shares the standalone entry.

### Practise with a cubie mask

Cross lessons show the six centres and both stickers of each white edge, including edges already in place. F2L adds the pair being inserted. Isolated triggers that work on one slot and preserve the cross use the same mask. When you study the trigger inside a longer algorithm, the lesson’s own stage determines the mask. Even when one half of the pair is already home, both pieces stay visible. In a worked solve the highlight follows each block. In timed practice it advances when the highlighted pieces reach the block’s ending positions. **Scrambled** keeps all four pairs available throughout a worked solve so later inserts still work.

Last-layer recognition uses the group you need to inspect, including pieces that stay put. **Line**, **L shape** and **Dot** show all four yellow edges and grey out the four yellow corners. The second OLL look shows the whole yellow face. In two-look PLL, **Adjacent corners** and **Diagonal corners** grey out the four top edges. In scrambled practice those edges can swap places but stay yellow on top. The final edge step keeps the solved corners and all four edges visible so you can spot a fixed bar. The first two layers stay in colour throughout.

Other automatic masks combine pieces solved in any earlier stage with pieces whose position or orientation changes between the start and end of the algorithm. A single orientation sticker in a stage target doesn’t count as a solved piece. The lesson uses its own setup and method, so the same sequence can have different masks in different courses.

Open **Edit cubie mask** in the library or lesson editor. Select a preset or click a sticker on the solved net to toggle its entire edge or corner. The coloured pieces stay in focus as they move. Centres remain visible for orientation. **Save mask** saves a private edition. A lesson can also override the mask for its own case.

Use **Practice algorithm** to rehearse the exact sequence directly in the library. Connect a cube or use the turn buttons. **Try again** starts a fresh repetition. These quick repetitions are untimed. Open a course for timed practice and spaced repetition.

F2L also offers **Any solution**. It accepts a different sequence when the cross and all four slots are solved. **To finish** lists the remaining slots. The display mask determines visibility independently of the goal. Even with a custom mask, scrambled backgrounds vary only the remaining top-layer pieces for F2L.

Set **Other cubies** in the library to preview the three options. In **Learn → Courses**, the same setting applies to the current training session, including spaced practice. **Learn → Notation** also lets you change it on an existing lesson.

- **Masked** greys out unselected cubies in the cube and mirrors.
- **Scrambled** varies the unselected pieces while preserving every selected sticker. **Reshuffle** draws another background. At least two unselected edges or two unselected corners are needed to vary a legal cube.
- **Original** displays the authored case in full colour.

The [background generator](src/lib/focus.ts) preserves permutation parity, total corner twist and edge flip parity. It assigns a fixed replacement to each unselected cubie before applying the setup. Each turn carries that replacement with the cubie. Scoring, saved attempts and history replays use the original exercise. A successful repetition can therefore finish with the unselected pieces still scrambled. Physical solves are unaffected.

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
| `users/{uid}/enrollments/{id}` | Private resume location, release and preferred algorithms. |
| `users/{uid}/events/{eventId}` | Existing private attempt stream with course, version, step, grading inputs, outcome, timed turns and any spaced run metadata. |
| `users/{uid}/methods/{id}` and `methods/{id}` | Independent private and published solve methods. |

[Publishing](src/lib/account/books.svelte.ts) uses one Firestore transaction to create the release and advance its catalogue entry. The [rules](firestore.rules) require a verified Google account and a matching private draft. They check the owner, version, exact payload, SHA-256 digest, matching metadata and server timestamps across both writes. Clients cannot overwrite a release, roll back the catalogue or assign themselves system status. See the Firebase references for [atomic writes](https://firebase.google.com/docs/firestore/security/rules-conditions#access_other_documents) and [hashing](https://firebase.google.com/docs/reference/rules/rules.hashing).

Firestore treats the JSON as opaque text, limited to 512 KiB. [The app](src/lib/publication.ts) validates the course before publication and again on download, including the lesson goals, method, title and lesson counts. A modified client could publish invalid course data under its own name. Readers reject such releases before installing them.

Profile-specific local storage holds drafts, installed courses, resume positions and pending draft writes. Attempts use desktop SQLite or browser storage. The player never waits on a Firestore call for a turn. A skill key includes the lesson ID, starting position, chosen algorithm, target and grading rule. Reordering and renaming preserve credit. Replacing a solution changes the key. Spaced statistics also use the set ID.

There is no history migration or legacy room protocol. The new reader ignores virtual attempts without course evidence. Prior data is left in place. Shared practice pins an immutable release and derives the board bounds from the course. Realtime Database carries the transient controls. Collaborate mirrors the host’s UI, including draft editing. The host confirms saves and publication.

## Running and testing

The [E2E guide](E2E_GUIDE.md) covers the local Firebase emulators, including the [system seed](tests/firebase/seed.mjs). The checked-in exports provide offline startup and reproducible Nix builds. Production uses Firestore and Realtime Database rules with billing disabled. Follow [production release verification](BACKEND.md#production-release-verification) to install approved system releases and the algorithm library. Community publication needs no Cloud Functions deployment. The seed script explicitly refuses production targets.

## Further work

The current editor uses explicit saves and self-contained copies. It does not yet offer a shared dependency graph, automatic update diffs, independent trigger authoring, or streak and speed thresholds for course completion. System exports ship in the application and are installed separately in production Firestore. A maintainer export flow from production Firestore, catalogue pagination and a larger disk cache would support a larger library.
