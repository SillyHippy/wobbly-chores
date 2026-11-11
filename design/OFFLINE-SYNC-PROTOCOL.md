# Offline Sync Protocol — Intent-Replay Sync
**Project:** Wobbly Chores (Kids Chore Chart + Virtual Pet) · **Date:** 2026-11-11
**Status:** Design proposal, pre-P1 · **Companion docs:** `SECURITY-AND-AUTH.md`, `CAPACITOR-MOBILE-SPEC.md`
**Grounded in:** `SPEC.md` §2/§4/§8/§9/§11, `BUILD-PLAN.md` M4, `DESIGN-ANNEX.md`

---

## 1. The one decision that shapes everything

**The client never syncs state. It syncs intents, and the server is the only writer of truth.**

Every other choice in this document follows from that. It matters because this app mints
money (Store Coins), ranks children (tiers), and pays out real cash. A last-write-wins merge
on a points ledger is a way to lose money silently, and a CRDT is the wrong tool: the domain
has no need for concurrent commutative edits, it has a need for *one* authority to decide.

Concretely:

| Data | Direction | Merge policy |
|---|---|---|
| Chore definitions, config, timezone, store catalog, secret codes | server → client only | **Server wins.** Client copy is a read cache with a version. |
| Claims, check-ins, feed/buy actions, code redemptions, admin edits | client → server as *intents* | **Server state machine.** Client may not assert a resulting state. |
| Ledger, EP/SC balances, tier, streaks, pet stage | server → client only | **Derived server-side.** Client caches for display, labelled "as of". |
| Cosmetic prefs (theme, selected pet, outfit) | either | **LWW** with server-stamped `updated_at`, `client_seq` tiebreak. No economic value, so LWW is safe here and only here. |

No CRDT library, no `lastModified` sweep, no merge functions with case analysis. One write-ahead
log of intents per device, one idempotent server endpoint, one reconciliation rule:
**on conflict, discard the local optimistic row and adopt the server row.**

### Why not "just retry on reconnect"
Because retry alone double-pays. A kid taps Claim on the bus with no signal, force-quits, the
app flushes at home, the response is lost in a tunnel, and the flush runs again. `SPEC.md` §4.9
already demands idempotency — this document is the mechanism that delivers it (§7).

---

## 2. Offline capability matrix

This is the contract. Anything not listed here is assumed online-only.

| Affordance | Offline | Behaviour |
|---|---|---|
| View today's chores / job board | ✅ | Cached; stale-flagged after 24 h |
| Chore detail, steps, focus mode | ✅ | Pure local render |
| Claim a chore (checklist submit) | ✅ queued | Points **held** server-side on flush |
| Daily check-in | ✅ queued | Streak computed server-side; flame is optimistic |
| Tap-to-pet, hearts, poses | ✅ | Local animation, no server op |
| Feed pet (SC) | ⚠️ provisional | Balance pre-checked locally, may revert |
| Buy store item | ⚠️ provisional | Same as feed; revocable |
| Attach photo to a claim | ✅ queued blob | Uploaded on reconnect, decoupled from claim |
| Redeem secret code | ⚠️ provisional | Capped at 3 pending, reversed if invalid (§9.3) |
| **Card draw / gacha** | ❌ **online only** | Server RNG + pity counter must not be client-side |
| **AI pet chat** | ❌ online only | Needs the provider |
| Admin review queue *view* | ✅ | Cached snapshot, timestamped |
| Admin approve / send-back | ⚠️ queued | Server mutation; prefer online, queued if not |
| Admin chore/store edit | ⚠️ queued w/ version check | 409 on stale version → diff UI |
| Streak / "chores close at 8!" reminders | ✅ | **Local notifications**, not push (see CAPACITOR §6) |

The two hard "no" rows are deliberate. Shipping gacha offline means shipping the RNG to the
client, which is both a fairness problem and a `SPEC.md` §5 violation ("code = server-side RNG").

---

## 3. Local store (IndexedDB via Dexie)

One database, `wobbly`, versioned by Dexie's own schema version. Every table is either
**authoritative-from-server** (cache) or **client-owned** (`outbox`, `attachments`).

