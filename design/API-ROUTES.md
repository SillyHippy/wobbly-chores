# API Routes — `/api/v1`

**Project:** Wobbly Chores (Kids Chore Chart + Gamified Pet)
**Companion to:** `design/SCHEMA.sql` (v1) · `SPEC.md` · `BUILD-PLAN.md`
**Server:** Bun + SQLite, self-hosted on the Zo VPS. Single writer, WAL, `foreign_keys=ON`.
**Date:** 2026-11-11

---

## 1. Conventions

### 1.1 Base URL and versioning

```
https://chores.<domain>/api/v1
```

- Path version is in the URL (`/v1`). Breaking changes ship as `/v2`, never as silent shape changes.
- JSON only. `Content-Type: application/json; charset=utf-8` on every request with a body.
- Max request body: **256 KB** except `POST /chores:batch` (**2 MB**).
- All responses are `Cache-Control: no-store` except `GET /store/prizes`, `GET /outfits`, `GET /config/public` (`private, max-age=60`).

### 1.2 Authentication headers

| Header | Required | Purpose |
|---|---|---|
| `Authorization: Bearer <token>` | every non-public route | Opaque 43-char session token. Never a JWT — the server stores only its SHA-256 in `sessions.token_hash`. |
| `X-Device-Id` | login + all mutations | Stable per-install UUID from the client. Bound to the session for audit and push routing, **not** for access control (no device binding, SPEC §2). |
| `X-Request-Id` | optional | Echoed back; written to `audit_log.request_id`. Server generates one if absent. |
| `Idempotency-Key` | **required** on `POST /claims`, `/claims/{id}/approve`, `/claims/{id}/sendback`, `/codes/redeem`, `/store/redeem`, `/draws`, `/admin/points-adjust`, `/checkins` | 8–128 chars, client-generated UUID. Replay returns the stored first response verbatim. |
| `X-Step-Up` | admin mutations | Short-lived approval token from `POST /admin/step-up`. See §3. |
| `If-Match` | `PATCH /chores/{id}`, `PATCH /admin/prizes/{id}`, `PATCH /pets/{id}` | The resource `version`. Mismatch → `412 VERSION_CONFLICT`. |

### 1.3 Envelope

Single resource:

```json
{ "data": { "id": "cl_01JBG...", "status": "pending" }, "meta": { "requestId": "req_..." } }
```

Collection:

```json
{
  "data": [ { "id": "..." } ],
  "page": { "nextCursor": "eyJ0IjoiMjAyNi0xMS0xMVQxNDowMDowMFoiLCJpIjoiY2xfMDIifQ", "hasMore": true },
  "meta": { "requestId": "req_..." }
}
```

Error:

```json
{
  "error": {
    "code": "CLAIM_ALREADY_OPEN",
    "message": "You already have a claim waiting for this chore.",
    "details": { "claimId": "cl_01JBG...", "status": "pending" },
    "requestId": "req_..."
  },
  "data": null
}
```

`error.message` is **kid-safe**; it is shown verbatim in the UI. Technical detail goes in `error.details` and the server log, never in `message`.

### 1.4 Time and timezone

- Every timestamp in a response is UTC ISO-8601 with milliseconds and `Z`: `2026-11-11T14:42:20.686Z`.
- Every calendar concept — dailies, streaks, monthly reset, deep-clean windows, cashout periods — uses `localDay` (`YYYY-MM-DD`) computed **server-side** from `config['family.timezone']`.
- **The client never sends a date, day, month, or timezone.** Any client-supplied date field is rejected with `422 UNKNOWN_FIELD`. This is the red #11 rule and it is enforced, not documented.
- `GET /time` exposes the server's view of "now" so the client can render countdowns without guessing.

### 1.5 Numbers

| Concept | JSON field | Type | Notes |
|---|---|---|---|
| Chore points | `cp` | integer | Tier progress. Never spent, only earned and penalised. |
| Evolution Points | `ep` | integer | Progression only. Never spent, never negative. |
| Store Coins | `sc` | integer | The only spendable currency. Overdraft blocked by a DB trigger. |
| Money | `*Cents` | integer | Never floats. |
| Percentages | `*Pct` | integer | `10` means 10%. |

No `Decimal`, no strings-for-numbers, no floats anywhere in the API.

### 1.6 Pagination

Cursor-based only. `?limit=20&cursor=<opaque>`; `limit` 1–100, default 20. The cursor encodes `(createdAt, id)` and is opaque — clients must not parse it. Responses carry `page.nextCursor` (`null` on the last page) and `page.hasMore`.

### 1.7 Error codes

| HTTP | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed JSON, missing required field. |
| 401 | `AUTH_REQUIRED` | No `Authorization` header. |
| 401 | `SESSION_EXPIRED` | Token unknown, revoked, or past `expires_at`. |
| 401 | `INVALID_CREDENTIALS` | Wrong username or PIN. Deliberately does not say which. |
| 403 | `INSUFFICIENT_ROLE` | Member hitting an admin route. |
| 403 | `STEP_UP_REQUIRED` | Admin mutation without a valid `X-Step-Up`. |
| 403 | `STEP_UP_DENIED` | Primary admin denied the approval request. |
| 403 | `TIER_REQUIRED` | Prize or store section locked below the required tier. |
| 404 | `NOT_FOUND` | Unknown id, or a resource the caller may not see. |
| 409 | `CONFLICT` | Generic state conflict. |
| 409 | `VERSION_CONFLICT` | `If-Match` mismatch. |
| 409 | `IDEMPOTENCY_KEY_REUSED` | Same key, different request body hash. |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | First request with this key is still running. |
| 409 | `CLAIM_ALREADY_OPEN` | One open claim per (user, chore). |
| 409 | `CHORE_ALREADY_PAID` | Chore already approved for this pay period. |
| 409 | `CLAIM_NOT_PENDING` | Approve/send-back on a settled claim. |
| 409 | `CLAIM_PENALTY_UNSETTLED` | Re-claim blocked until the penalty is paid or absorbed. |
| 409 | `CLAIM_MAX_SENDBACKS` | Fourth send-back; admin must cancel instead. |
| 409 | `INSUFFICIENT_SC` | Store Coin overdraft. |
| 409 | `PRIZE_OUT_OF_STOCK` | `stock` exhausted. |
| 409 | `PRIZE_LIMIT_REACHED` | `per_user_limit` hit. |
| 409 | `CODE_ALREADY_REDEEMED` | This child already used this code. |
| 409 | `DRAW_DAILY_CAP` | Daily free/purchased draw already used. |
| 409 | `DRAW_NO_TICKETS` | No bonus ticket available. |
| 410 | `CODE_EXPIRED` | Past `expires_at`. |
| 410 | `CODE_EXHAUSTED` | `max_redemptions` reached. |
| 410 | `STEP_UP_EXPIRED` | Approval window closed. |
| 412 | `PRECONDITION_FAILED` | Missing `If-Match` where required. |
| 413 | `PAYLOAD_TOO_LARGE` | Over the body cap. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Not `image/jpeg|png|webp|heic` on photo upload. |
| 422 | `VALIDATION_FAILED` | Field-level failures in `details.fields`. |
| 422 | `UNKNOWN_FIELD` | Unknown or forbidden field (notably any client date). |
| 422 | `AI_GUARDRAIL_BLOCKED` | Chat reply rejected by the disclosure/topic pipeline. |
| 423 | `SESSION_LOCKED` | App backgrounded past the grace window; PIN required. |
| 429 | `RATE_LIMITED` | Includes `Retry-After` header and `details.retryAfterSeconds`. |
| 429 | `CODE_RATE_LIMITED` | 5 failed code attempts in 30 min. |
| 429 | `PIN_LOCKED` | PIN failures exceeded; `details.lockedUntil`. |
| 500 | `INTERNAL` | Logged with `requestId`; message is generic. |
| 502 | `AI_UPSTREAM_ERROR` | Provider unreachable/invalid. |
| 503 | `AI_DISABLED` | No provider configured. |

### 1.8 Rate limits

| Scope | Limit |
|---|---|
| `POST /auth/login` | 5 failures / 15 min per (username, IP), then 423 `PIN_LOCKED` |
| `POST /auth/unlock` | 5 failures / 15 min |
| `POST /codes/redeem` | **5 failed attempts / 30 min / child** (`config codes.max_failed_attempts`), then 429 `CODE_RATE_LIMITED` |
| Authenticated routes | 120 requests / min / user |
| Admin mutations | 30 requests / min / user |
| `POST /chat` | 20 messages / hour / child |
| `POST /claims` | 20 / hour / user (UI-level cap is `claims.max_open_per_user`) |

`Retry-After` is always present on 429.

### 1.9 Roles

| Role | Can |
|---|---|
| `member` | Claim chores, redeem codes, spend SC, care for pets, chat. |
| `coadmin` | Everything a member can, **plus** the shared review queue and store fulfilment — but every admin mutation needs primary-admin step-up approval. |
| `admin` | Everything, including config, users, points adjustment. Self-approves step-up with a fresh PIN. |

Adults earn and spend like anyone else (SPEC §5: real-life store is Silver+ for all accounts).

---

## 2. Auth

### `POST /auth/login`
Public. Issue a session for a username + PIN.

**Body**
```json
{ "username": "tristan", "pin": "482913", "deviceId": "9f1c...", "deviceLabel": "Tristan iPhone" }
```

**200**
```json
{
  "data": {
    "token": "wch_9f2c1a...43chars",
    "expiresAt": "2026-12-11T14:42:20.686Z",
    "idleLockSeconds": 90,
    "user": {
      "id": "u_tristan", "username": "tristan", "displayName": "Tristan",
      "role": "member", "avatarKey": "av_tristan", "accentColor": "#6C5CE7",
      "mustChangePin": false
    },
    "requiresPetSetup": true,
    "requiresPinChange": false
  }
}
```

