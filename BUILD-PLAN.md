## 5. Milestones (P1 = the build plan's execution order)

1. **M1 — Skeleton & deploy path:** repo, Bun server on VPS with HTTPS subdomain, SQLite schema +
   migrations, family TZ config, `deploy` script (systemd, auto-restart), smoke test. **Backup drill:**
   nightly `sqlite3 .backup` + off-box copy + one restore test as M1 exit gate.
2. **M2 — Auth & users:** 5 accounts, PIN login (6-digit minimum, rate-limited), signed sessions +
   auto-lock (60–120s grace window), admin step-up (in-app one-tap, no math challenge), audit log.
   Kid picks user icon.
3. **M3 — Chores + batch API:** chore CRUD, `chores:batch` (Hermes loads the whole house inventory
   in one POST), daily flag, rooms. **Chore detail:** illustrated 3-step summary (emoji + one line per
   checklist item) up top, full text collapsed behind "show more."
4. **M4 — Claim loop:** detail view → chore-specific checklist → pending → admin approve/send-back
   (both admins), penalty ledger, idempotent offline queue (Dexie) replay. **Pending-state screen:**
   "🕐 45 pts waiting inspection — reviews usually within 2 hours." **Send-back notes:** tappable emoji
   reason-chips ("🧹 floor missed," "🛋️ couch not moved") + optional free text.
5. **M5 — Points, tiers & secret codes:** append-only ledger, derived balances, monthly soft-reset job, tier
   progress screen. **Secret cleaning codes ("Treasure hunt" bonus codes):** parents write code on paper & hide
   in dirty spot; kid enters code in app → instant points/coins + fanfare animation; admin code generator with location note
   (e.g. "under couch") + anti-guessing rate limit (max 5 fails/30 min). **Tier progress bar:** "120 pts to Silver — unlocks real-life store!" with milestone
   badges. **Reset-day takeover banner:** "November starts fresh — your Gold store perks carry
   through December."
6. **M6 — Pet v1:** pick 1 of **12 starters (T-Rex pulled into P1 for the 15yo)**, baby→teen EP unlock,
   tap-to-pet hearts, hungry state (lazy decay from last check-in), wander/eat animations, pet stage on
   home, check-in feeds pet + streak. **Pet parade row:** all 5 pets with states and tier chips on home
   screen (no point numbers, reusing existing SVG bodies). **Free daily snack:** one free pet snack per
   day; SC food stays the upgrade/treat.
7. **M7 — Prize shelf + nudges inbox:** ~5 prizes, request → admin fulfill; nudge composer
   (templates + free text + scheduled), in-app inbox + badge.
8. **M8 — Polish & QA:** confetti + jingle on approval, dark mode, 44pt targets, icon set, PWA
   manifest/install, Playwright E2E + phone relay verification on Joe's Android. **Guided first run:**
   4-panel comic strip on first launch (pick pet → one highlighted starter chore → "claimed!" animation).
9. **P2+** per SPEC §11 (bundle engine, gacha, skeleton, push, trust ladder, avatar, chat, APK).