```ts
// client/src/db/schema.ts
import Dexie, { type Table } from 'dexie';

export type Role = 'kid' | 'teen' | 'admin';

export interface Meta { key: string; value: unknown }

export interface UserRow {
  id: string; username: string; display_name: string; role: Role;
  avatar_id: string; color: string; version: number;
  cached_balance?: { ep: number; sc: number; held: number; as_of: string };
}

export interface ChoreRow {
  id: string; title: string; emoji: string; room_tag: string;
  points_base: number; deep_clean_bonus: number;
  deep_clean_tasks: string[]; detailed_instructions: string;
  steps: string[]; is_daily: 0 | 1; big_chore: 0 | 1;
  active: 0 | 1; version: number; updated_at: string;
}

export type ClaimState =
  | 'local_draft' | 'queued' | 'pending' | 'approved'
  | 'sent_back' | 'cancelled' | 'rejected' | 'conflict' | 'needs_attention';

export interface ClaimRow {
  id: string;                    // client-minted UUID, stable across retries
  user_id: string; chore_id: string;
  day: string;                   // YYYY-MM-DD in FAMILY tz — server recomputes
  checklist_ack: string[];       // step ids/text the kid ticked
  deep_clean: 0 | 1;
  note?: string;
  attachment_ids: string[];      // client-minted attachment UUIDs
  state: ClaimState;
  points_held: number;           // 0 until server answers; then authoritative
  chore_version: number;         // version the kid saw — server detects staleness
  sendback_count: number;
  server_row?: unknown;          // last authoritative snapshot, verbatim
  optimistic: 0 | 1;             // 1 = never confirmed by server
  updated_at: string;
}

export interface AttachmentRow {
  id: string;                    // client-minted UUID == idempotency key
  claim_id: string;
  blob: Blob;                    // already EXIF-stripped + re-encoded (SECURITY §9)
  mime: string; width: number; height: number; bytes: number;
  sha256: string;
  state: 'local' | 'uploading' | 'uploaded' | 'failed';
  remote_url?: string;
  created_at: string;
}

export interface PetRow {
  id: string; user_id: string; species: string; name: string;
  stage: 'baby' | 'teen' | 'adult' | 'elite';
  ep: number; hunger: number; skeleton: 0 | 1;
  outfit: Record<string, string>; version: number;
}

export type OpType =
  | 'claim.submit' | 'claim.cancel' | 'checkin' | 'pet.feed' | 'pet.interact'
  | 'store.buy' | 'code.redeem'
  | 'admin.claim.approve' | 'admin.claim.sendback'
  | 'admin.chore.upsert' | 'admin.chore.delete'
  | 'admin.points.adjust' | 'admin.code.create'
  | 'prefs.update' | 'attachment.upload';

export interface OutboxRow {
  seq?: number;                  // auto-increment: gives strict FIFO
  op_id: string;                 // UUID == Idempotency-Key
  type: OpType;
  entity: string; entity_id: string;
  payload: unknown;
  dep: string | null;            // op_id that must resolve first
  state: 'ready' | 'blocked' | 'inflight' | 'done' | 'rejected' | 'needs_attention';
  attempts: number;
  next_attempt_at: number;       // epoch ms
  last_error?: string;
  reversible: 0 | 1;             // provisional ops the UI may have to undo
  created_at: string;
}

export interface ConflictRow {
  id: string; op_id: string; entity: string; entity_id: string;
  local: unknown; server: unknown; reason: string; created_at: string;
}

class WobblyDB extends Dexie {
  meta!: Table<Meta, string>;
  users!: Table<UserRow, string>;
  chores!: Table<ChoreRow, string>;
  claims!: Table<ClaimRow, string>;
  pets!: Table<PetRow, string>;
  nudges!: Table<{ id: string; body: string; read: 0 | 1; created_at: string }, string>;
  attachments!: Table<AttachmentRow, string>;
  outbox!: Table<OutboxRow, number>;
  conflicts!: Table<ConflictRow, string>;

  constructor() {
    super('wobbly');
    this.version(1).stores({
      meta:        'key',
      users:       'id, username, role',
      chores:      'id, active, room_tag, is_daily',
      claims:      'id, user_id, [user_id+day], state, chore_id, [state+updated_at]',
      pets:        'id, user_id',
      nudges:      'id, read, created_at',
      attachments: 'id, claim_id, state',
      outbox:      '++seq, op_id, state, [state+next_attempt_at], entity_id',
      conflicts:   'id, op_id, entity_id',
    }).upgrade(async () => { /* migrations land here; never drop the outbox */ });
  }
}
export const db = new WobblyDB();
```