**Errors:** `401 INVALID_CREDENTIALS`, `429 PIN_LOCKED` (`details.lockedUntil`), `403 INSUFFICIENT_ROLE` (inactive account), `422 VALIDATION_FAILED`.

**Notes**
- PIN comparison is constant-time over an Argon2id hash. Six-digit minimum (`config auth.pin_min_length`).
- `deviceLabel` is cosmetic and shown in the admin session list.
- On success: `users.pin_failed_count = 0`, `users.last_login_at = now`, one `sessions` row, one `audit_log` row `auth.login`.
- A successful login **revokes nothing** — one session per user *per device* is allowed on any number of devices, because there is no device binding.

### `POST /auth/unlock`
Re-authenticate a locked session (app returned from background after the grace window).

**Body** `{ "pin": "482913" }`
**200** `{ "data": { "token": "wch_...", "expiresAt": "..." } }` — a rotated token; the old one is revoked with reason `replaced`.
**Errors:** `401 INVALID_CREDENTIALS`, `423 SESSION_LOCKED`, `429 PIN_LOCKED`.

### `POST /auth/lock`
Marks the session idle-locked so a sibling cannot ride it. Idempotent.
**200** `{ "data": { "locked": true } }`

### `POST /auth/refresh`
Rotates the token before expiry. **200** `{ "data": { "token": "...", "expiresAt": "..." } }`. Old token revoked (`replaced`). Idempotent within 60 s.

### `POST /auth/logout`
Revokes the current session (`revoked_reason='logout'`). **204**.

### `GET /auth/session`
**200**
```json
{ "data": { "userId": "u_tristan", "role": "member", "issuedAt": "...", "expiresAt": "...",
            "idleLocked": false, "adminStepUpUntil": null, "deviceId": "9f1c..." } }
```

### `POST /auth/pin`
Change your own PIN. **Body** `{ "currentPin": "...", "newPin": "..." }`.
**200** `{ "data": { "changed": true, "otherSessionsRevoked": 2 } }`.
Revokes all *other* sessions (`pin_reset`). **Errors:** `401 INVALID_CREDENTIALS`, `422 VALIDATION_FAILED` (weak/repeated PIN).

---

## 3. Admin step-up (red #1)

A PIN alone never authorises an admin mutation. Two-step flow:

```
POST /admin/step-up   → creates admin_approvals row + push to primary admin
   ├─ initiator is the primary admin → 200 { status: "approved", stepUpToken }  (PIN + hold-to-confirm)
   └─ initiator is a co-admin        → 202 { status: "pending", approvalId }
                                        …primary admin taps Approve…
                                        GET /admin/approvals/{id} → approved + stepUpToken
POST <the mutation>  with  X-Step-Up: <stepUpToken>
```

Step-up tokens are single-use, bound to `(session, action, entityId)`, and expire in `admin.step_up_ttl_minutes` (15).

### `POST /admin/step-up`
**Body**
```json
{ "pin": "482913", "action": "chore.create", "entityType": "chore", "entityId": null,
  "payloadHash": "sha256:..." }
```
**200** (self-approved) `{ "data": { "status": "approved", "stepUpToken": "sup_...", "expiresAt": "..." } }`
**202** (needs primary approval) `{ "data": { "status": "pending", "approvalId": "aa_01JBG..." } }`
**Errors:** `401 INVALID_CREDENTIALS`, `403 INSUFFICIENT_ROLE`, `429 RATE_LIMITED`.

### `GET /admin/approvals?status=pending&limit=20&cursor=`
Admin only. **200** list of approval requests with `initiator`, `action`, `payload`, `requestedAt`, `expiresAt`.

### `POST /admin/approvals/{id}/decide`
**Body** `{ "decision": "approve" | "deny", "note": "…" }`
**200** `{ "data": { "status": "approved", "stepUpToken": "sup_...", "expiresAt": "..." } }`
**Errors:** `403 INSUFFICIENT_ROLE` (only the primary admin may decide), `410 STEP_UP_EXPIRED`, `409 CONFLICT` (already decided).

---

## 4. Me / dashboard

### `GET /me`
One call that hydrates the home screen. Everything the pet + chore + tier UI needs.

**200**
```json
{
  "data": {
    "user": { "id": "u_tristan", "displayName": "Tristan", "role": "member",
              "avatarKey": "av_tristan", "accentColor": "#6C5CE7", "multiPetUnlocked": false },
    "balances": { "cpEarned": 45, "cpHeld": 30, "cpProjected": 75, "epEarned": 45, "scBalance": 45 },
    "tier": {
      "key": "bronze", "label": "Bronze", "cpMonth": 45,
      "nextTier": { "key": "silver", "label": "Silver", "minCp": 100, "cpToGo": 55 },
      "allowsRealStore": false, "allowsDailyCashout": false,
      "carriedFrom": null, "grandfatheredUntil": null
    },
    "streak": { "current": 3, "longest": 11, "checkedInToday": false, "freezesLeft": 2 },
    "pet": {
      "id": "pet_1", "name": "Chonky", "speciesId": "sp_capybara", "speciesSlug": "capybara",
      "stage": "teen", "growthEp": 150, "epToNextStage": 90, "hunger": 72,
      "mood": "happy", "isSkeleton": false, "svgBodyKey": "body_round_large",
      "power": { "key": "chill_boss", "description": "+5% Store Coins on room-bundle chores" }
    },
    "today": { "localDay": "2026-11-11", "claimsPending": 1, "claimsApproved": 2,
               "dailiesDone": 2, "dailiesTotal": 4, "drawAvailable": true },
    "inbox": { "unread": 1 }
  }
}
```

**Errors:** `401 AUTH_REQUIRED`.

### `PATCH /me`
Self-service preferences. Allowed fields only: `displayName`, `avatarKey`, `accentColor`, `chatOptIn`, `pushEnabled`, `quietHoursStart`, `quietHoursEnd`.
**200** the updated user object. **Errors:** `422 UNKNOWN_FIELD` (role, points, and PIN are not self-editable).

### `GET /me/points?limit=20&cursor=`
The ledger, newest first.
```json
{ "data": [ { "id": "pl_1", "kind": "claim_approved", "cp": 30, "ep": 30, "sc": 30,
              "localDay": "2026-11-11", "reason": "Vacuum the living room",
              "refType": "claim", "refId": "cl_1", "createdAt": "..." } ],
  "page": { "nextCursor": null, "hasMore": false } }
```

### `GET /me/tier`
```json
{ "data": { "monthKey": "2026-11", "cpMonth": 45, "tier": "bronze",
            "ladder": [ { "key": "bronze", "minCp": 0, "reached": true },
                        { "key": "silver", "minCp": 100, "reached": false } ],
            "resetMode": "soft", "dropCeiling": 1 } }
```

### `GET /me/streak`
**200** `{ "data": { "current": 3, "longest": 11, "lastCheckInDay": "2026-11-10",
                     "freezesLeft": 2, "checkedInToday": false } }`

### `GET /me/redemptions?status=&limit=&cursor=`
Your store requests. **200** list of `StoreRedemption`.

---

## 5. Chores

### `GET /chores`
The job board. Any authenticated user.

| Query | Values | Default |
|---|---|---|
| `due` | `today` \| `all` | `today` |
| `room` | `room_tag` | all |
| `includeArchived` | `true`\|`false` | `false` |
| `limit`, `cursor` | | 20 |

`due=today` applies the chore's `chore_schedules` row against the family `localDay`, plus `availableFrom`/`availableTo`, and `minTier`.

**200**
```json
{
  "data": [
    {
      "id": "ch_vacuum", "title": "Vacuum the living room", "emoji": "🧹",
      "roomTag": "living_room", "roomName": "Living Room",
      "pointsBase": 20, "deepCleanBonus": 10, "isDaily": true, "bigChore": false,
      "repeatPolicy": "daily", "estimatedMinutes": 10,
      "deepClean": { "enabled": true, "inWindow": true, "windowEnd": "2026-11-09" },
      "checklistCount": 3, "available": true,
      "claimState": "claimable",
      "openClaimId": null,
      "alreadyPaidThisPeriod": false,
      "lockedReason": null
    }
  ],
  "page": { "nextCursor": null, "hasMore": false },
  "meta": { "localDay": "2026-11-11", "timezone": "America/Chicago" }
}
```

`claimState`: `claimable` | `claimed` | `pending` | `paid` | `blocked_penalty` | `tier_locked` | `window_closed`.

### `GET /chores/{id}`
Full detail including the ordered steps, the deep-clean task list, and the checklist.

**200**
```json
{
  "data": {
    "id": "ch_vacuum", "title": "Vacuum the living room", "emoji": "🧹", "roomTag": "living_room",
    "pointsBase": 20, "deepCleanBonus": 10,
    "detailedInstructions": "Move the couch out, vacuum the whole floor …",
    "steps": ["Move couch out", "Vacuum floor", "Vacuum cat tree"],
    "focusHint": "Start with the couch. Just the couch.",
    "deepClean": {
      "enabled": true, "inWindow": true,
      "tasks": ["Vacuum under couch", "Move table and vacuum beneath"]
    },
    "checklist": [
      { "id": "ci_1", "position": 1, "text": "couch moved out, floor visible under it", "required": true },
      { "id": "ci_2", "position": 2, "text": "cat tree base free of hair", "required": true },
      { "id": "ci_3", "position": 3, "text": "no crumbs along the baseboards", "required": true }
    ],
    "schedule": { "frequency": "daily", "daysOfWeek": null, "startsOn": "2026-11-01", "endsOn": null },
    "version": 3
  }
}
```
**Errors:** `404 NOT_FOUND` (unknown or archived hook for members).

