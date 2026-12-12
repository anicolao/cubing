# Cubing backend design

**Status** — The desktop app still stores data locally. The Firebase project and Google sign-in provider exist. The rules in this repository run against the emulators. Production databases, database rules deployment, the in-app sign-in flow and synchronization are future work.

The goal is to finish a solve offline, sign in later, and recover the same replay and practice history on a second device. A network outage must never change the time, drop a turn from a recorded attempt or block practice.

## One solve, two data paths

The design borrows the transactional log, versioned codec and disposable live state from Heaven’s Gate. See its `docs/digital-game.md`, `src/lib/backend/repository.ts` and `src/lib/backend/event-codec.ts` in the sibling checkout. Cubing gives each solver a private log. Joining a shared table and anonymous Firebase sign-in have no role in personal backup.

```mermaid
flowchart LR
  BLE[Bluetooth cube] --> R[Rust decoder]
  R --> UI[Local controls and timer]
  UI -->|Completed attempt| SQL[(SQLite log and outbox)]
  SQL --> P[History, stats and replay]
  subgraph Cloud[Only after Google sign-in]
    F[(Cloud Firestore)]
    D[(Realtime Database)]
  end
  SQL -->|Pending events| F
  F -->|Committed revisions| SQL
  R -->|Signed in, live summaries only| D
```

During Sune, a right turn immediately updates the Bluetooth light and local trainer. A signed-in session can also publish a live R. Completing a timed drill records one durable event containing the initial position and the entire timed sequence. The same R in Review lesson can light the indicator but never creates a timed result. A dropped live packet cannot change a replay.

## Identity and ownership

| State | What the solver sees | Persistence and network |
| --- | --- | --- |
| Signed out | Local practice and history | Only the unclaimed local profile. No Firebase initialization, anonymous account, analytics, uploads or live writes. |
| First sign-in | “Sign in with Google to back up your 23 local solves.” Use the actual count and identify the chosen account before attaching records. | After successful sign-in, bind unclaimed events to the Firebase UID and enqueue them in one local transaction. Restore remote history before flushing the queue. Cancellation leaves the local profile intact. |
| Signed in, offline | Local results and a pending count | Persist new events in that UID’s SQLite outbox. Discard live frames. Retry when that same account returns. |
| Signed in, online | History across devices and last successful backup time | Drain the outbox, listen for remote revisions and publish private live updates. |
| Signed out again | A separate local profile | Stop listeners and publishing, remove live presence, invalidate outstanding callbacks and clear credentials. Keep account data and unsent events partitioned by UID. |

A successful sign-in attaches existing local history automatically after the backup disclosure. A second account cannot adopt records already bound to the first one. A sign-out during upload can leave a committed but unacknowledged event. Reconcile its ID on the next sign-in to the original account. An expired token pauses sync and prompts for reauthentication. Never move pending records to a different UID. Keep state scoped to the current UID and a generation counter so a late callback cannot update the next profile.

**Boundaries.** Back up all durable solver data, including old completed attempts, exact replay inputs and portable preferences. Derive lesson progress, times and statistics from the log. Pairing addresses, BLE peripheral IDs, decryption material, OAuth credentials and device permissions stay on that device. Never upload raw packets. Future saved positions, notes and custom lessons need their own versioned event types and rules before those features ship.

### Authentication in the installed app

Use a Google **Desktop** OAuth client belonging to this project for macOS and Linux. Rust starts a single-use listener on a random loopback port, opens Google in the system browser for the user's consent, and uses authorization code flow with PKCE, state and nonce checks. Close the listener on success, cancellation or timeout. Pass the verified Google ID token to Firebase Auth with `GoogleAuthProvider.credential` and `signInWithCredential`. Derive ownership solely from the authenticated UID. Keep tokens out of URLs, logs and SQLite history. Use in-memory Firebase credentials for the first version. A later persistent session should use the OS credential store.