Design notes that are load-bearing:

1. **`outbox.seq` is `++` auto-increment, not a timestamp.** Two ops written in the same
   millisecond still order deterministically. Clock changes can't reorder the queue.
2. **`claims.id` is minted on the client and never regenerated.** It is both the primary key
   and the idempotency key for the op. Retrying cannot create a second claim.
3. **`optimistic` is a column, not a flag on the UI.** Any row with `optimistic = 1` must
   render differently (dimmed + "saving…") and must never be summed into a balance the kid
   sees as final.
4. **`server_row` stores the authoritative object verbatim.** Conflict UI and debugging both
   need the raw shape; re-deriving it from columns loses fields and invites drift.

### 3.1 Atomic write

The single most important transaction in the app: mutate the local row **and** append the
outbox op in one IndexedDB transaction. If these ever diverge you get a claim with no intent
(silently lost) or an intent with no claim (server rejects, user confused).

```ts
export async function queueClaim(input: NewClaimInput) {
  const claim: ClaimRow = {
    ...input, id: crypto.randomUUID(),
    state: 'queued', optimistic: 1, points_held: 0,
    sendback_count: 0, updated_at: new Date().toISOString(),
  };
  await db.transaction('rw', db.claims, db.outbox, async () => {
    await db.claims.put(claim);
    await db.outbox.add({
      op_id: crypto.randomUUID(), type: 'claim.submit',
      entity: 'claim', entity_id: claim.id,
      payload: { claim_id: claim.id, chore_id: claim.chore_id,
                 checklist_ack: claim.checklist_ack, deep_clean: claim.deep_clean,
                 day: claim.day, chore_version: claim.chore_version,
                 attachment_ids: claim.attachment_ids },
      dep: null, state: 'ready', attempts: 0, next_attempt_at: 0,
      reversible: 0, created_at: claim.updated_at,
    });
  });
  void sync.flush();               // fire and forget; failure is fine
  return claim;
}
```

---

## 4. Sync engine

### 4.1 Loop

```
trigger: app foreground · resume · 'online' event · 30 s timer (foreground only)

  1. PUSH   outbox rows where state='ready' AND next_attempt_at <= now
            → POST /sync/push (≤25 ops) → reconcile each result
            → repeat until the ready queue is empty or a transport error occurs
  2. PULL   always after a successful push, and every 15 s while foregrounded
            → GET /sync/pull?cursor=N → apply in one transaction → bump cursor
  3. IDLE   no timer, no polling, no sockets. Background = fully asleep.
```

Push-before-pull is not cosmetic: reading state back before local intents land briefly
resurrects a stale row and makes the board flicker.

Rules:

- **One flush at a time, process-wide.** A module-level `flushing` promise, not a boolean —
  `visibilitychange` + `resume` + timer fire together on iOS and will double-send otherwise.
- **Bounded batch.** 25 ops or 2 MB per push, whichever first.
- **Stop on network error, continue on op error.** A failed op is a data problem; a failed
  socket is a transport problem. Never abort the whole batch because op #3 was rejected.