### `POST /chores` — admin
Creates one chore. Requires `X-Step-Up`. Creates the room if `roomTag` is new (the API resolves or creates the `room_bundles` row — a chore can never exist without a room).

**Body**
```json
{
  "title": "Vacuum the living room",
  "emoji": "🧹",
  "roomTag": "living_room",
  "pointsBase": 20,
  "deepCleanBonus": 10,
  "detailedInstructions": "Move the couch out, vacuum the whole floor …",
  "steps": ["Move couch out", "Vacuum floor", "Vacuum cat tree"],
  "deepCleanTasks": ["Vacuum under couch", "Move table and vacuum beneath"],
  "checklist": [
    { "text": "couch moved out, floor visible under it", "required": true },
    { "text": "cat tree base free of hair", "required": true }
  ],
  "isDaily": true,
  "bigChore": false,
  "repeatPolicy": "daily",
  "maxClaimsPerDay": 1,
  "deepCleanEnabled": false,
  "deepCleanWindowStart": null,
  "deepCleanWindowEnd": null,
  "availableFrom": null,
  "availableTo": null,
  "minTier": null,
  "estimatedMinutes": 10,
  "focusHint": "Start with the couch.",
  "sortOrder": 10
}
```
**201** `{ "data": { "id": "ch_01JBG...", "version": 1 } }`
**Errors:** `422 VALIDATION_FAILED` (`checklist` empty, `deepCleanBonus > 0` with no `deepCleanTasks`, window end before start), `403 STEP_UP_REQUIRED`, `409 CONFLICT` (duplicate title in the same room).

### `PATCH /chores/{id}` — admin
Partial update. Requires `X-Step-Up` **and** `If-Match`. Bumps `version`. Editing a chore never changes a pending claim's payout (claims carry a frozen snapshot), which is why this is safe mid-review.

**200** `{ "data": { "id": "ch_vacuum", "version": 4 } }`
**Errors:** `412 PRECONDITION_FAILED`, `409 VERSION_CONFLICT`, `403 STEP_UP_REQUIRED`.

### `DELETE /chores/{id}` — admin
Soft archive (`is_active=0`, `archived_at`). Pending claims survive.
**200** `{ "data": { "archived": true, "openClaims": 2 } }`

### `POST /chores:batch` — admin
Hermes / bulk household load. Creates rooms, chores, checklists, and schedules in one transaction. All-or-nothing.

**Body**
```json
{
  "dryRun": false,
  "rooms": [
    { "roomTag": "living_room", "name": "Living Room", "emoji": "🛋️",
      "bundle": { "bonusCp": 25, "bonusEp": 25, "bonusSc": 25, "rewardLabel": "Living Room Champion sticker" } }
  ],
  "chores": [
    {
      "clientRef": "living-vacuum",
      "title": "Vacuum the living room", "roomTag": "living_room",
      "pointsBase": 20, "deepCleanBonus": 10,
      "detailedInstructions": "…",
      "steps": ["Move couch out", "Vacuum floor"],
      "deepCleanTasks": ["Vacuum under couch"],
      "checklist": ["couch moved out, floor visible under it", "cat tree base free of hair"],
      "isDaily": true, "bigChore": false, "repeatPolicy": "daily",
      "schedule": { "frequency": "weekly", "daysOfWeek": [6] }
    }
  ]
}
```

**200** (dry run) / **201** (committed)
```json
{
  "data": {
    "roomsCreated": 1, "roomsReused": 0,
    "choresCreated": 1, "choresUpdated": 0, "choresSkipped": 0,
    "results": [ { "clientRef": "living-vacuum", "choreId": "ch_01JBG...", "action": "created" } ]
  }
}
```
**Limits:** 200 chores per call, 2 MB. **Errors:** `413 PAYLOAD_TOO_LARGE`, `422 VALIDATION_FAILED` (`details.fields` names the offending index, e.g. `chores[3].pointsBase`).

### `PUT /chores/{id}/schedule` — admin
Replaces the active schedule. Body: `{ "frequency": "weekly", "daysOfWeek": [2,6], "startsOn": "2026-11-01", "endsOn": null, "intervalN": 1 }`.
**200** the schedule. Setting `frequency:"daily"` also flips `chores.is_daily=1`.

### `GET /rooms`
**200** `{ "data": [ { "roomTag": "living_room", "name": "Living Room", "emoji": "🛋️",
  "choreCount": 6, "bundle": { "bonusCp": 25, "rewardLabel": "…" } } ] }`

### `GET /rooms/{roomTag}/bundle`
Bundle progress for the current `localDay`: which member chores are approved, which are outstanding, and whether the bonus already fired today.

```json
{ "data": { "roomTag": "living_room", "localDay": "2026-11-11",
            "memberChores": [ { "choreId": "ch_vacuum", "title": "Vacuum", "approved": true } ],
            "approvedCount": 1, "totalCount": 6, "complete": false,
            "bonusAwardedToday": false,
            "bonus": { "cp": 25, "ep": 25, "sc": 25 } } }
```

