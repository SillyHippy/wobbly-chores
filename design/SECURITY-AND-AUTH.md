# Security & Authentication Model
**Project:** Wobbly Chores (Kids Chore Chart + Virtual Pet) · **Date:** 2026-11-11
**Status:** Design proposal, P1-blocking · **Companion docs:** `OFFLINE-SYNC-PROTOCOL.md`, `CAPACITOR-MOBILE-SPEC.md`
**Grounded in:** `SPEC.md` §2/§4/§5/§7/§8/§15, `BUILD-PLAN.md` M2, `DESIGN-ANNEX.md`

---

## 1. Threat model

### 1.1 Assets, in order of what actually matters

| # | Asset | Loss looks like |
|---|---|---|
| A1 | **Store Coin balance / real-money payouts** | Kid mints coins, or a sibling spends another's balance |
| A2 | **Photos of the inside of the house** | EXIF GPS + a child's bedroom photo on a VPS |
| A3 | **Admin capability** | A 10-year-old adjusts points, edits codes, reads chat logs |
| A4 | **Identity** | Sibling rides an open session and claims chores as another kid |
| A5 | **The AI chat channel** | Provider key leak, or a child's profile data sent to a third party |
| A6 | **Audit trail integrity** | Points history rewritten so theft is invisible |

### 1.2 Actors

| Actor | Capability | Motivation |
|---|---|---|
| Isabella (10) | Own phone/PWA, curiosity, no tooling | Wants coins; will tap anything; will guess a 4-digit PIN |
| Jackson (11) | Same, plus YouTube-taught "hacks", devtools curiosity | Wants the Wobbly items |
| Tristan (15) | Comfortable with devtools, can edit IndexedDB, can read this repo | Bored; may probe for fun, not malice |
| Joseph / Kimberly | Full admin | — |
| **The internet** | The VPS is on a public HTTPS subdomain. Every endpoint is world-reachable | Credential stuffing, scraping, exploit bots |
| Thief / houseguest | Physical device access, unlocked screen | Photos, tokens |

### 1.3 The trust boundary that decides the whole design

**The client is hostile. Every security control lives on the server or in the OS keystore —
never in JavaScript that a 15-year-old can edit.**

| Control | Enforced by | Can the client fake it? |
|---|---|---|
| PIN is correct | Server (Argon2id) | No |
| Offline unlock succeeds | Device (PBKDF2 verifier in keystore) | **Yes — by design, and it grants nothing** |
| Points are awarded | Server state machine (`OFFLINE-SYNC` §8) | No |
| Admin authority | Server role check + dual control | No |
| Secret code is valid | Server HMAC lookup | No |
| Photo has no GPS | Server re-encode (client strip is only an optimization) | No |
| Parental gate (math challenge) | Client UI | **Yes — it is anti-accident, not anti-attacker** |
| Card-draw RNG | Server | No |

That last-but-one row is the honest framing of `SPEC.md` §2's parental gate. A hold-to-confirm
plus arithmetic stops Isabella from wandering into the admin screen. It does not stop Jackson,
and it must never be described as if it does. The control that stops Jackson is the admin PIN
plus §7 dual control.

---

## 2. Identity model

`SPEC.md` §2: individual logins, **username + PIN, not email**, no exclusive device binding,
session auto-locks on background. `BUILD-PLAN.md` M2 says "PIN login (6-digit minimum)"; the
build brief says "kid 4-digit quick PIN". These conflict, and the resolution is not a
compromise — it's a consequence of §1.3.

### 2.1 Decision: the PIN is a UI gate; the token is the credential

| Role | PIN length | Rationale |
|---|---|---|
| `kid` (Isabella, Jackson) | **4 digits** | The product requirement. A 10-year-old will not reliably type 6 digits 15× a day. |
| `teen` (Tristan) | **4–8, their choice** | Defaults to 4; the UI nudges toward 6. |
| `admin` (Joseph, Kimberly) | **6 digits minimum**, 8 recommended | Guards money and A3. Enforced server-side at PIN set time. |

A 4-digit PIN is 10⁴ — cryptographically worthless. It is acceptable here **only** because:

1. **It confers zero server authority.** A correct offline PIN lets you *see* your own cached
   chores and *queue* claims. The server prices, validates, and pays. Forging the local
   verifier gains a kid exactly one thing: the ability to fake their own screen.