```ts
class SyncEngine {
  private flushing: Promise<void> | null = null;
  private backoff = { attempt: 0, nextAt: 0 };

  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = this.run().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  private async run() {
    if (!navigator.onLineByProbe()) return;      // real probe, not navigator.onLine
    if (Date.now() < this.backoff.nextAt) return;

    try {
      await this.push();
      await this.pull();
      this.backoff = { attempt: 0, nextAt: 0 };
    } catch (e) {
      const a = ++this.backoff.attempt;
      const base = Math.min(1000 * 2 ** (a - 1), 300_000);       // 1s → 5min cap
      this.backoff.nextAt = Date.now() + base / 2 + Math.random() * (base / 2); // full jitter
    }
  }

  private async push() {
    for (;;) {
      const batch = await db.outbox
        .where('state').equals('ready')
        .filter(o => o.next_attempt_at <= Date.now())
        .limit(25).toArray();
      if (!batch.length) return;

      await db.outbox.bulkUpdate(batch.map(o => ({ key: o.seq!, changes: { state: 'inflight' } })));

      let results: OpResult[];
      try {
        results = await api.post('/sync/push', {
          device_id: Device.id,
          ops: batch.map(o => ({ op_id: o.op_id, type: o.type,
                                 entity: o.entity, entity_id: o.entity_id,
                                 payload: o.payload })),
        });
      } catch (err) {
        await db.outbox.bulkUpdate(batch.map(o => ({ key: o.seq!, changes: {
          state: 'ready', attempts: o.attempts + 1,
          next_attempt_at: Date.now() + retryDelay(o.attempts + 1),
          last_error: String(err),
        }})));
        throw err;                       // transport failure → backoff whole loop
      }
      await this.reconcile(batch, results);
    }
  }
}
```

### 4.2 Retry policy

| Condition | Behaviour |
|---|---|
| Transport error / 5xx / 429 | Retry, exponential 1s → 5min, full jitter, honour `Retry-After` |
| `applied` / `duplicate` | Delete from outbox (prune tombstone after 24 h) |
| `rejected` (4xx, non-retryable) | Terminal. Move to `needs_attention`, surface a banner |
| `conflict` | Adopt `server_row`, drop optimistic state, record `ConflictRow` |
| 10 attempts on one op | Park it in `needs_attention`; never silently discard |
| `401` | Refresh access token once; if refresh fails → soft lock, keep outbox intact |

"Never silently discard" is a product requirement, not hygiene. A claim that vanishes is a kid
who did the dishes for nothing, and that is the one failure mode that kills the app's trust.

### 4.3 Dependency ordering

Only one dependency exists today: `attachment.upload` should ideally precede the claim that
references it. It is a **soft** dependency — the claim is accepted with `attachment_ids` that
have not arrived, because a photo should never block a payment (§9). So `dep` is reserved for
future use (e.g. `store.buy` → `prefs.update` of the equipped item) and the current engine
may leave it `null` everywhere.

---

## 5. Wire protocol

All under `/api/v1`. Bearer auth (see SECURITY §5). JSON, `gzip`/`br` on responses.

### 5.1 Pull

```
GET /api/v1/sync/pull?cursor=1841&limit=500
```
```jsonc
{
  "server_time": "2026-11-11T18:04:12.913Z",
  "cursor": 2093,                    // new cursor == max seq included
  "has_more": false,
  "reset_required": false,           // true → client nukes cache, keeps outbox
  "family_tz": "America/Chicago",
  "config_version": 41,
  "changes": [
    { "seq": 1842, "entity": "chore", "entity_id": "ch_9f2", "op": "upsert",
      "version": 7, "payload": { "id": "ch_9f2", "title": "Wipe kitchen counters", "...": "" } },
    { "seq": 1843, "entity": "claim", "entity_id": "cl_77a", "op": "upsert",
      "version": 3, "payload": { "id": "cl_77a", "state": "approved", "points_held": 45 } },
    { "seq": 1844, "entity": "chore", "entity_id": "ch_old", "op": "delete", "version": 9 }
  ]
}
```

- **One global cursor**, not one per table. One integer to store, one integer to compare, and
  ordering across entities is preserved (needed for the change_log audit story).
- **Tombstones are explicit rows** (`op: "delete"`). A deleted chore must disappear from the
  board; absence of a record is not a signal in an incremental protocol.
- **`payload` is a full snapshot**, not a patch. Patches plus out-of-order delivery is a bug
  farm for negligible bandwidth on a family LAN-scale dataset.
- Client applies changes inside one transaction, then writes `cursor` — if it crashes mid-apply
  the transaction rolls back and the cursor is untouched, so the same page replays cleanly.

### 5.2 Push

