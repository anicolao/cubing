# Private history and shared rooms

Cubing journals timed turns locally and saves both completed and interrupted attempts. Google sign-in adds a private event log in Cloud Firestore. Realtime Database carries temporary Bluetooth activity and room state. The host times collaborative solves on receipt of each turn. A late room update cannot change a recorded result.

## Sign-in and local profiles

On desktop, [the native callback](src-tauri/src/signin.rs) opens the default browser with `open` on macOS or `xdg-open` on Linux. A temporary loopback listener serves the [Google sign-in page](src-tauri/src/signin.html) at a random path. After [Firebase popup authentication](https://firebase.google.com/docs/auth/web/google-signin), the page posts the Google credential to that path. The listener checks the host, origin and path and times out after three minutes. The credential stays out of the URL. Firebase Auth starts in memory. On confirmation the client enables [local persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence) and remembers the Firebase app name for that project. The SDK manages session credentials.

| State | History and network behaviour |
| --- | --- |
| Signed out | SQLite stores attempts in a local profile. Without a remembered session, Firebase starts only when the user initiates sign-in. |
| Confirming backup | The user sees the verified account and the number of local solves. Choosing another account leaves the solves unclaimed. |
| Signed in | Confirmation assigns all unclaimed solves to the Firebase UID in one SQLite transaction. The trainer loads that account’s records and reconciles its cloud history. |
| Offline during a session | Timed solves still save locally. Backup resumes on reconnect. Reopen or rejoin rooms after a disconnect. |
| Restarted | Restore the confirmed Firebase session and reopen its local profile and private sync. Do not claim new signed-out attempts or drafts or rejoin a room. |
| Signed out again | Clear the remembered session and return to the unclaimed profile. Signing back into the same account recovers its local and pending records. |

SQLite partitions profiles within the app. Anyone with access to the local database file can read it. Older builds lack profile filtering. Avoid downgrading a shared installation. Device addresses, pairing material, permissions and raw Bluetooth packets stay on the device.

## Durable events

The [backup client](src/lib/account/backup.ts) follows the event log pattern in Heaven’s Gate. Each account owns a head at `users/{uid}` and immutable records at `users/{uid}/events/{eventId}`. [Firestore rules](firestore.rules) require Google authentication, UID ownership and a matching atomic head advance for each new event.

### Recording and recovery

The [recorder](src/lib/platform/recording.ts) assigns an ID on the first timed turn and journals the current attempt to profile-specific local storage after each turn. A completed or interrupted recording keeps the ID. The client clears the journal entry only after writing to [SQLite](src-tauri/src/history.rs) on desktop or browser storage in preview. On restart it replays remaining journal entries. Duplicate delivery across a crash between those writes leaves one history row.

Version 1 `AttemptRecorded` includes occurrence time when known, server commit time, revision, mode, case ID, title, initial 54 stickers in URFDLB order and ordered quarter turns with millisecond offsets. Rules cap a recording at 10,000 turns. On restore, the client checks the start, notation and timing and replays completed recordings to check the goal. A partial recording carries `body.interrupted` with a reason of `disconnect`, `gap`, `paused`, `reset` or `restart`. It can stop short of the goal. Older clients that require a completed goal may pause backup upon encountering it.

For drills, `body.training` encodes a JSON array of learning evidence, stage index, lesson index and optional spaced practice details. The first spaced offset measures recognition from reveal. Subsequent offsets add elapsed turn time. The trainer projects completed evidence in chronological order, extending the deck on append and rebuilding when older evidence changes.

### Orientation and position

A signed-in grip change appends a private `PreferenceSet` event with body `{"key":"grip","value":"DF"}` for white up and green front. The two letters name adjacent centre colours in the canonical URFDLB frame (yellow, orange, green, white, red, blue). The default is `UF`. Signed-out choices stay local. Pending choices stay visible offline and the last committed revision wins across devices. An attempt keeps its own `body.grip` so a later preference change leaves replay intact.

GAN position checks start with the device report at connection. The trainer follows subsequent turn reports and watches the move counter for gaps. A user can establish a solved reference for this connection after checking the stickers. The electronics cannot independently verify physical alignment. Robot mounting and personal grip remain separate.

### Synchronization and history

1. Local account rows missing from the confirmed event index form the attempt upload queue. Grip changes have their own durable queue per account.
2. A listener watches the server-confirmed head. The client reads newer revisions in pages of 100 and checks the revision sequence and event identity. Each page commits its recordings, aggregate changes and last confirmed revision together in IndexedDB. Losing the profile checkpoint rebuilds local counts and resumes server replay from revision one.
3. A [transaction](https://firebase.google.com/docs/firestore/manage-data/transactions) checks the next queued ID. Matching events acknowledge a retry. New events advance the head by one. Concurrent devices retry against the latest head. A conflicting ID or gap pauses sync. Open **Rooms** to see pending work or retry. Reconnecting also resumes sync.
4. The [history index](src/lib/platform/history.ts) stores recordings by owner and event ID. Browser preview uses IndexedDB as its local store. Desktop keeps the SQLite archive and imports only rows beyond its durable cursor, 100 at a time. Warm startup reads counters, skill credits, sequence positions and sync metadata. History fetches 50 recordings per request. Replay requests at most 10,000 recent turns for pace estimates.
5. [Spaced practice](src/lib/platform/decks.ts) projects only the chosen set, in chronological batches of 100. The stored averages, card schedule, session reports and cursor advance together. The first view loads 20 reports. Late records, removals or a changed skill list trigger a rebuild of the affected set. Other sets keep their checkpoints.

**Rooms** shows a pending count for history and grip alongside outstanding course drafts, lesson progress, methods, algorithms and scramble positions. **Retry backup** checks the server head and retries queued writes for the current account. A duplicate attempt must match the existing recording. If an ID refers to different data, backup stays paused and both the local and server recordings are preserved. Repeated retries cannot overwrite the server event.

Course drafts use the last confirmed version as a precondition. When two offline devices change the same draft, the first commit keeps the original ID. The second device retains its local draft and marks the conflict in **Rooms** and **Courses**, including after a restart. Choose **Keep both** in **Courses** while online to retrieve the latest original and queue the local edits as a separate private copy. Neither version is published automatically.

The [audit](FEATURE_AUDIT_1.md#design-review) records the broader decision to make every user action replayable. Drafts, room state and other settings still use their existing stores.

## Robot health

The signed-in trainer listens to one private Firestore document at `users/{uid}/robots/{name}`. The key uses the uppercase GAN advertisement, taking the live name in brackets over a cached alias. Adapter IDs vary across platforms. Two robots advertising identical names share a profile within an account.

The version 1 document stores `enabled`, an ordered subset of `RFDLB`. An empty string disables all motors. Only a server-confirmed missing document defaults to all five claws. Pending or cached reads cannot grant initial permission to move. The app pins the loaded selection when connecting. If the selection changes, reconnect before issuing another job. An in-flight job retains its original profile.

Signed-out settings use local storage keyed by the adapter’s robot ID. They stay separate from private account profiles. The trainer writes only explicitly saved settings. The independent bench CLI has no account access.

## Methods and stage analysis

The [method editor](src/lib/methods/Methods.svelte) follows the stage target approach of [BlueRoux’s mask editor](https://github.com/anicolao/blueroux/blob/main/src/routes/(app)/mask_editor/%2Bpage.svelte). This implementation uses one ordered sequence of up to ten targets. Each has a name, a 54-bit sticker mask in URFDLB order and an optional U adjustment. Fixed centres have zero bits. The final target covers all 48 movable stickers exactly.

| Location | Purpose |
| --- | --- |
| Device storage | Profile-specific drafts, selected method and pending draft changes. Confirmation moves signed-out drafts to the account. |
| `users/{uid}/methods/{draftId}` | Private editable definitions. The [library](src/lib/account/library.svelte.ts) reconciles them on sign-in. Concurrent edits to a draft use the last committed write. |
| `methods/{id}` | Immutable public version with the publisher’s UID and a server timestamp. Google sign-in is required for exact ID lookup and catalogue queries of up to 50 entries per page. |
| `AttemptRecorded.body.method` | Optional snapshot of the method ID, name and complete stage definitions. Existing records without a snapshot remain valid. |

The [analyser](src/lib/method.ts) checks the initial cube and each successive position, consuming every consecutive target satisfied at a boundary. It records the first match even if a later move temporarily breaks the stage. A physical scramble and any corrections precede the recorded sequence. Jumping to a split uses the same turn indices as replay. Reanalysis uses a temporary selection and leaves the event unchanged.

### Split comparisons

Like [BlueRoux’s optimizer](https://github.com/anicolao/blueroux/blob/main/src/lib/optimizer/optimizer.ts), the trainer associates legal moves with the transition into each target. The optional `allowed` field contains 18 bits in URFDLB order, with clockwise, counterclockwise and half turns for each face. At least one bit must be set. A missing field means all moves are allowed. Existing snapshots retain their original shape. The same validation applies to drafts, published definitions and recorded snapshots.

For physical solves, analysis detects the opening by its sticker mask. It checks six cross colours for a standard cross or all 24 adjacent side and bottom colour pairs for a Roux first block. It takes the earliest match, preferring the default white cross or red block with white underneath on ties. The solver can override this choice for review. Target masks and the face for an allowed top adjustment rotate together.

For the standard Roux second block and CMLL masks, each turn is checked against all four shared rotations of the two blocks about their common axis. Both blocks must match in the same orientation. A top adjustment is checked after bringing the blocks into the opening frame. The search seeds its reverse tables with the orientation that actually completed the phase. Last six edges still requires a solved cube with all six centres aligned.

Replay uses a separate viewing rotation to put the completed blocks underneath the corners. The same rotation applies to the mirrors, animated turns, recorded and suggested move labels, and displayed move restrictions. Timing, search inputs and stored turns stay in the recorded grip. Changing the view adds no turns.

The [local worker](src/lib/workers/optimizer.worker.ts) builds [pruning tables](src/lib/pruning.ts) for groups of up to four oriented edges or corners. One sticker tracks each fully identified piece. A cross fits in one table with 190,080 reachable states when all moves are allowed. Single-colour requirements use unordered sets of interchangeable stickers. The reverse breadth-first search starts at all acceptable top adjustments and all completions of partially specified sets. It follows inverse permutations even when only one direction is allowed and visits each projected state once.

The [forward search](src/lib/optimizer.ts) starts at the actual split boundary. The largest table distance is a lower bound on the moves left, since one move can help several groups. Iterative deepening rules out each shorter length before accepting a solution. Through eight moves it uses just the groups needed to cover the target. For deeper searches it adds overlapping groups around complete faces to strengthen the bound. When only one spare move remains, a move may preserve a group's distance but cannot increase it. With no spare moves, it must reduce the distance. The worker also remembers fully searched failures near the top of the tree, checking all projected pieces and the previous move on a hash hit. It replays candidates on the original stickers so every group must agree on the same top adjustment.

Opening a replay queues all completed, nonempty phases in one [worker](src/lib/workers/comparisons.ts). The selected phase runs next after any current search. Finishing the queue leaves the worker available for reuse. Its least-recently-used cache holds up to 48 MiB of distance and move arrays keyed by piece kind, group shape, target positions and allowed moves. Starting positions, search paths and turn history stay out of the cache. Leaving replay or changing methods or orientation during a search terminates the worker and discards its tables. A missing reverse path for any group proves the target unreachable. The work limits are 60 million forward node visits and 128 moves of stack space. On interruption the UI reports only distances fully ruled out.

The [pace model](src/lib/pace.ts) uses up to 10,000 recent turns from the active profile. It takes positive intervals within attempts and smooths turn and turn-pair medians toward the personal median. It scales the actual split time by the predicted duration ratio. A double counts as two clockwise gestures for prediction. Timing starts at the first recorded turn, and later stages include the incoming interval. After the first solution, the worker spends up to 50,000 more visits ranking ties within the overall budget. It also checks the recording if it ties and tries swapping adjacent opposite-face moves. Only the move count is guaranteed optimal. Search results and timing profiles stay on device.

## Discovery and control

Signing in does not announce availability. Opening a room creates a random 128-bit ID and publishes one of two ways to find it.

| Visibility | Who can find the room |
| --- | --- |
| Public | All signed-in users can read `lobby/{uid}` in Realtime Database. Each entry includes a chosen label, kind, room ID and heartbeat. Avoid personal details in labels. |
| By email | A verified Google user can retrieve a fresh Firestore document at `availability/{lowercaseEmail}` by exact address. Only the verified address owner can publish it. Rules deny listing the collection. |

Email lookup is unlisted discovery. Any signed-in solver with the room ID can see live room metadata, including participant Firebase IDs. Practice and Watch only are open to those solvers. Collaborate requires per-person approval. Participants never receive direct read access to the host’s Firestore event log or Bluetooth activity path.

The host chooses the access mode when opening the room. End the room to change it.

- **Collaborate** lets approved participants jointly control one ordinary trainer session. Only the host owns the clock, history, method drafts, sequence progress and private backup. Turns from different devices use the host’s arrival clock. A guest can open the host’s history and edit their drafts.
- **Shared practice** uses one [virtual board](src/lib/room.ts) at `rooms/{id}/board`. Every participant can turn it, change the lesson, switch modes and reset. [Realtime Database transactions](https://firebase.google.com/docs/database/web/read-and-write) order concurrent actions. A round number prevents stale turns from carrying over after a reset or case change. Clients replay the same trail of up to 512 quarter turns. Reset to continue. Practice is untimed and creates no personal solve.
- **Watch only** lets the host train normally. Only the host can write `rooms/{id}/screen`. The trainer sends changed frames up to ten times a second with the stickers, title, status or timer and turn count. History and replay send a paused frame. Guests can rotate their own view.

Separate timed boards, racing and scoring are outside this version.

### Collaborator protocol

A guest writes `waiting` at `rooms/{id}/guests/{uid}`. The displayed code is the suffix of their Firebase UID and helps the host identify the request. Only the host can admit the guest by changing that value to `true`. Removing the entry revokes access. Room membership and freshness are checked separately for the workspace. Hosts should confirm the code with the intended participant.

The [host](src/lib/rooms/workspace.ts) publishes a keyed view at `workspaces/{id}/frame`, coalescing changes every 65 ms. Updates replace changed nodes and remove retired ones together. A late joiner receives the current view. The [guest](src/lib/rooms/mirror.svelte.ts) builds allowed controls from structured data, renders cube stickers, motion, focus and camera angles locally, and applies scoped styles from its own build. Use the same build on both devices. The protocol shares the current trainer screen, including content reachable by scrolling, with responsive layout on each client.

Approved guests append input at `workspaces/{id}/actions`. The host consumes and deletes commands in arrival order. Control IDs refer to elements on the current trainer screen or open shared dialog. Private dialogs pause the stream and suppress input. Keep account, pairing, device and room management outside the shared surface. New dialogs must opt in. Mark host-only confirmations and forms with `data-owner`. Guest turns identify the active dialog so delayed preview turns are discarded after close. Camera rotation targets the specific cube by control ID and uses relative drag deltas and page scrolling uses fractions. Network delays affect collaborative timings. There is no independent guest solve or second backup.

## Lifetime and cleanup

[Realtime Database rules](database.rules.json) isolate each solver’s latest activity frame at `live/{uid}/{session}`. Frames include a sequence, base revision, server time and event kind. Turn frames also include the move. The app limits non-turn activity notifications to one per half-second.

The [room client](src/lib/account/liveRooms.svelte.ts) registers [disconnect cleanup](https://firebase.google.com/docs/database/web/offline-capabilities) for live frames, rooms, workspaces, public listings and guest presence. Hosts refresh availability every 20 seconds. The app treats rooms as stale after 45 seconds. Closing a room removes its listing and room state. After an abrupt disconnect, the email lookup document may remain in Firestore. Rules deny other users access 60 seconds after the last update. Expiry limits reads and does not erase the stored address.

## Provisioning and rollout

The Firebase CLI created `cubing-anicolao` and registered the **Cubing** web app. Google sign-in was enabled with the current Firebase operator as the OAuth support contact. No private email or secret is required in Git. [Project aliases](.firebaserc) default to the demo project. These commands inspect the production registration.

```sh
nix develop .#firebase
firebase apps:list --project cubing-anicolao
firebase apps:sdkconfig web 1:1047531843230:web:840804180a52e629b1158f --project cubing-anicolao
```

To reproduce the provider configuration with an authorized CLI session, supply the project's support address through the environment. Only the Auth target is deployed.

```sh
(
  set -eu
  : "${SUPPORT_EMAIL:?Set the Firebase project support contact}"
  dir=$(mktemp -d)
  trap 'rm "$dir/firebase.json" && rmdir "$dir"' EXIT
  node -e 'console.log(JSON.stringify({auth:{providers:{googleSignIn:{
    oAuthBrandDisplayName:"Cubing", supportEmail:process.env.SUPPORT_EMAIL
  }}}}))' > "$dir/firebase.json"
  firebase deploy --project cubing-anicolao --only auth --non-interactive --config "$dir/firebase.json"
)
```

The deployed default Firestore database is in Toronto. The default Realtime Database is in Iowa. The [web configuration](src-tauri/firebase-config.json) identifies the project. Keep service-account credentials out of the client. Firebase Authentication authorizes `localhost` for the desktop callback.

## Production release verification

Run the [emulator suite](E2E_GUIDE.md#firebase-rules) first. For each PR changing rules, deploy the tested targets to `cubing-anicolao` so the PR works against the live backend. Use the authenticated Firebase CLI outside CI. Keep billing disabled and production credentials out of pull requests. For a Firestore-only change run the following commands.

```sh
nix develop .#firebase -c firebase deploy --only firestore:rules --project cubing-anicolao --non-interactive
nix develop .#firebase -c node scripts/release.mjs --verify
```

Use `--only database` for Realtime Database alone or `--only firestore:rules,database` for both. Verification reads back the active Firestore source and Realtime Database rules, then compares each bundled catalogue entry, immutable course release and the system algorithm library with production. It exits with an error on any difference.

For an intentional system content release, bump the version of each changed course, review the mismatches reported by verification and run the installer with an authorized account.

```sh
nix develop .#firebase -c node scripts/release.mjs --install
nix develop .#firebase -c node scripts/release.mjs --verify
```

The [installer](scripts/release.mjs) verifies rules first. It uses a single commit with document preconditions and reads the results back. It refuses to overwrite immutable releases, replace community entries or rewind course versions. Running it again with the same content performs no writes. Emulator seeding uses the same [content checks and writes](scripts/content.mjs) through a separate loopback-only client.


## Scramble sequences and shared times

Physical solves use `body.caseId` for a versioned position ID such as `v1.club.12`. An empty ID identifies a legacy physical solve. Drill IDs are unchanged. Each attempt retains its actual starting stickers and timed turns. The selected sequence is local to the account and device. Missing or invalid selections fall back to `cubing`. Existing single-sequence cursors remain valid.

The next number for each seed is the furthest position among the local bookmarks, the next number after its highest completed solve and any synced progress. Signed-in clients store these numbers in owner-only Firestore documents at `users/{uid}/sequences/v1.{seed}`. Transactions and rules prevent older devices from rewinding progress. Selecting a number further ahead or skipping a scramble also updates the bookmark. A deliberate replay can start earlier without overwriting it. Each robot job keeps its original sequence ID through retries and swaps. Planning a scramble does not count as completing it.

[Version 1](src/lib/scramble.ts) draws bytes from SHA-256 of the UTF-8 position ID, a dot and the decimal block counter starting at zero. The generator rejects excess byte values before reducing modulo the requested range. It shuffles corners and edges, matches permutation parity, and derives the last twist and flip. The slot order in [twoPhase.ts](src/lib/twoPhase.ts) and draw order are part of v1. Give changes to those conventions a new version. The choice of solver and motor route is independent of that ID.

A Google-authenticated solver can explicitly publish a summary at `scrambles/{position}/results/{uid}`. [Rules](firestore.rules) bind the starting stickers, turn count and elapsed time to a private event owned by the writer. The alias is chosen at publication. The account ID and event ID are visible in the shared record. Email, individual turns, timestamps and methods stay private. Anyone signed in with Google who knows or guesses the sequence can read its summaries. The seed is not an access credential. The client shows up to 100 fastest shared times plus the signed-in solver’s own result and checks the starting stickers before comparing. Only the owner can replace or remove their result. These are practice times supplied by clients, with no competition integrity guarantees.