The CLI setup below needs no browser. The interactive consent step belongs to the future user-facing sign-in feature. Register and test the desktop client and its accepted audience before shipping. Use platform-native Google sign-in on phones and tablets. See [Google’s installed-app OAuth flow](https://developers.google.com/identity/protocols/oauth2/native-app) and [Firebase’s credential exchange](https://firebase.google.com/docs/auth/web/google-signin).

## SQLite is the local source for practice

Extend the [current SQLite store](src-tauri/src/main.rs) with a local event log, an outbox, a per-profile contiguous revision cursor and rebuildable views. A single SQLite transaction saves the event, updates the projection and queues it if the profile has an owner. A save error must be visible before reporting success. Rendering, Bluetooth input and timing never await a network call.

1. Upgrade the existing `attempts(id, record)` table in ascending ID order. Decode each [Attempt](src/lib/session.ts), allocate a random 128-bit event ID once and persist a unique source-row mapping. Retain the original table until migration and replay checks pass. Reopening after a crash must resume without duplicates.
2. Preserve the legacy title, starting stickers, mode, lesson mapping and turn timestamps. Pin the original stage/index mapping to stable case IDs. Legacy timestamps measure turns, so store an unknown wall-clock date as null. Never substitute the upload date. Flag corrupt or oversized rows locally and report incomplete backup.
3. Project committed revisions in order, then overlay pending local events once each. Keep the original local order for uncommitted events. Rebuild history and best times by replaying the same pure reducer on restore. The browser preview keeps a separate local test profile.

## Durable Firestore contract

| Path | Contents |
| --- | --- |
| `users/{uid}` | Coordination document with `version: 1`, `revision` and `lastEventId`. Missing means revision zero. |
| `users/{uid}/events/{eventId}` | Immutable event. The client generates the document ID as 32 lowercase hexadecimal digits before saving locally. |

The envelope contains `version`, `revision`, `kind`, `occurredAtMs`, `committedAt` and `body`. The transaction proposes the next revision. A successful server commit confirms that order and resolves `committedAt` from a server timestamp. Use revision for replay order and the original time for dated statistics.

| Version 1 event | Body and reducer effect |
| --- | --- |
| `AttemptRecorded` | `mode` is `physical` or `drill`. Save `caseId` (empty for physical), `title`, `start` and `turns`. The event ID identifies this attempt. Add it to the appropriate history. |
| `PreferenceSet` | The `key` is `mirrors` or `showHints` and the `value` is a boolean. The most recent committed revision for each key wins. |
| `AttemptRemoved` | `attemptId` refers to an earlier recording. Hide it and recompute affected statistics. A tombstone leaves the log intact. Permanent account erasure requires a separate privileged purge including subcollections and live data. |

Encode the starting position as 54 digits in [URFDLB order](src/lib/cube.ts), with 0 through 5 mapping to those faces. The ordered list of `{token, time}` maps preserves quarter turns and original millisecond offsets, including equal timestamps. Derive duration from last minus first. Enforce valid sticker counts, fixed centres, legal tokens, monotonic times and the recorded case goal in the client codec. Keep the original codec and case definitions for old versions. V1 limits attempts to 10,000 turns and checks encoded size before enqueueing. Preserve outliers locally for a later chunked format.

### Append, retry and restore

1. For each pending ID, read the event and account head in one [Firestore transaction](https://firebase.google.com/docs/firestore/manage-data/transactions). If the ID exists, compare the immutable local fields. An exact match acknowledges the prior write. A mismatch stops that item and reports a conflict.
2. Otherwise create the event at revision N+1 and advance the head to N+1 with the same ID atomically. Let a concurrent writer retry using the new head. Keep the same event ID throughout. Two identical solves with different IDs are separate attempts.
3. Confirm the revision in SQLite before clearing the pending flag. Back off with jitter for transient failures. A denied write or invalid document stays visible in the queue. Show the number of pending and blocked records.
4. Restore in pages ordered by revision after the saved cursor. Attach a listener from the last contiguous revision, ignore pending or cache-only snapshots for acknowledgement and deduplicate by ID. Refetch gaps from the server. Stop at a persistent gap or unknown version and keep the last valid projection. Never advance the cursor past it.

For example, a laptop and phone both read revision 18. The phone saves a cross drill at 19. The laptop retries its physical solve at 20 with its original event ID. If the laptop loses the acknowledgement, the next read finds that ID at 20. Both devices end with two new records. Neither depends on which device had the more accurate wall clock.

[Firestore rules](firestore.rules) require a Google-authenticated owner, an immutable event and a matching head change in the same atomic write. Disallow account enumeration and private sharing. The rules check the envelope and bounds. They cannot validate every move inside an arbitrary list or certify a physical solve. These are private practice records. A public leaderboard needs separate verification.

## Transient Realtime Database contract

Each connection writes only its latest frame at `live/{uid}/{session}`. Use a fresh random 32-character lowercase hex session ID per connection. A frame could look like this after server timestamp resolution.

```json
{"version":1,"seq":42,"baseRevision":19,"sentAt":1797072000000,"kind":"turn","move":"R'"}
```

- Publish `ready`, `turn`, `activity`, `heartbeat` or `disconnected`. Include the mapped quarter turn only on a turn. Coalesce movement and gyro activity to at most 15 writes per second, prioritizing turns. Keep one pending frame and no offline backlog. The local indicator still sees every decoded turn.
- Watch `.info/connected`. Register [onDisconnect removal](https://firebase.google.com/docs/database/web/offline-capabilities) before writing each session. Refresh every 10 seconds while active. Remove on orderly close. Reconnect with a new session so delayed cleanup cannot delete its successor.
- Require increasing sequence and nondecreasing committed base revision per session. Use server time and ignore frames older than 45 seconds. Discard frames behind the receiver’s head and catch up Firestore before using a newer revision. A missing sequence is acceptable for this activity display. Never feed remote moves back to the timer.
- [Realtime Database rules](database.rules.json) enforce Google ownership, shape, freshness and ordering. The 45-second window controls display. Sweep expired sessions on the next authenticated connection if cleanup failed. Future shared practice should use separate room paths, explicit membership and a shared copy of the chosen replay. Private logs remain owner-only.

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

**Implementation order**

1. Implement local event migration and deterministic replay. Compare every old attempt to the rebuilt history. Confirm a signed-out session makes zero Firebase requests.
2. Implement Google sign-in against the emulators first. Exercise first import, restore, interrupted upload, UID changes and concurrent devices. Limit the Tauri network policy to the required Firebase endpoints. Verify transport on WebKit and Linux WebKitGTK.
3. Choose production regions before creating storage. The proposed starting pair is [Toronto for Firestore](https://firebase.google.com/docs/firestore/locations) and [Iowa for RTDB](https://firebase.google.com/docs/database/locations). Account for cross-border live traffic. Deploy and verify both rule sets before enabling backup. Confirm the desktop OAuth flow against a test account.
4. Enable private live summaries last. Run the [hardware and emulator checks](E2E_GUIDE.md) before enabling sync by default for signed-in users.