```
POST /api/v1/sync/push
Idempotency-Key: <op_id>            // also per-op inside the body for batch
```
```jsonc
{ "device_id": "dv_01", "ops": [ { "op_id": "…", "type": "claim.submit",
    "entity": "claim", "entity_id": "…", "payload": { } } ] }
```
```jsonc
{
  "server_time": "2026-11-11T18:04:13.001Z",
  "cursor": 2091,                    // so a push can also advance the pull cursor
  "results": [
    { "op_id": "…", "status": "applied",  "entity": "claim", "entity_id": "…", "version": 2,
      "server_row": { "state": "pending", "points_held": 45 } },
    { "op_id": "…", "status": "duplicate", "server_row": { "…": "…" } },
    { "op_id": "…", "status": "conflict",  "reason": "claim_already_taken",
      "server_row": { "id": "cl_other", "user_id": "u_jackson", "state": "pending" },
      "suggest": [ { "chore_id": "ch_12", "title": "Take out recycling" } ] },
    { "op_id": "…", "status": "rejected", "code": "chore_inactive",
      "message": "That chore was retired." }
  ]
}
```

`server_row` in the response is the whole point: reconciliation never needs a follow-up GET.
A push-only flush leaves the client fully consistent.

### 5.3 Attachments

Two-step, deliberately decoupled from claims:

```
POST /api/v1/attachments/:id      (multipart or raw body, Idempotency-Key = :id)
→ 201 { id, sha256, width, height, url }
```
`:id` is the **client-minted UUID**. The server upserts on it, so a retried upload is a no-op
and never produces a duplicate object. Storage: filesystem under the VPS data dir, row in
SQLite. Serving goes through `GET /api/v1/attachments/:id?u=<userId>&e=<exp>&s=<sig>` — an
HMAC-signed, 5-minute, user-bound URL, because `<img>` cannot carry a Bearer header
(`SECURITY` §9.4).

---

## 6. Server schema for sync

SQLite, one append-only log. Every mutation path writes a `change_log` row in the same
transaction as the domain write.

```sql
CREATE TABLE change_log (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  entity     TEXT    NOT NULL,
  entity_id  TEXT    NOT NULL,
  op         TEXT    NOT NULL CHECK (op IN ('upsert','delete')),
  version    INTEGER NOT NULL,
  payload    TEXT,                       -- NULL for deletes
  actor_id   TEXT,
  created_at TEXT    NOT NULL
);
CREATE INDEX idx_change_seq    ON change_log(seq);
CREATE INDEX idx_change_entity ON change_log(entity, entity_id, seq DESC);

CREATE TABLE idempotency (
  key         TEXT PRIMARY KEY,          -- op_id
  actor_id    TEXT NOT NULL,
  response    TEXT NOT NULL,             -- verbatim JSON returned the first time
  status      INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE claims (
  id             TEXT PRIMARY KEY,       -- client-minted
  user_id        TEXT NOT NULL,
  chore_id       TEXT NOT NULL,
  day            TEXT NOT NULL,          -- family-tz date, server-computed
  state          TEXT NOT NULL,
  points_held    INTEGER NOT NULL DEFAULT 0,
  points_paid    INTEGER NOT NULL DEFAULT 0,
  deep_clean     INTEGER NOT NULL DEFAULT 0,
  chore_version  INTEGER NOT NULL,
  sendback_count INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  created_at     TEXT NOT NULL,
  decided_at     TEXT,
  decided_by     TEXT
);
-- Exactly one open claim per (user, chore, day): kills double-pay on replay.
CREATE UNIQUE INDEX ux_claim_open
  ON claims(user_id, chore_id, day) WHERE state IN ('pending','approved');
-- Exactly one open claim per chore per day, household-wide (config: claim_exclusivity).
CREATE UNIQUE INDEX ux_claim_chore_day
  ON claims(chore_id, day) WHERE state = 'pending';
```

The two partial unique indexes are the enforcement layer. Do not replace them with a
"check then insert" — that has a race window at exactly the moment two kids grab the same
bounty from two phones.

`ux_claim_chore_day` **is** the `claim_exclusivity = true` decision (§15.1). Turning the flag off
is a migration that drops this index, not a runtime toggle — a partial index can't read a config
row, and a runtime check would reintroduce the race it exists to close. Decide once, at M4.