2. **The actual credential is a 256-bit refresh token in the Android keystore / iOS Keychain**
   that no PIN guess can produce.
3. **Guessing is metered server-side, globally per account** (§8), so parallel attempts don't
   help: 10⁴ guesses at 5 per 15 minutes is ~20 days of continuous attempts.

`config.pin_min_len_override` (admin, dual-control) can force 6 for everyone if Joseph prefers
the stricter reading of BUILD-PLAN. Default: the per-role table above.

### 2.2 Accounts

```sql
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL COLLATE NOCASE UNIQUE,  -- picked from icons; not a secret
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('kid','teen','admin')),
  pin_hash      TEXT NOT NULL,        -- argon2id, per-user salt embedded
  pin_updated_at TEXT NOT NULL,
  avatar_id     TEXT NOT NULL,
  color         TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL
);
```

`username` is public within the household (it's the icon label). It is never a secret and is
never used alone for anything. There is no email, no password reset flow, no recovery
question — recovery is "Joseph sets a new PIN from the admin screen" (§7, class B).

### 2.3 The "parent master PIN"

The brief asks for a parent master PIN. Implemented as **two separate things**, because one
shared admin PIN would quietly destroy the feature red #1 exists to provide.

| | Per-admin PIN (**primary**) | Household master PIN (**break-glass only**) |
|---|---|---|
| Who | Joseph, Kimberly — one each | One per household |
| Length | 6+, 8 recommended | 8 |
| Used for | Every admin login and class-B step-up | Recovering a lost admin device; restoring admin access when the only admin phone is gone |
| Attribution | Perfect — the audit log knows exactly who | `actor: "master_pin"` on every row, flagged `sensitive: true` |
| Stored | Argon2id in `users.pin_hash` | Argon2id in `config.master_pin_hash`, separate pepper |
| Where the human keeps it | Their head | **Printed on a card, in a drawer** — not memorised, not reused |

Why not one shared PIN for daily admin work: if Joseph and Kimberly both type the same code, the
audit log can no longer answer "who adjusted Jackson's points", and the dual-control check in
§7.1 ("the actor can never approve their own action") has nothing to compare. Attribution is the
control; a shared secret deletes it.

Guards on the master PIN, because it is the highest-value secret in the system:

- Cannot be used to *log in* — only to authorise a step-up or re-enroll a device. (A login-grade
  master PIN is a single point of total compromise.)
- Maximum **2 uses per 30 days**; each use pushes a notification to both admins.
- Rotating it (class C) is required after any use, and the admin UI nags until it's done.
- Single-use binding: when used for device recovery, it mints a one-time enrollment token that
  expires in 10 minutes and works for exactly one device.

If Joseph would rather not have it at all, set `master_pin_enabled = false` and accept that a
lost admin phone requires physical access to the VPS to recover — which is a legitimate choice
for a house where the phones don't leave.

---

## 3. The three credentials

Conflating these is the most common way this class of app gets broken. They are separate
things with separate lifetimes and separate storage.

| | **Unlock verifier** | **Refresh token** | **Access token** |
|---|---|---|---|
| Purpose | Re-open the UI as a cached user | Long-lived session proof | Authorize API calls |
| Secret material | `PBKDF2(PIN, device_salt, 600k)` | 256-bit random, opaque | HS256 JWT |
| Stored | Keystore/Keychain, per (device, user) | Keystore, per (device, user) | Memory only |
| Lifetime | Until PIN change / 10 failed unlocks | 30 days sliding, 90 day absolute | 15 min |
| Verified by | Device (offline) | Server (hashed lookup) | Server (signature) + client (`exp`) |
| Works offline | **Yes** | N/A (needs network to exchange) | Yes, until `exp` |
| Revocable | Locally, by wiping | **Yes, per device** | No (short TTL is the control) |

Why a JWT at all for 5 users: because the client must be able to answer "is my token still
usable?" **while offline**, without a round trip. `exp` is locally checkable; an opaque token
is not. That is the whole justification, and 15 minutes is short enough that revocation
latency is acceptable.

```ts
// JWT claims
{ sub: "u_jackson", role: "kid", did: "dv_7f3a", jti: "…", iat: 1762884000, exp: 1762884900 }
```
`did` (device id) binds the token to the device that minted it, so a token lifted from one
phone can't be replayed from another — without "binding" the *account* to a device, which
`SPEC.md` §2 explicitly forbids (any kid may log in on any phone in the house).

---

## 4. Authentication flows

### 4.1 Enrolling a device (needs network, once)

```
pick user icon → enter PIN
   → POST /api/v1/auth/login { username, pin, device: { id, label, platform } }
   ← 200 { access_token, refresh_token, user, family_tz, pin_policy }
   → store refresh_token in secure storage
   → derive + store unlock verifier: salt = random(16), verifier = PBKDF2(pin, salt, 600k)
   → GET /sync/pull?cursor=0   (bootstrap, OFFLINE-SYNC §12)
```

The verifier is stored **only** as `{salt, iterations, hash}` keyed by `(device_id, user_id)`.
The PIN itself is never persisted, never logged, and never leaves the device except inside the
TLS login request.

Calibration: 600k PBKDF2-SHA256 iterations targets ~400–700 ms on a mid-range Android. Measure
on the oldest target device at build time; if it exceeds 1200 ms, drop to 210k (OWASP floor)
rather than shipping a 3-second unlock.

### 4.2 Unlocking (offline-capable, the common path 15×/day)

```
app resumes after > grace window
   → LockScreen (overlay, previous user's DOM already torn down — no flash of their data)
   → PIN entered
   → verify against local verifier (constant-time compare)
   → success: swap in that user's cached state, resume
   → failure: increment local counter
        3 fails  → 30 s cooldown
        5 fails  → 5 min cooldown
        10 fails → wipe verifier + refresh token, force online re-enroll
```

Local counters live in secure storage, not IndexedDB, so clearing site data doesn't reset them.

### 4.3 Auto-lock (red #2)

`SPEC.md` §2: session auto-locks on background so a sibling can't ride it. Grace window is
**90 s** (BUILD-PLAN says 60–120 s; 90 s covers "switch to YouTube and back" without being
annoying, and still defeats "hand the phone to your sister while it's on the pet screen").

```ts
// fires on both platforms; PWA has no App plugin
const lock = () => { sessionStorage.setItem('lockedAt', String(Date.now())); setLocked(true); };
App.addListener('appStateChange', ({ isActive }) => {
  if (!isActive) { lockedAtBackground = Date.now(); }
  else if (Date.now() - lockedAtBackground > 90_000) lock();
});
document.addEventListener('visibilitychange', () => { /* same logic, PWA path */ });
```

Two details that are easy to get wrong:

- **Lock on `pause`, evaluate on `resume`.** Deciding on `pause` alone makes a 3-second
  notification pull cost a PIN re-entry.
- **`lockedAt` is written to `sessionStorage` *and* a durable key.** Android may kill the
  WebView while backgrounded; without the durable copy a cold start comes up unlocked.
- **On lock, unmount the user's tree.** Not `display:none` — actually unmount. Otherwise a
  sibling who taps "back" can screenshot the previous user's balance from a stale DOM node.

### 4.4 Biometric (admin convenience, never admin authority)

Used for two things only: (a) re-unlock after auto-lock, (b) satisfying class-B step-up (§7)
without typing a 6-digit PIN one-handed.

```
BiometricPrompt (Android, CryptoObject-bound)
   → unlocks a Keystore AES key
   → decrypts the admin's `step_up_secret` (a 128-bit random value enrolled at login)
   → sends it as `X-Step-Up: <secret>` proving presence, not identity
```

Rules:
- **Biometric never substitutes for the server role check.** It unlocks a local key; the server
  still verifies `role === 'admin'` and, for class C, still requires a second human.
- **Fallback is always the PIN.** Never "biometric or nothing" — Kimberly's fingerprint sensor
  fails with wet hands.
- **No biometric for kids.** It adds a parental-consent surface (COPPA-adjacent) for zero
  benefit; kids use the PIN.
- Degrades cleanly: no sensor → hide the button, show the PIN field.

### 4.5 PIN changes

| Who | Requires |
|---|---|
| Self (kid/teen) | Current PIN + class-B step-up |
| Self (admin) | Current PIN + class-C dual control (a second admin approves) |
| Admin resets a kid's PIN | Class B + forces re-enroll of that kid's devices (all refresh tokens revoked) |
| Forgot PIN | Admin sets a temporary PIN; kid must change it on next login; all sessions revoked |

`pin_updated_at` is embedded in refresh-token validation: **changing a PIN invalidates every
existing refresh token for that user.** Otherwise "I changed my PIN because Tristan knows it"
does nothing.

---

## 5. Sessions & revocation

```sql
CREATE TABLE sessions (
  id            TEXT PRIMARY KEY,       -- jti / refresh id
  user_id       TEXT NOT NULL,
  device_id     TEXT NOT NULL,
  device_label  TEXT NOT NULL,          -- "Pixel 7a", "Kimberly's iPhone"
  platform      TEXT NOT NULL,          -- pwa | android
  refresh_hash  TEXT NOT NULL,          -- sha256(token); the token itself is never stored
  created_at    TEXT NOT NULL,
  last_seen_at  TEXT NOT NULL,
  expires_at    TEXT NOT NULL,          -- absolute, 90 days
  revoked_at    TEXT,
  revoked_by    TEXT,
  revoked_reason TEXT
);
```

- **Refresh token = 32 random bytes, base64url.** Stored as SHA-256 so a DB dump doesn't hand
  out sessions. Rotated on every use (refresh-token rotation); reuse of a rotated token
  revokes the whole device session and writes an audit row — that's the standard
  stolen-token detection and it costs ~15 lines.
- **Device list in Profile → "Where I'm signed in"**, with a Revoke button. All users see their
  own; admins see everyone's. This is the compensating control for "no device binding".
- **Uniform 401 shape.** Never distinguish "no such user" from "wrong PIN" in the response body
  or in timing (see §8.3).
- **Logout** wipes: access token (memory), refresh token + verifier (keystore), Dexie DB
  (including the outbox — with a confirmation if the outbox is non-empty, because unsynced
  claims are unpaid work).

---

## 6. Transport & edge hardening

The VPS is on a public subdomain (`SPEC.md` §8). Assume bots find it within a day.

| Control | Value |
|---|---|
| TLS | Let's Encrypt via the existing daemoncloud proxy; TLS 1.2+ only |
| HSTS | `max-age=31536000; includeSubDomains` |
| CORS | Exact allowlist: `https://chores.<domain>`, `https://localhost` (Capacitor Android), `capacitor://localhost` (iOS, if ever). **No `*`, no `credentials: true`** — we use Bearer, not cookies, so CORS preflight can't be abused for CSRF |
| CSP (PWA) | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' https://chores.<domain>; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` |
| Headers | `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: geolocation=(), microphone=(), camera=(self)` |
| Rate limits | §8, applied **before** body parsing |
| Request size | 64 KB JSON, 8 MB multipart |
| Robotic access | `robots.txt` disallow-all + `X-Robots-Tag: noindex`; no sitemap. Not a security control, just hygiene |
| Body parsing | Reject mismatched `Content-Type`; never `JSON.parse` untrusted input without a size cap |

Why Bearer and not cookies: a cookie-based session on a public origin needs `SameSite` +
`Origin` checks + CSRF tokens. Bearer tokens in a keystore are immune to CSRF by construction,
and the Capacitor WebView origin (`https://localhost`) makes cookie scoping awkward anyway.

---

## 7. Admin elevation: action classes

`SPEC.md` red #1: "PIN alone does NOT authorize admin actions — admin mutations emit a push to
Joseph's phone with one-tap approve/deny, and every admin mutation writes an audit log."

Read literally that includes approving a claim, which would make the app unusable (Joseph would
hand-approve every review action twice, at 8pm, with three kids waiting). So the requirement is
implemented as **three classes**, with the class-to-action mapping in config and visible in the
admin UI:

| Class | Step-up | Examples | Volume |
|---|---|---|---|
| **A — Routine** | Audit log only | Approve / send back a claim, send a nudge, view chat logs (own children), read own admin screens | ~30/day |
| **B — Sensitive** | Re-enter PIN (or biometric) + hold-to-confirm | Adjust a user's points (≤200), create/edit a secret code, edit store prizes, delete a chore, revoke a device, reset a kid's PIN | ~2/day |
| **C — Dual control** | Second admin's one-tap push approval | Change family timezone, change PIN policy, points adjustment >200, delete/export data, change AI provider key, change another admin's PIN, view audit-log verification report | ~1/month |

**Escalation is automatic and server-side:** a class-B action whose parameters exceed a
threshold (points delta > 200, deleting a chore with open claims) is *promoted* to C by the
server. The client cannot choose its own class — it sends an intent and the server classifies.

### 7.1 Dual-control flow (class C)

```
Kimberly taps "Adjust points: Jackson +500"
  → POST /admin/actions { type: 'points.adjust', params: {...} }
  ← 202 { pending_id, expires_at: +24h }
  → push to every OTHER admin's devices: "Kimberly wants to add 500 pts to Jackson"
  → Joseph taps Approve (with his own biometric/PIN)
  → POST /admin/actions/:pending/approve  → executes, writes audit, notifies Kimberly
```

- **The actor can never approve their own action** (server check on `actor_id != approver_id`).
- **TTL 24 h**, then `expired` with no effect.
- **No approver available?** The action stays pending and Joseph sees it in the inbox. There is
  deliberately **no self-approve escape hatch** for class C. The only fallback is the household
  master PIN (§2.3), which authorises a step-up for one action, notifies both admins, and writes
  an unmissable audit row. A silent self-approve would make the control decorative.
- **Claim approval stays class A on purpose.** It is the core loop, the amounts are small and
  bounded by the chore's own price, and the ledger is append-only, so any abuse is visible and
  reversible. Joseph can promote it to B with a config flag if he disagrees.

### 7.2 Tamper-evident audit log

Append-only, hash-chained. A stolen points history is worse than a stolen coin.

```sql
CREATE TABLE audit_log (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  actor_id   TEXT NOT NULL,
  action     TEXT NOT NULL,          -- 'claim.approve', 'points.adjust', 'auth.lockout'
  target     TEXT,
  before     TEXT,                   -- JSON snapshot
  after      TEXT,
  meta       TEXT,                   -- ip, device_id, request_id
  prev_hash  TEXT NOT NULL,
  hash       TEXT NOT NULL           -- sha256(prev_hash || canonical_json(row))
);
```

`canonical_json` = sorted keys, no whitespace, `undefined` dropped. Hash the row *including*
`prev_hash`, so deleting or editing any row breaks every subsequent hash. Verification is a
single pass; `GET /admin/audit/verify` returns `{ ok, checked, first_bad_seq }`.

Honest limitation to state in the runbook: this detects tampering, it does not prevent a
root-level attacker from recomputing the entire chain. Preventing that requires an off-box
anchor — we get one for free by emailing/`curl`-ing the head hash to Joseph's own inbox weekly
(a 64-char string), which makes a full-chain rewrite detectable. Cheap, effective enough for
this threat model.

---

## 8. Brute-force protection

### 8.1 Secret codes (the requirement)

`SPEC.md` §5 / `BUILD-PLAN.md` M5: **max 5 failed attempts per 30 minutes per child.**

Design that actually holds:

| Control | Value | Why |
|---|---|---|
| Code alphabet | `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (31 chars) | Handwritten by a parent: no `0/O`, `1/I/L`, no vowels (no accidental words) |
| Code length | **8** | 31⁸ ≈ 8.5×10¹¹; a 6-char code would be 8.8×10⁸ and guessable with a botnet |
| Storage | `hmac_sha256(code, SERVER_PEPPER)` as a unique index + **AES-GCM ciphertext** for admin re-display | Parents must be able to re-read a code to rewrite the slip; hashing alone forbids that. Pepper lives in env, not the DB, so a DB dump can't be brute-forced offline |
| Lookup | Exact index match on the HMAC | O(1); no scanning, no per-code timing signal |
| Per-child limit | 5 failures / 30 min (rolling) → 30 min lockout | The spec requirement |
| **Per-code limit** | 15 global failures → code auto-quarantined + admin alert | Stops 40 children-less bots grinding one code; a legit code never sees 15 misses |
| Per-IP limit | 20 failures / 10 min | Stops enumeration across many accounts |
| Redemption atomicity | `INSERT … ON CONFLICT DO NOTHING RETURNING id` in one transaction with the ledger write | Double-tap, retry, and two devices can't double-pay |
| Response messages | `not_found` (generic) / `already_redeemed` / `expired` | `not_found` is the only guessing-relevant one and it is metered |
| Client | Codes are **never** shipped to the device — not even hashes | A local list is a local oracle |

```sql
CREATE TABLE secret_codes (
  id           TEXT PRIMARY KEY,
  code_hmac    TEXT NOT NULL UNIQUE,     -- hmac_sha256(normalized_code, PEPPER)
  code_enc     TEXT NOT NULL,            -- AES-256-GCM, for admin re-display only
  points_ep    INTEGER NOT NULL DEFAULT 0,
  points_sc    INTEGER NOT NULL DEFAULT 0,
  location_note TEXT,                    -- "behind living room couch"
  max_uses     INTEGER NOT NULL DEFAULT 1,   -- 1 = single-use, N = shared among N kids
  use_count    INTEGER NOT NULL DEFAULT 0,
  per_child_limit INTEGER NOT NULL DEFAULT 1,
  expires_at   TEXT,
  quarantined  INTEGER NOT NULL DEFAULT 0,
  fail_count   INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE code_redemptions (
  id          TEXT PRIMARY KEY,
  code_id     TEXT NOT NULL REFERENCES secret_codes(id),
  child_id    TEXT NOT NULL,
  at          TEXT NOT NULL,
  ip          TEXT,
  device_id   TEXT,
  provisional INTEGER NOT NULL DEFAULT 0   -- 1 = claimed offline, confirmed on sync
);
-- A child may redeem any given code at most once. This is the hard constraint; it also
-- collapses the double-tap / retry / two-device cases with no application logic.
CREATE UNIQUE INDEX ux_code_per_child ON code_redemptions(code_id, child_id);
```

Total-use enforcement is a single atomic statement inside the redemption transaction:

```sql
UPDATE secret_codes SET use_count = use_count + 1
 WHERE id = ? AND use_count < max_uses AND quarantined = 0;
-- changes() === 0  ⇒  exhausted, quarantined, or already at cap → 'already_redeemed'
```

`changes()` is the authority, not a prior `SELECT` — the same read-then-write race that
`OFFLINE-SYNC` §6 closes for claims applies here, and a double-redeemed code is free points.

One consequence worth stating: an offline *provisional* redemption also consumes a slot
immediately (the unique index doesn't care about `provisional`). That is deliberate — otherwise
a kid could tap the same slip three times in airplane mode and queue three credits.

Normalization: uppercase, strip spaces/dashes, map `O→0`? No — `O` is not in the alphabet, so
map nothing and reject unknown characters with the same generic error. Mapping is how you
create collisions.

### 8.2 PIN / login

| Counter | Limit | Window | Effect |
|---|---|---|---|
| Per account (global) | 5 | 15 min | 60 s cooldown, then 5 min |
| Per account (global) | 15 | 24 h | 30 min cooldown; audit row; admin banner |
| Per IP | 20 | 10 min | 429, no body detail |
| Unlock (local, per device) | 3 / 5 / 10 | escalating | 30 s / 5 min / wipe verifier |

**The per-account counter is global, not per-IP.** That is the whole point: an attacker with
1,000 IPs still gets 5 guesses per 15 minutes against `u_isabella`.

**Lockout gates credential verification only — never an existing session.** A sibling cannot
lock another kid out of their own phone by spamming wrong PINs, because refreshing an existing
token doesn't touch the PIN counter. Without that separation, the rate limiter becomes a
denial-of-service weapon in a house full of siblings.

```sql
CREATE TABLE rate_limits (
  key         TEXT PRIMARY KEY,      -- 'pin:u_isabella' | 'code:u_jackson' | 'ip:1.2.3.4'
  hits        INTEGER NOT NULL,
  window_start INTEGER NOT NULL,     -- epoch ms
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL
);
```
Persisted in SQLite rather than memory so a `systemctl restart` doesn't reset an attacker's
budget. Checked in a `Bun.serve` `fetch` wrapper **before** routing or body parsing.

### 8.3 Uniform responses

```ts
// Both branches identical: same status, same body, same shape, same timing floor.
const FAIL = { status: 401, body: { error: 'invalid_credentials' } };
await Bun.sleep(Math.max(0, 250 - elapsed));   // flatten the timing signal
```
Argon2id on a nonexistent user still costs ~50 ms; without the sleep, response time enumerates
usernames. In this household usernames are public, so this is defence in depth rather than a
real control — but it's four lines.

---

## 9. Photo privacy & EXIF

### 9.1 Why this is a top-tier risk

A photo of "vacuumed under the couch" carries GPS to ~5 m, the phone's make/model/serial, a
timestamp, and often a thumbnail of the *unredacted* original. On a shared VPS that is a map to
a child's bedroom. Two independent layers, because the client is hostile (§1.3).

### 9.2 Client layer (performance + politeness, not security)

`OFFLINE-SYNC` §9.1: decode with `imageOrientation: 'from-image'`, downscale to 1600 px long
edge, re-encode to JPEG q0.82 via `OffscreenCanvas`. Re-encoding drops EXIF/XMP/IPTC/IPTC-IIM,
GPS, thumbnails, and maker notes wholesale. Bytes fall from ~4 MB to ~250 KB, which also fixes
the upload-queue budget.

HEIC from iOS: `createImageBitmap` doesn't decode HEIC everywhere. Detect (`file.type ===
'image/heic'`) and either take the camera plugin's JPEG output (preferred — CAPACITOR §4) or
show "switch your camera to Most Compatible".

### 9.3 Server layer (the actual control)

```ts
// server/src/media/ingest.ts
import sharp from 'sharp';

const MAX_IN = 8 * 1024 * 1024;

export async function ingest(buf: Buffer) {
  if (buf.byteLength > MAX_IN) throw new HttpError(413, 'too_large');
  if (!looksLikeImage(buf)) throw new HttpError(415, 'unsupported');  // magic bytes, not mime

  const out = await sharp(buf, { limitInputPixels: 40_000_000, failOn: 'error' })
    .rotate()                              // bake EXIF orientation into pixels FIRST
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })  // no .withMetadata() → all metadata dropped
    .toBuffer({ resolveWithObject: true });

  return { buf: out.data, width: out.info.width, height: out.info.height };
}
```

- `sharp` strips metadata by default; the failure mode is calling `.withMetadata()` "to keep the
  color profile". Don't. If colour matters, convert to sRGB explicitly instead.
- `limitInputPixels` blocks decompression bombs (a 20 KB PNG that expands to 30 GB of RAM).
- **Re-encode, don't strip tags.** Metadata strippers miss maker-note blocks and MPF
  sub-images; a full decode→encode cannot preserve them.
- Store the output under a random UUID filename with a `.jpg` extension. **Never** store or
  echo the original filename — `IMG_4821_from_Isabellas_room.heic` is itself a leak.
- Files live outside the web root (`/var/lib/wobbly/attachments/<uuid>.jpg`), served only
  through an authenticated route.

### 9.4 Access control on retrieval

`<img>` cannot send an `Authorization` header, so photos use short-lived signed URLs:

```ts
const sig = hmacSha256(`${attachmentId}:${userId}:${exp}`, ATTACHMENT_SECRET);
// GET /api/v1/attachments/:id?u=<userId>&e=<exp>&s=<sig>
```
- TTL 5 minutes, bound to the requesting user, verified with a constant-time compare.
- Server re-checks row-level access at redeem time: the user owns the claim, **or** is an admin.
- `Cache-Control: private, max-age=300`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`.
- No directory listing, no predictable paths, no CDN in front (it's a family VPS).

---

## 10. Secrets, at rest, and backups

| Secret | Where | Rotation |
|---|---|---|
| `JWT_SECRET` | systemd `EnvironmentFile`, mode 0600, root-only | Rotate → all access tokens die, refresh still works (separate secret) |
| `REFRESH_PEPPER`, `CODE_PEPPER`, `ATTACHMENT_SECRET` | same file | Rotating `CODE_PEPPER` invalidates unredeemed codes — do it at a season boundary |
| `AI_PROVIDER_KEY` | `config` table, **encrypted with a key from the env file** | Admin UI, class C |
| `keystore.jks` (APK signing) | offline, password manager + paper copy | **Never rotate** — a new key means uninstall/reinstall on every phone |
| DB at rest | SQLite on the VPS; optional `PRAGMA key` (SQLCipher) — assess cost at M1 | — |
| Backups | `sqlite3 .backup` nightly → `age`-encrypted → off-box | M1 exit gate includes a **restore drill** |

`.env.example` in the repo with empty values; the real file is gitignored, and a pre-commit hook
greps for `sk-`, `AIza`, and `PRIVATE KEY`.

---

## 11. Offline-specific risks

| Risk | Reality | Mitigation |
|---|---|---|
| Kid edits IndexedDB to grant themselves coins | Trivial for Tristan | Irrelevant: balances are derived server-side; the ledger has no client-writable column |
| Kid forges the local PIN verifier | Trivial | Grants only a fake screen; no server authority (§2.1) |
| Replayed API request | — | `Idempotency-Key` + natural-key unique indexes (`OFFLINE-SYNC` §7) |
| Stolen device, unlocked | Real | Auto-lock at 90 s; keystore-backed tokens; `FLAG_SECURE` on PIN/admin screens (CAPACITOR §9); 10 failed unlocks wipes the session |
| Stolen device, locked | Real | Refresh token in Keystore/EncryptedSharedPreferences; Android `allowBackup=false` so `adb backup` can't extract it |
| Provisional code credits farmed offline | Real but bounded | 3-pending cap, server reverses invalid ones, reversal is a ledger row (`OFFLINE-SYNC` §9.3) |
| Photo queue leaks GPS | Real | Server re-encode is authoritative (§9.3) |
| Long-lived refresh token on a shared phone | Real | 90-day absolute cap, device list + revoke, PIN change kills all sessions |

---

## 12. Logging & redaction

Never log: PINs, refresh tokens, access tokens, `X-Step-Up` values, AI provider keys, full code
plaintexts, attachment signatures. Do log: user id, device id, action class, `request_id`,
result, and a **hashed** subject for auth failures (`sha256(user_id)[0..12]`).

The AI chat log (parent-visible by default, `SPEC.md` §7) is a separate store with a retention
window — it must never be interleaved into the app log, or a 90-day retention promise becomes a
90-day log-rotation accident.

---

## 13. Security test cases (M2 exit gate)

| Test | Expected |
|---|---|
| 6 wrong PINs, 7th correct | Rejected with cooldown; 7th still rejected until window clears |
| Wrong PIN ×5 from 5 different IPs | Same global lockout (per-account counter) |
| Sibling spams wrong PIN for another kid | Victim's existing session keeps working |
| Change own PIN | All refresh tokens for that user revoked |
| Refresh token replay after rotation | Session revoked, audit row written |
| Kid calls `/admin/*` | 403, audit row, no data in body |
| Admin B approves their own class-C action | 403 |
| Class-C pending expires | No effect after 24 h |
| 5 wrong codes | 30 min lockout, celebration UI never shown |
| Same code, two devices, simultaneous | One redemption, second `already_redeemed` |
| Code with 15 global misses | Auto-quarantined, admin alerted |
| Upload a JPEG with GPS EXIF | Stored file has **no** EXIF; GPS absent under `exiftool` |
| Upload a 40 MP PNG | 413/422, no OOM |
| Fetch another kid's attachment id | 403 |
| Expired attachment signature | 403 |
| Audit chain after direct `UPDATE audit_log` | `/admin/audit/verify` reports `first_bad_seq` |

Ship `exiftool` in the M2 test container; "I'm pretty sure sharp strips it" is not a test.

---

## 14. Open decisions for Joseph

1. **PIN length.** Confirm the per-role table (§2.1) — kids 4, admins 6 — or force 6 for
   everyone (`pin_min_len_override`). Default shipped: the table.
2. **Claim approval class.** Default A (audit only). Promote to B (PIN step-up) with one config
   flag if a claim approval ever needs to feel weightier.
3. **Household master PIN.** Adopt it (§2.3) as break-glass only, or disable it and accept that
   a lost admin phone means physical VPS access? Default shipped: enabled, 2 uses / 30 days.
4. **SQLCipher at rest.** Worth the ~10% write overhead on a 5-user DB for defence against
   VPS-level compromise? Recommend yes if the VPS is shared with other projects.
5. **Photo attachments in P1.** Default off (`SPEC.md` §4 has no photo proof); the pipeline is
   built and flag-gated.