### `POST /admin/bundles` / `PATCH /admin/bundles/{id}` — admin
Create/update a room bundle (bonus values, reward outfit). Requires step-up. **201**/**200**.

---

## 6. Claims & review

### `POST /claims`
Kid claims a chore. Creates a `pending` claim; **no points are credited** — the value is held.

**Headers:** `Idempotency-Key` (required).

**Body**
```json
{
  "choreId": "ch_vacuum",
  "deepClean": true,
  "checklist": [
    { "itemId": "ci_1", "acknowledged": true },
    { "itemId": "ci_2", "acknowledged": true },
    { "itemId": "ci_3", "acknowledged": true }
  ],
  "stepsSeen": 3,
  "createdOffline": true,
  "clientRequestId": "0f9c1c7e-...",
  "clientCreatedAt": "2026-11-11T13:58:02.114Z"
}
```

`clientCreatedAt` is **audit metadata only** — it never determines `localDay` or the pay period.

**201**
```json
{
  "data": {
    "claim": {
      "id": "cl_01JBG...", "choreId": "ch_vacuum", "status": "pending",
      "localDay": "2026-11-11", "payPeriodKey": "day:2026-11-11",
      "pointsBase": 20, "pointsDeepClean": 10, "pointsTotal": 30,
      "deepCleanClaimed": true, "sendbackCount": 0,
      "submittedAt": "2026-11-11T14:00:00.000Z"
    },
    "balances": { "cpEarned": 45, "cpHeld": 30, "cpProjected": 75, "epEarned": 45, "scBalance": 45 },
    "message": "🕐 30 pts waiting inspection — reviews usually within 2 hours."
  }
}
```

**Errors**

| Code | Cause |
|---|---|
| `409 CLAIM_ALREADY_OPEN` | An open claim already exists for this (user, chore). `details.claimId` points at it. |
| `409 CHORE_ALREADY_PAID` | Already approved for this pay period (daily → day, weekly → week, once → ever). |
| `409 CLAIM_PENALTY_UNSETTLED` | An unsettled recheck penalty on this (user, chore). `details.penalty = {cp, ep, sc}`. |
| `403 TIER_REQUIRED` | `chores.min_tier` above the caller's tier. |
| `422 VALIDATION_FAILED` | A required checklist line not acknowledged, or `deepClean: true` outside the admin window. |
| `409 CONFLICT` | Daily claim cap reached for this chore. |

**Rules enforced (server + DB)**
1. `checklist` must cover **every** `is_required` item; unknown `itemId` → 422. The submitted set is snapshotted into `claims.checklist_snapshot_json` — later chore edits cannot rewrite what the kid confirmed.
2. `pointsBase` and `pointsDeepClean` are frozen from the chore at this moment.
3. `payPeriodKey` is derived server-side: `day:<localDay>` / `week:<ISO week>` / `once` / `claim:<id>`.
4. `deepClean` only allowed when `deep_clean_enabled=1` **and** `localDay` is inside the window (red #8).
5. A partial unique index allows exactly one `pending|sent_back` claim per (user, chore).
6. Replay with the same `Idempotency-Key` returns the first 201 verbatim; a different body with the same key → `409 IDEMPOTENCY_KEY_REUSED`.

### `GET /claims`
| Query | Values | Default |
|---|---|---|
| `status` | `pending` \| `approved` \| `sent_back` \| `cancelled` \| `all` | `all` |
| `mine` | `true` \| `false` | `true` for members |
| `userId` | admin only | — |
| `room` | `room_tag` | — |
| `from`, `to` | `YYYY-MM-DD` (**local days**, admin only) | last 30 days |

**200** list of `Claim` objects. Members only ever see their own; the `userId` filter is ignored for them (not an error — it silently scopes to self).

### `GET /claims/{id}`
**200** the claim plus its chore, review history, and penalties.

```json
{
  "data": {
    "id": "cl_1", "status": "sent_back", "pointsTotal": 30, "sendbackCount": 2,
    "chore": { "id": "ch_vacuum", "title": "Vacuum the living room", "emoji": "🧹" },
    "checklist": [ { "id": "ci_1", "text": "couch moved out…", "acknowledged": true } ],
    "reviews": [
      { "decision": "sent_back", "note": "floor missed under the couch",
        "reasonChips": ["🧹 floor missed"], "reviewer": "Kimberly",
        "createdAt": "2026-11-11T15:02:00.000Z" }
    ],
    "penalty": { "sendbackCount": 2, "accruedCp": 0, "settled": true, "blocksReclaim": false },
    "canResubmit": true, "canCancel": true
  }
}
```
**Errors:** `404 NOT_FOUND` (not yours and not an admin).

### `POST /claims/{id}/resubmit`
Kid fixes the work and resubmits a `sent_back` claim. Body: the same `checklist` + `stepsSeen` payload as `POST /claims`. `sendback_count` is preserved. **200** the claim. **Errors:** `409 CLAIM_NOT_PENDING` (status is not `sent_back`).

### `POST /claims/{id}/approve`
Admin or co-admin. Credits the points. Requires `X-Step-Up` for co-admins; the primary admin self-approves.

**Headers:** `Idempotency-Key`, `X-Step-Up`.

**Body**
```json
{ "note": "Nice work", "deepCleanVerified": true }
```

**200**
```json
{
  "data": {
    "claim": { "id": "cl_1", "status": "approved", "reviewedAt": "..." },
    "effects": {
      "cp": 30, "ep": 30, "sc": 30,
      "penalty": { "cp": 0, "ep": 0, "sc": 0 },
      "balances": { "cpEarned": 75, "cpHeld": 0, "cpProjected": 75, "epEarned": 75, "scBalance": 75 },
      "tier": { "before": "bronze", "after": "silver", "changed": true },
      "pet": { "id": "pet_1", "mood": "celebrating", "growthEp": 180, "stage": "teen", "evolved": false },
      "streak": { "current": 3, "changed": false },
      "bundleBonus": null,
      "bonusDrawTicket": null
    }
  }
}
```

**Side effects, in one transaction**
1. `claims.status='approved'`, `reviewed_at`, `reviewer_id`.
2. `claim_reviews` row (`decision='approved'`).
3. `points_ledger` row `kind='claim_approved'`, `dedupe_key='claim:<id>:credit'` — EP/SC split from `economy.ep_per_point` / `economy.sc_per_point` at this instant.
4. Any accrued penalty is realised as a second ledger row `kind='claim_penalty'`, `dedupe_key='claim:<id>:penalty:<n>'`, and `recheck_penalties.realized_*` updated.
5. `pets.growth_ep += ep`, `pets.last_chore_at = now`, `is_skeleton=0` if it was a skeleton, `mood='celebrating'`. Stage change → `pet_evolutions` row + `evolved: true`.
6. `big_chore=1` → `draw_tickets` row (`source='big_chore'`) returned as `bonusDrawTicket`.
7. Room bundle check: if every member chore of the room is approved for this `localDay`, credit `bundle_bonus` (`dedupe_key='bundle:<user>:<bundle>:<localDay>'`) and return it in `effects.bundleBonus`.
8. `notifications` row for the kid (`claim_approved`) + push if outside quiet hours.

**Errors**

| Code | Cause |
|---|---|
| `409 CLAIM_NOT_PENDING` | Claim already settled. |
| `409 CONFLICT` | `deepCleanVerified: false` while `deepCleanClaimed: true`. |
| `422 VALIDATION_FAILED` | `deepCleanClaimed` but the deep-clean window has closed since submission. |
| `403 STEP_UP_REQUIRED` | Co-admin without a step-up token. |
| `409 IDEMPOTENCY_KEY_REUSED` | Same key, different body. |

Re-approving an already-approved claim is **not** an error the client should hit, but if it does, the `dedupe_key` UNIQUE constraint makes the second posting a no-op rather than a double pay.

### `POST /claims/{id}/sendback`
Admin sends the claim back with a note.

**Body**
```json
{ "note": "Floor under the couch still has crumbs",
  "reasonChips": ["🧹 floor missed", "🛋️ couch not moved"] }
```

**200**
```json
{
  "data": {
    "claim": { "id": "cl_1", "status": "sent_back", "sendbackCount": 3 },
    "penalty": {
      "sendbackCount": 3, "graceRemaining": 0,
      "accrued": { "cp": 3, "ep": 3, "sc": 3 },
      "accruedTotal": 3, "blocksReclaim": false,
      "message": "Third send-back — 10% of this claim's points were deducted."
    },
    "canResubmit": true,
    "adminMayCancel": true
  }
}
```

**Rules**
- Send-backs 1 and 2 are free (`penalty.free_sendbacks = 2`).
- Every send-back **after** the second accrues `penalty.recheck_pct` (10%) of `points_total`, recorded on `recheck_penalties` keyed to `(user, chore, local_day)` — **not** the claim id. Cancelling and re-claiming the same chore today cannot reset the counter (red #4).
- After `penalty.max_sendbacks` (3), the claim may only be **approved** or **cancelled** by an admin.
- **Errors:** `409 CLAIM_NOT_PENDING`, `409 CLAIM_MAX_SENDBACKS` (a 4th send-back), `422 VALIDATION_FAILED` (empty note and no chips).

### `POST /claims/{id}/cancel`
Kid or admin. Releases the hold. If a penalty was accrued it is realised now (or the claim is blocked pending settlement).

**Body** `{ "reason": "changed my mind" }` (optional).
**200** `{ "data": { "claim": { "status": "cancelled" }, "penaltyRealized": { "cp": 0, "ep": 0, "sc": 0 } } }`
**Errors:** `409 CLAIM_NOT_PENDING` (already approved — use an admin points adjustment instead).

### `POST /claims/{id}/photos` — P2, dormant in P1
`multipart/form-data`, field `photo`, ≤15 MB, `image/jpeg|png|webp|heic`.
**201** `{ "data": { "id": "ph_1", "bytes": 812344, "sha256": "…" } }`
**Errors:** `415 UNSUPPORTED_MEDIA_TYPE`, `413 PAYLOAD_TOO_LARGE`, `503 CONFLICT` when `claims.photo_proof_enabled = 0`.

### `GET /admin/queue`
The shared review queue (Joseph + Kimberly).

**200**
```json
{
  "data": {
    "claims": [ { "claimId": "cl_1", "userId": "u_tristan", "userName": "Tristan",
                  "choreTitle": "Vacuum the living room", "emoji": "🧹", "roomTag": "living_room",
                  "pointsTotal": 30, "deepCleanClaimed": true, "sendbackCount": 0,
                  "waitingMinutes": 45 } ],
    "storeRequests": [ { "redemptionId": "sr_1", "userName": "Jackson",
                         "prizeName": "$5 Cash", "scSpent": 500, "requestedAt": "..." } ],
    "counts": { "claims": 1, "storeRequests": 1 }
  }
}
```

---

## 7. Secret Cleaning Codes ("Treasure Hunt")

The physical slip in the dirty spot **is** the proof. Redeeming credits instantly — no review queue.

### `POST /codes/redeem`
**Headers:** `Idempotency-Key`.

**Body** `{ "code": "cuch 7xk", "deviceId": "9f1c..." }`
The server normalises: uppercase, strip spaces/dashes. Matching is case-insensitive.

**200**
```json
{
  "data": {
    "redeemed": true,
    "redemption": { "id": "scr_1", "codeLabel": "Under the couch cushions",
                    "redeemedAt": "2026-11-11T18:02:00.000Z" },
    "awards": { "cp": 20, "ep": 50, "sc": 50, "drawTickets": 1 },
    "balances": { "cpEarned": 65, "cpHeld": 0, "cpProjected": 65, "epEarned": 95, "scBalance": 95 },
    "pet": { "id": "pet_1", "mood": "celebrating", "growthEp": 200, "stage": "teen", "evolved": false },
    "tier": { "before": "bronze", "after": "bronze", "changed": false },
    "celebration": { "animation": "treasure_found", "sound": "chime_reward", "skippable": true }
  }
}
```

**Errors**

| Code | Cause | UI behaviour |
|---|---|---|
| `404 CODE_NOT_FOUND` | Normalised code has no row. | "Hmm, that code isn't right. Check the slip!" |
| `410 CODE_EXPIRED` | Past `expires_at`. | "That treasure expired!" |
| `410 CODE_EXHAUSTED` | `max_redemptions` reached. | "Someone already found that one." |
| `409 CODE_ALREADY_REDEEMED` | This child already used it (`per_user_limit`). | "You already claimed that treasure." |
| `429 CODE_RATE_LIMITED` | >5 failed attempts in 30 min. | "Let's take a break — try again in 12 minutes." + `details.retryAfterSeconds` |

**Rules**
- **Every attempt** — success or failure — writes `secret_code_attempts` (so a parent can see a kid brute-forcing), and failures count toward the 5/30 min window.
- Success writes, in one transaction: `secret_code_redemptions`, a `points_ledger` row (`kind='code_bonus'`, `dedupe_key='code:<redemptionId>'`), optional `draw_tickets`, pet growth + mood, and a `notifications` row.
- The DB re-validates active/expiry/per-user-limit/max-redemptions in a trigger, so a handler bug cannot leak rewards.
- **Fails closed on rate limit before lookup**, so timing cannot be used to probe for valid codes.

### `GET /admin/codes?status=&limit=&cursor=`
**200**
```json
{
  "data": [ { "id": "sc_1", "code": "CUCH7XK", "label": "Under the couch cushions",
              "locationNote": "Behind living room couch", "roomTag": "living_room",
              "awards": { "cp": 20, "ep": 50, "sc": 50, "drawTickets": 1 },
              "redemptionMode": "single_use", "perUserLimit": 1, "maxRedemptions": 1,
              "redemptionCount": 1, "distinctUsers": 1, "lastRedeemedAt": "2026-11-11T18:02:00.000Z",
              "status": "exhausted", "expiresAt": "2026-12-01T00:00:00.000Z",
              "createdAt": "..." } ]
}
```
`status`: `redeemable` | `inactive` | `expired` | `exhausted`.

### `POST /admin/codes`
**Body**
```json
{
  "code": null,
  "generate": true,
  "label": "Under the couch cushions",
  "locationNote": "Behind living room couch",
  "hint": "Look where the remote always falls.",
  "roomTag": "living_room",
  "awards": { "cp": 20, "ep": 50, "sc": 50, "drawTickets": 1 },
  "redemptionMode": "single_use",
  "perUserLimit": 1,
  "maxRedemptions": 1,
  "expiresAt": "2026-12-01T00:00:00.000Z"
}
```
`generate: true` mints a code from the unambiguous alphabet (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, 6–8 chars) — no `O`, `0`, `I`, or `1`, so a kid can't misread it off a slip.

**201**
```json
{ "data": { "id": "sc_01JBG...", "code": "CUCH7XK", "printable": "CUCH 7XK",
            "status": "redeemable", "slipHint": "Write this on paper and hide it under the couch cushions." } }
```
**Errors:** `422 VALIDATION_FAILED` (no awards, code collisions, expiry in the past), `403 STEP_UP_REQUIRED`.

### `PATCH /admin/codes/{id}`
Edit label, location note, hint, awards, expiry, `active`. Changing `code` itself is allowed only before the first redemption (`409 CONFLICT` after).
**200** the updated record.

### `POST /admin/codes/{id}/deactivate`
`active=0`, `deactivated_at=now`. Already-redeemed awards are untouched. **200** `{ "data": { "status": "inactive" } }`.

### `GET /admin/codes/{id}/redemptions`
**200** `{ "data": [ { "userId": "u_jackson", "userName": "Jackson", "redeemedAt": "...",
  "awards": { "cp": 20, "ep": 50, "sc": 50, "drawTickets": 1 } } ] }`

### `GET /admin/codes/attempts?userId=&from=&limit=`
Failed-attempt log for parent review.
**200** `{ "data": [ { "userId": "u_jackson", "codeAttempted": "CUCH7XX", "wasValid": false,
  "failureReason": "not_found", "attemptedAt": "..." } ] }`

---

## 8. Pets

### `GET /pets`
All pets you own, with the active one flagged. **200** list of `Pet`.

### `GET /pets/{id}`
```json
{
  "data": {
    "id": "pet_1", "name": "Chonky", "speciesId": "sp_capybara", "speciesSlug": "capybara",
    "speciesName": "Capybara", "rarity": "white",
    "stage": "teen", "derivedStage": "teen", "growthEp": 150,
    "stageThresholds": { "teen": 80, "adult": 240, "elite": 600 },
    "epToNextStage": 90, "hunger": 72, "mood": "happy",
    "isSkeleton": false, "skeletonSince": null,
    "lastCareAt": "...", "lastChoreAt": "...", "lastFedAt": "...",
    "isActive": true, "hatchedAt": "...", "houseOutfitId": "of_house_castle",
    "power": { "key": "chill_boss", "description": "+5% Store Coins on room-bundle chores" },
    "equipped": [ { "inventoryId": "inv_3", "outfitId": "of_hat_cap", "slot": "head" } ]
  }
}
```

### `POST /pets`
Choose a starter or hatch a card-draw pet.

**Body** `{ "speciesId": "sp_capybara", "name": "Chonky", "source": "starter", "cardDrawId": null }`

**201** the pet.

**Errors**

| Code | Cause |
|---|---|
| `409 CONFLICT` | `details.reason = "multi_pet_locked"` — user already has an active pet and `multi_pet_unlocked = 0`. |
| `409 CONFLICT` | `details.reason = "species_not_owned"` when `source='duplicate'` without a matching draw. |
| `422 VALIDATION_FAILED` | Name empty/too long, or species is not a starter while `source='starter'`. |

**Rules**
- First pet: any `is_starter=1` species. Free.
- Additional pets require `multi_pet_unlocked` (set when the first pet reaches `adult`).
- Exactly one `is_active=1` per user — the DB enforces it; activating a new pet deactivates the old one in the same transaction.

### `PATCH /pets/{id}`
Rename (`name` only). No approval needed (SPEC §5: kids name their own pets). **200** the pet. **Errors:** `422 VALIDATION_FAILED`.

### `POST /pets/{id}/activate`
**200** `{ "data": { "activePetId": "pet_1", "deactivated": "pet_2" } }`. **Errors:** `404 NOT_FOUND` (not yours).

### `POST /pets/{id}/care`
Tap-to-pet, play, feed, free daily snack.

**Body** `{ "kind": "feed", "itemId": "of_food_kibble" }`

| kind | Cost | Effect |
|---|---|---|
| `pet` | free | `hunger +0`, `mood='happy'`, resets `last_care_at` |
| `play` | free | `mood='happy'`, resets `last_care_at` |
| `snack` | free, 1/local day | `hunger +10` |
| `feed` | item `price_sc` or `config` cost | `hunger +25`, `growth_ep +5` |

**200**
```json
{ "data": { "pet": { "id": "pet_1", "hunger": 97, "mood": "happy", "isSkeleton": false },
            "scSpent": 5, "balances": { "scBalance": 90 },
            "revived": false, "celebration": { "animation": "hearts", "skippable": true } } }
```
**Errors:** `409 INSUFFICIENT_SC`, `409 CONFLICT` (`details.reason = "snack_already_used"` for a second free snack today), `404 NOT_FOUND`.

### `POST /pets/{id}/revive`
Costs nothing; the act of returning is the fix (SPEC §6: no punishment ladder). Clears `is_skeleton`, `mood='celebrating'`.
**200** `{ "data": { "pet": { "isSkeleton": false, "mood": "celebrating" }, "celebration": { "animation": "lightning_revive", "skippable": true } } }`

### `GET /pets/{id}/evolutions`
**200** `{ "data": [ { "fromStage": "baby", "toStage": "teen", "growthEpAt": 150,
  "triggeredBy": "ep_threshold", "createdAt": "..." } ] }`

### `GET /pets:parade`
The home-screen row: every household pet with state + tier chip, no point numbers.

**200**
```json
{ "data": [ { "userId": "u_tristan", "userName": "Tristan", "petId": "pet_1",
              "speciesSlug": "capybara", "name": "Chonky", "stage": "teen",
              "mood": "happy", "isSkeleton": false, "tier": "bronze" } ] }
```

---

## 9. Card draws

### `GET /draws/state`
**200**
```json
{
  "data": {
    "localDay": "2026-11-11",
    "dailyFree": { "total": 1, "used": 0, "remaining": 1 },
    "purchased": { "max": 1, "used": 0, "remaining": 1, "priceSc": 25 },
    "tickets": 2,
    "pity": { "drawsSinceRare": 7, "threshold": 10, "guaranteedRareIn": 3 },
    "canDraw": true,
    "nextDrawSource": "daily"
  }
}
```

### `GET /draws/odds`
Published odds — shown on the draw screen (kid-gambling research rule, SPEC §13.7).

**200**
```json
{ "data": {
    "rarities": [
      { "key": "white",  "label": "Common", "oddsPct": 60 },
      { "key": "blue",   "label": "Rare",   "oddsPct": 27 },
      { "key": "gold",   "label": "Epic",   "oddsPct": 10 },
      { "key": "purple", "label": "Mythic", "oddsPct": 3 }
    ],
    "pityThreshold": 10,
    "pityRule": "A Rare or better is guaranteed within 10 draws.",
    "disclosure": "No real money. Odds are fixed and shown before you draw."
} }
```

### `POST /draws`
Server-side RNG. **Headers:** `Idempotency-Key`.

**Body** `{ "use": "daily" | "purchased" | "ticket" }`

**200**
```json
{
  "data": {
    "draw": { "id": "cd_9", "source": "daily", "rarity": "gold", "resultKind": "species",
              "costSc": 0, "pityBefore": 7, "pityAfter": 0 },
    "result": {
      "kind": "species",
      "species": { "id": "sp_dragon", "slug": "dragon", "name": "Dragon", "rarity": "gold",
                   "svgBodyKey": "body_dragon", "power": { "key": "hoard_fire", "description": "…" } },
      "petCreated": { "id": "pet_9", "isActive": false }
    },
    "balances": { "scBalance": 90 },
    "reveal": { "animation": "card_flip", "durationMs": 2600, "skippable": true }
  }
}
```

**Result kinds**
| `resultKind` | Meaning |
|---|---|
| `species` | New pet card. Becomes a pet if multi-pet is unlocked, otherwise a collection entry. |
| `outfit` | Cosmetic granted to `inventory`. |
| `duplicate_ep` / `duplicate_sc` | Duplicate species before multi-pet unlock → converted to EP/SC. |
| `currency` | Small SC/EP drop. |

**Rules**
- `daily` — 1 per `localDay` (`draw.daily_free`). 409 `DRAW_DAILY_CAP` if used.
- `purchased` — max 1 per `localDay`, costs `draw.purchase_price_sc` (409 `INSUFFICIENT_SC` / `DRAW_DAILY_CAP`).
- `ticket` — consumes an unconsumed `draw_tickets` row (409 `DRAW_NO_TICKETS`).
- Pity: if `pity_before + 1 >= threshold`, the rarity floor is forced to `blue`.
- `Skip` is purely client-side: `reveal.durationMs` may be collapsed to 0 and the final card rendered immediately. No server round-trip.
- No countdowns, no FOMO timers, no paid currency.

**Errors:** `409 DRAW_DAILY_CAP`, `409 DRAW_NO_TICKETS`, `409 INSUFFICIENT_SC`, `403 TIER_REQUIRED`, `409 IDEMPOTENCY_KEY_REUSED`.

### `GET /draws/history?limit=20&cursor=`
**200** list of past draws with `rarity`, `resultKind`, `resultName`, `createdAt`.

---

## 10. Store

### `GET /store/prizes?section=&affordable=`
**200**
```json
{
  "data": [
    { "id": "pr_1", "slug": "castle-house", "name": "Castle Pet House", "emoji": "🏰",
      "description": "A tiny castle for your creature.", "section": "digital", "kind": "cosmetic",
      "priceSc": 120, "minTier": "bronze", "stock": null, "perUserLimit": 1,
      "locked": false, "lockedReason": null, "affordable": false,
      "outfitId": "of_house_castle", "seasonTag": null }
  ],
  "meta": { "scBalance": 45, "tier": "bronze", "discountPct": 0 }
}
```
`locked` is true when the caller's tier is below `minTier` (`lockedReason: "tier"`) or stock is 0 (`lockedReason: "stock"`).

### `GET /store/prizes/{id}`
**200** the prize plus `cashEstimate` for `kind='cash'` (`{ "cents": 500, "rateLabel": "100 pts = $1" }`).

### `POST /store/redeem`
**Headers:** `Idempotency-Key`.

**Body** `{ "prizeId": "pr_1", "note": "for my castle" }`

**201**
```json
{
  "data": {
    "redemption": { "id": "sr_9", "status": "requested", "scSpent": 120,
                    "payoutMode": "weekly", "requestedAt": "..." },
    "balances": { "scBalance": 30 },
    "fulfillment": { "required": true, "message": "Dad will approve this — usually same day." },
    "granted": null
  }
}
```
For `kind='cosmetic'` the item is granted immediately and `fulfillment.required=false`:
```json
"granted": { "inventoryId": "inv_9", "outfitId": "of_house_castle", "equipped": false }
```

**Errors**

| Code | Cause |
|---|---|
| `409 INSUFFICIENT_SC` | Balance below price (after tier discount). |
| `403 TIER_REQUIRED` | Below `prize.minTier`; `details.required = "gold"`. |
| `409 PRIZE_OUT_OF_STOCK` | `stock = 0`. |
| `409 PRIZE_LIMIT_REACHED` | `per_user_limit` already reached. |
| `422 VALIDATION_FAILED` | Cash prize requested below Silver. |

**Rules**
- SC is debited **immediately** via a `points_ledger` row `kind='store_purchase'` — the DB trigger rejects any overdraft.
- Tier discount (`tiers.store_discount_pct`) is applied before the debit and the effective price is snapshotted in `sc_spent`.
- `payout_mode`: `daily` if the caller's tier has `allows_daily_cashout=1`, else `weekly`.
- Denial or cancellation refunds with a `kind='refund'` row referencing the original debit.

### `POST /me/redemptions/{id}/cancel`
Only while `status='requested'`. Refunds in full. **200** `{ "data": { "status": "cancelled", "refundedSc": 120 } }`
**Errors:** `409 CONFLICT` (already approved/fulfilled).

### `GET /admin/redemptions?status=&limit=&cursor=`
**200** list with user, prize, `scSpent`, `cashCents`, `payoutMode`, `batchId`.

### `POST /admin/redemptions/{id}/decide`
**Body** `{ "decision": "approve" | "deny", "note": "…" }`
**200** the redemption. Denial refunds SC. **Errors:** `409 CONFLICT` (not `requested`), `403 STEP_UP_REQUIRED`.

### `POST /admin/redemptions/{id}/fulfill`
Marks handed-over (cash in hand, subscription activated, privilege granted).
**Body** `{ "note": "handed $5 at dinner" }` → **200** `{ "data": { "status": "fulfilled", "fulfilledAt": "..." } }`

### `POST /admin/prizes` / `PATCH /admin/prizes/{id}` / `DELETE /admin/prizes/{id}`
Create / update / soft-deactivate. `DELETE` sets `is_active=0`; existing redemptions are untouched.
**201** / **200** / **200**.

### `GET /admin/cashout/batches?status=`
**200** `{ "data": [ { "id": "cb_1", "mode": "weekly", "periodStart": "2026-11-09",
  "periodEnd": "2026-11-15", "status": "open", "totalCents": 1500, "itemCount": 3 } ] }`

### `POST /admin/cashout/batches`
Runs a settlement batch: collects `approved` cash redemptions in the period into one batch.
**Body** `{ "mode": "weekly", "periodStart": "2026-11-09", "periodEnd": "2026-11-15" }`
**201** the batch with `totalCents` and `itemCount`. **Errors:** `409 CONFLICT` (overlapping open batch).

### `POST /admin/cashout/batches/{id}/settle`
**200** `{ "data": { "status": "settled", "totalCents": 1500, "settledAt": "..." } }`

---

## 11. Inventory & dress-up

### `GET /inventory?equipped=&category=`
**200**
```json
{ "data": [ { "id": "inv_3", "outfitId": "of_hat_cap", "name": "Backwards Cap",
              "category": "hat", "slot": "head", "rarity": "white",
              "quantity": 1, "equipped": true, "targetKind": "pet", "targetId": "pet_1",
              "acquiredVia": "draw", "acquiredAt": "..." } ] }
```

### `GET /outfits?category=&rarity=`
The catalog (including store-only items, flagged `owned: false`).
**200** list of `Outfit` with `owned`, `priceSc`, `layerSlot`, `appliesTo`.

### `POST /inventory/{id}/equip`
**Body** `{ "targetKind": "pet", "targetId": "pet_1" }`
**200** `{ "data": { "equipped": true, "slot": "head", "replacedInventoryId": "inv_2" } }`
Only one item per slot per target — the DB enforces it with a partial unique index, and the API returns the displaced item so the UI can animate the swap.
**Errors:** `409 CONFLICT` (wrong slot for the target), `403 FORBIDDEN` (pet belongs to someone else).

### `POST /inventory/{id}/unequip`
**200** `{ "data": { "equipped": false } }`

---

## 12. Check-in & streaks

### `POST /checkins`
One per `localDay`. Feeds the pet and awards the check-in bonus in a single event (SPEC §11 blue #12).

**Headers:** `Idempotency-Key`.
**Body** `{}`

**200**
```json
{
  "data": {
    "alreadyCheckedIn": false,
    "localDay": "2026-11-11",
    "streak": { "before": 3, "after": 4, "longest": 11, "freezeUsed": false },
    "awards": { "cp": 5, "ep": 5, "streakBonus": null },
    "pet": { "id": "pet_1", "hunger": 85, "mood": "celebrating", "isSkeleton": false },
    "balances": { "cpEarned": 50, "epEarned": 50 }
  }
}
```
A repeat call the same day returns **200** with `alreadyCheckedIn: true` and zero awards — never a 409. Kids double-tap.

**Errors:** `429 RATE_LIMITED`.

### `GET /checkins?from=&to=`
History for the streak calendar. **200** list of `{ localDay, streakAfter, cpAwarded }`.

---

## 13. Notifications & nudges

### `GET /notifications?unreadOnly=true&limit=20&cursor=`
**200**
```json
{ "data": [ { "id": "nt_1", "kind": "nudge", "title": "Your pet misses you 🦎",
              "body": "Come say hi!", "payload": {}, "priority": "normal",
              "readAt": null, "createdAt": "..." } ],
  "meta": { "unread": 1 } }
```

### `POST /notifications/{id}/read` → **200** `{ "data": { "readAt": "..." } }`
### `POST /notifications/read-all` → **200** `{ "data": { "marked": 4 } }`
### `POST /notifications/{id}/dismiss` → **200** `{ "data": { "dismissed": true } }`

### `POST /admin/nudges`
**Body**
```json
{ "userIds": ["u_jackson", "u_isabella"], "template": "pet_missed",
  "title": "Your pet misses you 🦎", "body": "Come say hi!",
  "scheduledFor": "2026-11-11T23:00:00.000Z", "priority": "normal" }
```
`template` ∈ `pet_missed` \| `chores_close` \| `tier_close` \| `custom`. With `template`, `title`/`body` are optional overrides.
**201** `{ "data": { "created": 2, "scheduled": true, "quietHoursSkipped": 0 } }`
**Rules:** quiet hours 20:00–08:00 local suppress delivery unless `priority: "high"` with `overrideQuietHours: true` (audited). **Errors:** `403 STEP_UP_REQUIRED`, `422 VALIDATION_FAILED`.

### `POST /push/subscribe`
**Body** `{ "endpoint": "https://…", "keys": { "p256dh": "…", "auth": "…" }, "deviceId": "…" }` → **201** `{ "data": { "subscribed": true } }`
### `DELETE /push/subscribe` — body `{ "endpoint": "…" }` → **204**.

---

## 14. AI pet chat (P4, dormant until configured)

### `POST /chat`
**Body** `{ "message": "what should I clean next?" }`
**200**
```json
{
  "data": {
    "messageId": "cm_9",
    "reply": "I'm an AI buddy, not a real creature! 🦎 But your living room vacuum is still open — 20 points!",
    "disclosure": "ai",
    "guardrails": { "topicScoped": true, "redactions": [] },
    "remainingToday": 17
  }
}
```
**Rules**
- If `ai.enabled = 0` → `503 AI_DISABLED` (the UI hides the chat button entirely).
- The server injects the per-child profile using **pet-side nicknames, no real age**, and enforces the AI disclosure in the response pipeline — not merely in the system prompt (red #13). A reply that claims to be real/alive/sentient is regenerated once, then replaced with a canned line and logged.
- Every message is written with the retention window (`ai.log_retention_days`), parent-visible by default.
- **Errors:** `503 AI_DISABLED`, `502 AI_UPSTREAM_ERROR`, `422 AI_GUARDRAIL_BLOCKED`, `429 RATE_LIMITED`, `422 VALIDATION_FAILED` (over `ai.max_reply_chars` input cap).

### `GET /chat/messages?limit=20&cursor=`
Your own history. **200** list of `{ id, role: "child"|"pet", text, createdAt }`.

### `GET /admin/chat/logs?userId=&from=&limit=`
Parent view. **200** list with `userId`, `role`, `text`, `createdAt`, `flagged`.

### `GET /admin/ai/config` / `PUT /admin/ai/config`
`PUT` body `{ "enabled": true, "baseUrl": "https://dialagram.me/router/v1", "apiKey": "sk-…", "model": "…", "maxReplyChars": 600, "logRetentionDays": 30 }`.
The key is write-only; `GET` returns `"apiKey": "sk-…abcd"` (last 4). `PUT` validates the base URL by fetching `/v1/models` before saving.
**Errors:** `422 VALIDATION_FAILED` (`models_unreachable`), `403 STEP_UP_REQUIRED`.

---

## 15. Admin — users, points, audit, jobs

### `GET /admin/users`
**200**
```json
{ "data": [ { "id": "u_tristan", "username": "tristan", "displayName": "Tristan", "role": "member",
              "isActive": true, "tier": "bronze", "cpMonth": 45,
              "scBalance": 45, "streak": 3, "activePetId": "pet_1",
              "lastLoginAt": "...", "openClaims": 1 } ] }
```

### `POST /admin/users`
**Body** `{ "username": "izzy", "displayName": "Izzy", "role": "member", "pin": "913377", "avatarKey": "av_izzy", "birthYear": 2016 }`
**201** the user. **Errors:** `409 CONFLICT` (username taken), `422 VALIDATION_FAILED` (PIN too short).

### `PATCH /admin/users/{id}`
Edit `displayName`, `role`, `avatarKey`, `accentColor`, `isActive`, `chatOptIn`, `multiPetUnlocked`, `quietHours*`.
**200** the user. **Errors:** `422 UNKNOWN_FIELD` (points and PIN have dedicated routes), `403 STEP_UP_REQUIRED`.

### `POST /admin/users/{id}/pin-reset`
**Body** `{ "newPin": "448210", "mustChange": true }`
**200** `{ "data": { "sessionsRevoked": 3, "mustChangePin": true } }` — also revokes every session for that user.

### `POST /admin/points-adjust`
The only way to move points by hand. Requires step-up and writes an audit row with a mandatory reason.

**Body**
```json
{ "userId": "u_jackson", "cp": 20, "ep": 20, "sc": 20,
  "reason": "Helped carry groceries unprompted", "countsTowardTier": true }
```
Negative values are allowed (`cp:-10`) except that SC cannot go below zero and EP cannot go negative.

**201**
```json
{ "data": { "ledgerId": "pl_9",
            "balances": { "cpEarned": 74, "epEarned": 74, "scBalance": 74 },
            "tier": { "before": "bronze", "after": "bronze", "changed": false } } }
```
**Errors:** `409 INSUFFICIENT_SC`, `409 INSUFFICIENT_EP`, `422 VALIDATION_FAILED` (missing reason, all-zero deltas), `403 STEP_UP_REQUIRED`.

### `POST /admin/penalties/{id}/settle`
Resolve an unsettled recheck penalty so the kid can re-claim.
**Body** `{ "mode": "paid" | "absorbed" | "waived" }`
- `paid` — the points stay deducted.
- `absorbed` / `waived` — posts a compensating `penalty_absorbed` row and zeroes the realized amounts.
**200** `{ "data": { "settled": true, "mode": "absorbed", "releasedCp": 0 } }`

### `GET /admin/audit?entityType=&entityId=&actorId=&action=&from=&to=&limit=&cursor=`
**200**
```json
{ "data": [ { "id": "al_1", "actorId": "u_kim", "actorRole": "coadmin",
              "action": "claim.approve", "entityType": "claim", "entityId": "cl_1",
              "before": { "status": "pending" }, "after": { "status": "approved" },
              "approvalId": "aa_1", "requestId": "req_…", "localDay": "2026-11-11",
              "createdAt": "..." } ] }
```

### `GET /admin/config` / `PATCH /admin/config`
`GET` returns all keys with `value`, `valueType`, `description`; secrets masked.
`PATCH` body `{ "family.timezone": "America/Chicago", "penalty.recheck_pct": 10 }` — validates each key against `value_type` and rejects unknown keys.
**200** the updated config. **Errors:** `422 UNKNOWN_FIELD`, `422 VALIDATION_FAILED` (invalid IANA timezone).

### `GET /admin/dashboard`
Today at a glance: pending claims, approvals in the last 24 h, SC spent, active skeletons, unread nudges, per-kid CP earned today.

### `POST /admin/jobs/monthly-reset`
Runs the tier soft reset for the current `monthKey`. Idempotent (`tier_snapshots` PK on `user_id+month_key`).
**200** `{ "data": { "monthKey": "2026-11", "usersProcessed": 5, "tiersDropped": 1, "skipped": 0 } }`
**Rules:** a user drops at most one tier; `grandfathered_store_until` extends real-store access one month past a drop below Silver. `tier.reset_mode='hard'` resets to Bronze instead.

### `POST /admin/jobs/pet-decay`
Recomputes hunger and skeleton state. Safe to run hourly; also runs on every `/me` hit.
**200** `{ "data": { "petsProcessed": 5, "skeletonsEntered": 0, "revived": 0 } }`

---

## 16. System

### `GET /health` — public
**200** `{ "data": { "status": "ok", "version": "1.0.0", "db": "ok", "uptimeSeconds": 91234 } }`

### `GET /time` — public
Lets the client render "resets in 3h" without guessing the timezone.
**200**
```json
{ "data": { "serverTime": "2026-11-11T14:42:20.686Z",
            "localDay": "2026-11-11", "localTime": "08:42",
            "timezone": "America/Chicago", "monthKey": "2026-11" } }
```

### `GET /config/public`
Only non-sensitive keys the UI needs: `family.name`, `family.timezone`, `draw.pity_threshold`, `codes.max_failed_attempts`, `codes.attempt_window_minutes`, `pet.skeleton_after_hours`, `session.idle_lock_seconds`, `ai.enabled`, store cashout labels.
**200** `{ "data": { "family.name": "Wobbly Chores", … } }`

---

## 17. Offline queue contract (PWA)

The Dexie queue stores `{ id, method, path, body, idempotencyKey, queuedAt, attempts }`. On reconnect it flushes FIFO.

| Rule | Detail |
|---|---|
| Every queued mutation carries a client-generated `Idempotency-Key` | Generated once at enqueue, reused on every retry. This is what makes a double-flush safe. |
| Retry on | network error, `5xx`, `429` (honouring `Retry-After`) |
| Do not retry on | `4xx` except 429 — surface the error to the kid |
| Conflict resolution | `409 CLAIM_ALREADY_OPEN` / `CHORE_ALREADY_PAID` → drop the queued item and reconcile from `GET /me` |
| Ordering | claims before check-ins; store redemptions last |
| Expiry | queued items older than 24 h are dropped with an in-app notice (a stale chore claim is worse than none) |
| Day boundary | `localDay` is always re-derived on the server at flush time; an item queued at 23:58 and flushed at 00:03 belongs to the new day |

### 17.1 Batch sync endpoints

`OFFLINE-SYNC-PROTOCOL.md` owns the client queue algorithm (outbox table, backoff, flush ordering). This document owns the wire shape. Both endpoints are thin wrappers over the same handlers as the single-resource routes — the per-op semantics, validation, and error codes are identical to §6–§12.

### `POST /sync/push`
Up to **25 ops** per call, applied in order, each in its own savepoint. One failing op does not roll back the others.

**Headers:** `Idempotency-Key` (one per flush), `X-Device-Id`.

**Body**
```json
{
  "deviceId": "dv_01",
  "ops": [
    { "opId": "0f9c1c7e-...", "type": "claim.submit", "entity": "claim",
      "entityId": "tmp_cl_1", "payload": { "choreId": "ch_vacuum", "checklist": [] } },
    { "opId": "1a2b3c4d-...", "type": "checkin.create", "entity": "checkin",
      "entityId": null, "payload": {} }
  ]
}
```

**200**
```json
{
  "data": {
    "serverTime": "2026-11-11T18:04:13.001Z",
    "cursor": 2091,
    "results": [
      { "opId": "0f9c1c7e-...", "status": "applied", "entity": "claim",
        "entityId": "cl_01JBG...", "clientEntityId": "tmp_cl_1", "version": 1 },
      { "opId": "1a2b3c4d-...", "status": "rejected", "code": "CHORE_ALREADY_PAID",
        "message": "You already got points for that today." }
    ]
  }
}
```

`status`: `applied` \| `rejected` \| `duplicate`. `rejected` carries the same `code` values as the single-resource routes. A `duplicate` op (same `opId` seen before) returns the original result with `status: "duplicate"`.

`clientEntityId` maps a client-side temporary id (`tmp_cl_1`) to the server id so the outbox can rewrite local rows.

### `GET /sync/pull?cursor=2091&limit=500`
Delta feed of everything the client renders: `users`, `chores`, `claims`, `pets`, `balances`, `tiers`, `notifications`, `inventory`, `drawState`.

**200**
```json
{
  "data": {
    "cursor": 2431,
    "hasMore": false,
    "serverTime": "2026-11-11T18:04:13.001Z",
    "localDay": "2026-11-11",
    "changed": {
      "claims": [ { "id": "cl_1", "status": "approved", "version": 2 } ],
      "balances": { "cpEarned": 75, "cpHeld": 0, "cpProjected": 75, "epEarned": 75, "scBalance": 75 },
      "pets": [ { "id": "pet_1", "growthEp": 180, "stage": "teen" } ]
    },
    "deleted": { "claims": [], "chores": [] }
  }
}
```

`cursor` is a server-side monotonic sequence, not a timestamp — clock skew cannot lose a change. `deleted` is required because a client that missed a tombstone would otherwise keep a ghost row forever.

**Note on casing:** where `OFFLINE-SYNC-PROTOCOL.md` shows `device_id`, `op_id`, `entity_id`, or `server_time`, the camelCase names in this section govern the wire. The sync doc's examples need a casing pass to match §18.

---

## 18. Field naming: DB → JSON

| DB column | JSON field |
|---|---|
| `points_ledger.cp_delta` / `ep_delta` / `sc_delta` | `cp` / `ep` / `sc` |
| `v_user_balances.cp_earned` / `cp_held` / `cp_projected` | `balances.cpEarned` / `cpHeld` / `cpProjected` |
| `v_user_balances.ep_earned` | `balances.epEarned` |
| `v_user_balances.sc_balance` | `balances.scBalance` |
| `claims.points_base` / `points_deep_clean` / `points_total` | `pointsBase` / `pointsDeepClean` / `pointsTotal` |
| `claims.local_day` | `localDay` |
| `claims.pay_period_key` | `payPeriodKey` |
| `claims.sendback_count` | `sendbackCount` |
| `pets.growth_ep` | `growthEp` |
| `pets.is_skeleton` | `isSkeleton` |
| `store_redemptions.sc_spent` | `scSpent` |
| `store_prizes.price_sc` | `priceSc` |
| `secret_codes.cp_reward` / `ep_reward` / `sc_reward` | `awards.cp` / `ep` / `sc` |
| `tiers.min_cp_month` | `minCp` |
| `*_json` columns | the parsed array/object, same name without the suffix |

Rule: snake_case never appears on the wire; `snake_case` never appears in JSON.

---

## 19. Endpoint index

| # | Method | Path | Role | Phase |
|---|---|---|---|---|
| 1 | POST | `/auth/login` | public | P1 |
| 2 | POST | `/auth/unlock` | auth | P1 |
| 3 | POST | `/auth/lock` | auth | P1 |
| 4 | POST | `/auth/refresh` | auth | P1 |
| 5 | POST | `/auth/logout` | auth | P1 |
| 6 | GET | `/auth/session` | auth | P1 |
| 7 | POST | `/auth/pin` | auth | P1 |
| 8 | POST | `/admin/step-up` | admin/coadmin | P1 |
| 9 | GET | `/admin/approvals` | admin | P1 |
| 10 | POST | `/admin/approvals/{id}/decide` | admin | P1 |
| 11 | GET | `/me` | auth | P1 |
| 12 | PATCH | `/me` | auth | P1 |
| 13 | GET | `/me/points` | auth | P1 |
| 14 | GET | `/me/tier` | auth | P1 |
| 15 | GET | `/me/streak` | auth | P1 |
| 16 | GET | `/me/redemptions` | auth | P1 |
| 17 | GET | `/chores` | auth | P1 |
| 18 | GET | `/chores/{id}` | auth | P1 |
| 19 | POST | `/chores` | admin | P1 |
| 20 | PATCH | `/chores/{id}` | admin | P1 |
| 21 | DELETE | `/chores/{id}` | admin | P1 |
| 22 | POST | `/chores:batch` | admin | P1 |
| 23 | PUT | `/chores/{id}/schedule` | admin | P1 |
| 24 | GET | `/rooms` | auth | P1 |
| 25 | GET | `/rooms/{roomTag}/bundle` | auth | P2 |
| 26 | POST | `/admin/bundles` | admin | P2 |
| 27 | PATCH | `/admin/bundles/{id}` | admin | P2 |
| 28 | POST | `/claims` | auth | P1 |
| 29 | GET | `/claims` | auth | P1 |
| 30 | GET | `/claims/{id}` | auth | P1 |
| 31 | POST | `/claims/{id}/resubmit` | auth | P1 |
| 32 | POST | `/claims/{id}/approve` | admin/coadmin | P1 |
| 33 | POST | `/claims/{id}/sendback` | admin/coadmin | P1 |
| 34 | POST | `/claims/{id}/cancel` | auth | P1 |
| 35 | POST | `/claims/{id}/photos` | auth | P2 |
| 36 | GET | `/admin/queue` | admin/coadmin | P1 |
| 37 | POST | `/codes/redeem` | auth | P1 |
| 38 | GET | `/admin/codes` | admin/coadmin | P1 |
| 39 | POST | `/admin/codes` | admin | P1 |
| 40 | PATCH | `/admin/codes/{id}` | admin | P1 |
| 41 | POST | `/admin/codes/{id}/deactivate` | admin | P1 |
| 42 | GET | `/admin/codes/{id}/redemptions` | admin/coadmin | P1 |
| 43 | GET | `/admin/codes/attempts` | admin/coadmin | P1 |
| 44 | GET | `/pets` | auth | P1 |
| 45 | GET | `/pets/{id}` | auth | P1 |
| 46 | POST | `/pets` | auth | P1 |
| 47 | PATCH | `/pets/{id}` | auth | P1 |
| 48 | POST | `/pets/{id}/activate` | auth | P1 |
| 49 | POST | `/pets/{id}/care` | auth | P1 |
| 50 | POST | `/pets/{id}/revive` | auth | P2 |
| 51 | GET | `/pets/{id}/evolutions` | auth | P1 |
| 52 | GET | `/pets:parade` | auth | P1 |
| 53 | GET | `/draws/state` | auth | P2 |
| 54 | GET | `/draws/odds` | auth | P2 |
| 55 | POST | `/draws` | auth | P2 |
| 56 | GET | `/draws/history` | auth | P2 |
| 57 | GET | `/store/prizes` | auth | P1 |
| 58 | GET | `/store/prizes/{id}` | auth | P1 |
| 59 | POST | `/store/redeem` | auth | P1 |
| 60 | POST | `/me/redemptions/{id}/cancel` | auth | P1 |
| 61 | GET | `/admin/redemptions` | admin/coadmin | P1 |
| 62 | POST | `/admin/redemptions/{id}/decide` | admin/coadmin | P1 |
| 63 | POST | `/admin/redemptions/{id}/fulfill` | admin/coadmin | P1 |
| 64 | POST | `/admin/prizes` | admin | P1 |
| 65 | PATCH | `/admin/prizes/{id}` | admin | P1 |
| 66 | DELETE | `/admin/prizes/{id}` | admin | P1 |
| 67 | GET | `/admin/cashout/batches` | admin | P1 |
| 68 | POST | `/admin/cashout/batches` | admin | P1 |
| 69 | POST | `/admin/cashout/batches/{id}/settle` | admin | P1 |
| 70 | GET | `/inventory` | auth | P2 |
| 71 | GET | `/outfits` | auth | P2 |
| 72 | POST | `/inventory/{id}/equip` | auth | P2 |
| 73 | POST | `/inventory/{id}/unequip` | auth | P2 |
| 74 | POST | `/checkins` | auth | P1 |
| 75 | GET | `/checkins` | auth | P1 |
| 76 | GET | `/notifications` | auth | P1 |
| 77 | POST | `/notifications/{id}/read` | auth | P1 |
| 78 | POST | `/notifications/read-all` | auth | P1 |
| 79 | POST | `/notifications/{id}/dismiss` | auth | P1 |
| 80 | POST | `/admin/nudges` | admin/coadmin | P1 |
| 81 | POST | `/push/subscribe` | auth | P2 |
| 82 | DELETE | `/push/subscribe` | auth | P2 |
| 83 | POST | `/chat` | auth | P4 |
| 84 | GET | `/chat/messages` | auth | P4 |
| 85 | GET | `/admin/chat/logs` | admin | P4 |
| 86 | GET | `/admin/ai/config` | admin | P4 |
| 87 | PUT | `/admin/ai/config` | admin | P4 |
| 88 | GET | `/admin/users` | admin | P1 |
| 89 | POST | `/admin/users` | admin | P1 |
| 90 | PATCH | `/admin/users/{id}` | admin | P1 |
| 91 | POST | `/admin/users/{id}/pin-reset` | admin | P1 |
| 92 | POST | `/admin/points-adjust` | admin | P1 |
| 93 | POST | `/admin/penalties/{id}/settle` | admin | P1 |
| 94 | GET | `/admin/audit` | admin | P1 |
| 95 | GET | `/admin/config` | admin | P1 |
| 96 | PATCH | `/admin/config` | admin | P1 |
| 97 | GET | `/admin/dashboard` | admin/coadmin | P1 |
| 98 | POST | `/admin/jobs/monthly-reset` | admin | P1 |
| 99 | POST | `/admin/jobs/pet-decay` | admin | P1 |
| 100 | GET | `/health` | public | P1 |
| 101 | GET | `/time` | public | P1 |
| 102 | GET | `/config/public` | public | P1 |
| 103 | POST | `/sync/push` | auth | P1 |
| 104 | GET | `/sync/pull` | auth | P1 |

---

## 20. Invariants the API must never violate

These are backed by DB constraints/triggers, so a route handler bug becomes a 500 rather than corrupt data. Route code should still pre-check to return a friendly error.

1. No balance is ever stored — every number returned comes from `points_ledger` SUMs.
2. Store Coins can never go negative; EP can never go negative.
3. `points_ledger` and `audit_log` rows are never updated or deleted.
4. One open claim per (user, chore); one paid claim per (user, chore, pay period).
5. A penalty keyed to (user, chore, day) survives claim cancellation and blocks re-claim until settled.
6. Exactly one active pet per user.
7. A `single_use` code can be redeemed exactly once; `per_child` once per child.
8. Every admin mutation leaves an `audit_log` row with a non-null actor.
9. `localDay` is always server-derived; a client-supplied date is rejected, never coerced.