**Retention & compaction.** `change_log` keeps 30 days. A nightly job deletes rows below
`min(cursor of every active device session)`, and any device whose cursor falls below the
retained floor receives `reset_required: true` and re-bootstraps with a full snapshot. That
device keeps its outbox — intents survive a resync, caches do not.

---

## 7. Idempotency: two independent layers

Both layers exist because they fail differently.

| Layer | Mechanism | Catches |
|---|---|---|
| **Request** | `op_id` → `idempotency` table, response replayed verbatim | Lost response, retry after timeout, app kill mid-flush |
| **Domain** | Natural keys: `claims(user_id, chore_id, day, state)` unique partial index; `attachments.id` PK; `code_redemptions(code_id, child_id)` unique | A *second, different* op expressing the same real-world act (e.g. two devices of one kid) |

Layer 1 alone misses the two-devices case (different `op_id`s, same act). Layer 2 alone
misses the lost-response case (the client would get a 409 where it should get its original
200). Together they make replay safe regardless of how many times, from how many devices.

Server handler shape:

```ts
async function handleOp(op: Op, actor: Actor, db: DB): Promise<OpResult> {
  const prior = db.get('SELECT response, status FROM idempotency WHERE key = ?', op.op_id);
  if (prior) return { ...JSON.parse(prior.response), status_override: 'duplicate' };

  return db.transaction(() => {
    const result = APPLY[op.type](op, actor, db);      // throws OpError on reject/conflict
    db.run('INSERT INTO idempotency(key,actor_id,response,status,created_at) VALUES (?,?,?,?,?)',
           op.op_id, actor.id, JSON.stringify(result), 200, nowIso());
    if (result.change) db.appendChangeLog(result.change, actor.id);
    return result;
  })();
}
```

---

## 8. Conflict taxonomy — the reconciliation table

Every row here is a real sequence that will happen in a house with five phones.

| # | Scenario | Server outcome | Client reconciliation |
|---|---|---|---|
| C1 | Two kids claim the same bounty offline; both flush | First `applied`; second `conflict: claim_already_taken` + `suggest[]` | Drop optimistic row, toast "Jackson grabbed that one — here are 3 others", offer re-claim |
| C2 | Same kid, two devices, same chore, same day | Second `conflict`, same as C1 but message is "already claimed on your other device" | Adopt server row by natural key, delete dup |
| C3 | Kid claims; admin retires the chore while offline | `rejected: chore_inactive` | Row → `needs_attention`, banner "1 claim needs a look" |
| C4 | Kid claims at old price; admin edited points meanwhile | `applied`, priced at **server's** current row, `chore_version` recorded | Update `points_held` from `server_row`; if delta > 20% show "this chore is worth 30 now, not 45" |
| C5 | Kid claims; admin approves while the kid's device is offline; kid also queued a cancel | `conflict: claim_already_decided`, `server_row.state = approved` | Adopt approved, discard cancel, play the confetti — the kid wins |
| C6 | Kid submits a code offline that was already redeemed | `applied` transitionally, then ledger reversal event in the same response | Animation downgrades to "that one was already found 🕵️", points never shown as spendable |
| C7 | Admin A and Admin B edit the same chore offline | Second gets `conflict: version_mismatch` + both rows | Diff sheet: "Kimberly changed this 4 minutes ago", keep-mine / keep-theirs per field |
| C8 | Buy an item that sold out / was delisted | `rejected: item_unavailable`, no charge | Item greys out, SC balance unchanged (never optimistically debited for real) |
| C9 | Feed pet with SC while another device already spent the balance | `rejected: insufficient_funds` | Revert optimistic debit with a gentle "not enough coins yet" |
| C10 | Same check-in from two devices | Layer-2 unique `(user_id, day, kind='checkin')` → `duplicate` | Idempotent, no double streak |
| C11 | Device clock is wrong by 3 days when the claim is queued | Server recomputes `day` from family tz + `server_time` | Silent correction; if the corrected day differs, show "counted for Tuesday" |

### 8.1 The one rule for implementing these

The client must have **no merge logic**. Each of C1–C11 is: server sends `server_row` (or an
error code), client replaces the local row wholesale and renders the server's state. Merge
code is where money bugs live. Resist the urge to be clever about "preserving the kid's note".

---

## 9. Attachments and photos in the queue

> **Scope note:** `SPEC.md` §4 deliberately has *no* photo proof for P1 — adults inspect.
> This pipeline exists because the brief requires it and because three real uses arrive
> anyway: send-back evidence ("here's the floor now"), deep-clean specials (P2), and
> optional secret-code discovery photos. Build it feature-flagged (`features.attachments`),
> off by default in P1.

### 9.1 Capture → queue → upload

```
Camera (native or <input capture>)
   → decode, apply EXIF orientation, downscale to 1600px long edge, JPEG q0.82
   → metadata is now gone (canvas/OffscreenCanvas re-encode drops EXIF/XMP/IPTC/GPS)
   → Blob in IndexedDB `attachments` + `attachment.upload` in outbox   (one transaction)
   → claim payload carries attachment_ids[] immediately
   → on flush: POST /attachments/:id  → server re-encodes again (never trust the client)
```

Client-side stripping is done in a **worker** so a 12 MP photo doesn't jank the tap animation:

```ts
// client/src/media/strip.ts — runs in a Worker
export async function stripAndEncode(file: File, maxEdge = 1600, q = 0.82) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: q });
  return { blob, width: w, height: h, sha256: await sha256Hex(await blob.arrayBuffer()) };
}
```

`imageOrientation: 'from-image'` bakes rotation into pixels, which is required because
re-encoding discards the orientation tag — skip it and every portrait photo lands sideways.

### 9.2 Queue budget

| Limit | Value | Why |
|---|---|---|
| Max queued photos | 20 | ~8 MB at target size; below iOS eviction pressure |
| Max bytes queued | 25 MB | Hard stop with a "connect once to clear photos" banner |
| Per-photo ceiling | 8 MB input, 400 KB output | Reject decompression bombs server-side too |
| Eviction | Synced blobs deleted immediately after `uploaded` | The blob is the only large object in the DB |
| Ordering | Photos upload in their own lane, not blocking claims | A payment must not wait on a JPEG |

### 9.3 Provisional redemptions (the one optimistic *credit*)

Secret codes are the only case where the client shows points before the server agrees, because
the kid is standing in a dusty room holding a paper slip and the wifi is bad.

- Cap: **3 pending provisional redemptions** per user; the 4th requires connectivity.
- Each shows the celebration with a "checking…" chip and the total excludes them from
  spendable SC until confirmed.
- On flush the server validates (atomic, single-use). Invalid → a reversal event
  (`ledger.kind = 'reversal'`, references the redemption) and a gentle message. Never a
  silent subtraction.

---

## 10. Time, timezone, and clock skew

`SPEC.md` §4.10 and red #11: all day/month boundaries use the family IANA timezone, never UTC
and never the device clock alone. The device clock is a UI hint; the server is the calendar.

```ts
// client/src/time.ts
let anchor = { perf: performance.now(), wall: Date.now() };
let clockOffset = 0;                    // ms, from last sync: server_time - Date.now()

export const serverNow = () => Date.now() + clockOffset;

export function familyDay(ts = serverNow(), tz = FAMILY_TZ): string {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ts));
  const g = (t: Intl.DateTimeFormatPartTypes) => p.find(x => x.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

/** Detect a wall-clock jump (manual change, DST edge, device resume). */
export function clockJumped(): boolean {
  const expected = anchor.wall + (performance.now() - anchor.perf);
  return Math.abs(Date.now() - expected) > 5 * 60_000;
}
```

Rules:

1. **`day` is advisory on the wire.** The server always recomputes it from
   `server_time` + `family_tz` and returns the authoritative value (C11).
2. **Never derive a day key from `toISOString()`.** That is UTC and will roll the day at
   6–7 pm in Chicago, silently breaking streaks and the "daily chores" bonus.
3. **On `clockJumped()` while offline**, mark day keys as unverified and label the board
   "times may be off until you reconnect" rather than trusting a wrong date.
4. **DST:** `Intl` handles it. Never store `UTC offset` — store the tz *name*.
5. **Streak deadline is 8pm family time** (red #14); the client schedules the local
   notification from `familyTz`, recomputed on every app open (§CAPACITOR 6.4).

---

## 11. Durability, eviction, and storage budget

iOS Safari is the constraint; a sideloaded APK has different rules (CAPACITOR §8).

| Concern | Mitigation |
|---|---|
| iOS evicts IndexedDB after 7 days of no use | `navigator.storage.persist()` on first successful sync; if `persisted() === false`, show a one-time "add to Home Screen to keep your pet safe" prompt (home-screen PWAs are exempt from the 7-day rule) |
| Quota exhaustion | `navigator.storage.estimate()` before each photo; over 80% → block new photos and run blob GC |
| Storage API unavailable (older WebView) | Fall back to a size-counted budget in `meta` |
| Corrupt DB (`VersionError`, `QuotaExceededError` on open) | `db.delete()` → recreate → full bootstrap; **export outbox to a JSON blob in `localStorage` first** and re-import, so unpaid claims survive |
| iOS kills the app mid-flush | Ops are `inflight` in a durable row; on boot any `inflight` older than 2 min is reset to `ready` (safe: idempotency layer) |

The `inflight` reset is worth spelling out because it's the classic bug: a crash during flush
leaves rows stuck in `inflight` forever and the queue silently stops draining.

---

## 12. Bootstrapping a new device

```
1. Login (PIN → server) ──────────────────────────────► refresh token + access JWT
2. GET /sync/pull?cursor=0  (full snapshot, paged 500)  → users, chores, config, my claims,
                                                          my pet, my ledger slice, nudges
3. Write snapshot in ONE transaction, cursor = server cursor
4. Write local unlock verifier (SECURITY §4) into secure storage
5. First flush; persist() the origin
```
Progress UI ("Fetching your pet… 2 of 4") because a cold bootstrap on LTE in a house with
bad signal is otherwise a blank screen. No partial states are rendered: step 3 is atomic, so
the app either has a full board or shows the spinner.

---

## 13. Observability

A kid can't read a console. Ship a hidden **Sync Health** panel (long-press the version label
in Profile) showing: cursor, last successful pull/push, outbox counts by state, pending
photos, `persisted()`, clock offset, and a "Copy debug bundle" button. Every failure the user
is asked to care about must be inspectable by Joseph without a laptop.

Add to the server: `/api/v1/health` returning `{ ok, server_time, min_client_version,
schema_version }`. The client probes this for connectivity (never `navigator.onLine`, which
reports `true` on a captive-portal wifi that can't reach us).

---

## 14. Test matrix (must pass before M4 exits)

| Test | Method |
|---|---|
| Airplane-mode claim → reconnect → exactly one claim | Playwright + `context.setOffline` |
| Replay the same push 3× | Direct API call asserting one row |
| Two devices, same chore, same day | Two contexts, both offline, both flush |
| Kill app mid-flush | `inflight` rows reset, no duplicates |
| Device clock +3 days | Fake `Date.now`, assert server-corrected `day` |
| Photo 12 MP portrait | Assert ≤400 KB, EXIF gone, orientation upright |
| 200-op queue drain | Timing + no UI jank (photos in worker) |
| Cursor compaction (`reset_required`) | Force-prune log, assert cache rebuild + outbox intact |
| Quota at 95% | Assert new photos blocked, sync still works |

---

## 15. Open questions for Joseph

1. **Claim exclusivity.** Should two kids be able to hold open claims on the same chore
   (config `claim_exclusivity = false`)? Default: `true` (first press wins). `SPEC.md` §4.9's
   "one open claim per chore per user" is satisfied either way; this flag only controls
   household-wide exclusivity.
2. **Photo proof timing.** Keep attachments off in P1 as specced, or enable for send-back
   evidence only (lowest-risk slice)?
3. **Admin actions offline.** Prefer blocking them ("reconnect to approve") rather than
   queueing? Queueing is implemented, but a queue of approvals replayed hours later can
   surprise a kid who already re-did the chore.
