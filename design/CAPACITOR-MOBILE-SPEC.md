# Capacitor Mobile Packaging Spec
**Project:** Wobbly Chores (Kids Chore Chart + Virtual Pet) · **Date:** 2026-11-11
**Status:** Design proposal, P5 build · **Companion docs:** `OFFLINE-SYNC-PROTOCOL.md`, `SECURITY-AND-AUTH.md`
**Grounded in:** `SPEC.md` §1/§8/§11, `BUILD-PLAN.md` M8, `DESIGN-ANNEX.md` C

---

## 1. Scope and non-goals

| | |
|---|---|
| **Ships** | Sideloaded Android APK (`.apk`, signed, `adb install` or direct download). One codebase with the PWA. |
| **Does not ship** | An iOS Capacitor build. iPhone is covered by the PWA (`SPEC.md` §1, §8). |
| **Why no iOS native** | A Capacitor iOS build needs an Apple Developer account ($99/yr), a provisioning profile, and a 7-day rebuild cycle on a free account. The PWA gives Joseph the same home-screen install with Web Push on 16.4+ for zero dollars. Revisit only if a native iOS need appears (e.g. reliable background camera) — the codebase would need no changes. |
| **No Play Store** | Private family app; sideloading sidesteps review, Play policy on children's apps, and the data-safety form. Trade-off accepted in §11.3: **no silent updates.** |
| **No live-reload in production** | `server.url` must be absent from the release config. A remote-loaded app is an app that doesn't work offline and that a MITM can rewrite. |

Verified package versions (npm, 2026-11-11) — **Capacitor 8 is current**; pin these and pin the
lockfile:

| Package | Version |
|---|---|
| `@capacitor/core` / `@capacitor/cli` | 8.6.0 |
| `@capacitor/android` | 8.6.0 (match core) |
| `@capacitor/camera` | 8.2.6 |
| `@capacitor/push-notifications` | 8.1.3 |
| `@capacitor/local-notifications` | 8.3.1 |
| `@capacitor/filesystem` | 8.1.5 |
| `@capacitor/preferences` | 8.0.1 |
| `@capacitor/app` | 8.1.2 |
| `@capacitor/haptics` | 8.0.2 |
| `@capacitor/network` | 8.0.1 |
| `@capacitor/status-bar` | 8.0.4 |
| `@capacitor/splash-screen` | 8.0.2 |
| `@aparajita/capacitor-secure-storage` | 8.0.1 |
| `@capacitor-community/privacy-screen` | 8.0.0 |
| `@capgo/capacitor-native-biometric` | 8.9.2 |
| `@capacitor-community/native-audio` | 8.0.0 *(fallback only, §6.2)* |
| `@capacitor-community/sqlite` | 8.1.1 *(contingency only, §8.3)* |

---

## 2. Project layout & pipeline

```
kids-chore-chart/
├─ client/                     # Vite + React + TS  → build output is the ONLY thing Capacitor sees
│  ├─ public/
│  │  ├─ pets/                 # parametric SVG layers (§8)
│  │  ├─ audio/                # sound bites (§7)
│  │  ├─ fonts/
│  │  └─ manifest.webmanifest  # PWA
│  └─ dist/                    # ← webDir
├─ server/                     # Bun + SQLite
├─ capacitor.config.ts
└─ android/                    # generated, committed (keystore.properties gitignored)
```

```jsonc
// package.json (scripts that matter)
{
  "scripts": {
    "dev":            "vite",
    "build":          "tsc -b && vite build",
    "cap:sync":       "npm run build && cap sync android",
    "android:debug":  "npm run cap:sync && cd android && ./gradlew assembleDebug",
    "android:release":"npm run cap:sync && cd android && ./gradlew assembleRelease",
    "android:install":"adb install -r android/app/build/outputs/apk/release/app-release.apk"
  }
}
```

`cap sync` = copy `dist/` into `android/app/src/main/assets/public` + update native deps.
It **overwrites** the assets dir every time, so never hand-edit files there.

**`webDir` must point at `dist`, not the client source.** Vite dev server + `server.url` is a
dev-only convenience; the APK consumes the built bundle or nothing.

---

## 3. `capacitor.config.ts`

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'party.daemoncloud.wobblychores',   // immutable once installed
  appName: 'Wobbly Chores',
  webDir: 'dist',

  // Deliberately NO `server.url`. The APK loads bundled assets from https://localhost.
  server: {
    androidScheme: 'https',      // default since v5; keep it explicit
    cleartext: false,
    allowNavigation: [],         // block in-webview navigation to anything else
  },

  android: {
    allowMixedContent: false,    // no http:// inside an https:// page
    captureInput: true,          // keyboard resize for PIN entry
    webContentsDebuggingEnabled: false,   // true ONLY in the dev config
  },

  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      backgroundColor: '#FFF7ED',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_wobbly',
      iconColor: '#FF9F1C',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],   // iOS-only key; ignored on Android
    },
    Camera: { // defaults; per-call options override (§4)
      androidScaleType: 'CENTER_CROP',
    },
  },
};
export default config;
```

`androidScheme: 'https'` gives the WebView the origin **`https://localhost`**. That matters in
three places:

1. **Secure context.** `crypto.subtle`, `navigator.storage.persist()`, and service workers all
   require it. On Capacitor's old `capacitor://` scheme you lose `crypto.subtle`, which breaks
   the token hashing in `SECURITY` §4.
2. **Origin-scoped storage.** IndexedDB and `localStorage` are keyed to this origin; changing
   the scheme later orphans every queued claim.
3. **CORS.** The API allowlist must include `https://localhost` (`SECURITY` §6). Bearer tokens
   mean no cookies and no `credentials: true`, so this is a plain origin entry.

Dev-only override, kept in a separate file that is never committed to the release path:

```ts
// capacitor.config.dev.ts — used only via `cap run android --config capacitor.config.dev.ts`
server: { url: 'https://chores.daemoncloud.party', cleartext: true }
```
A release build that contains `server.url` is a build-gate failure; add a preflight check
(`grep -q "url:" capacitor.config.ts && exit 1`) to the release script.

---

## 4. Camera & the photo pipeline

`SPEC.md` §4 has no photo proof in P1, so this is feature-flagged (`features.attachments`,
default off — `OFFLINE-SYNC` §9). The native path exists because `<input type="file">` in a
WebView opens a file picker that confuses kids and hands back a path the WebView can't read.

Four flag names appear across the design set; they are distinct, not synonyms:

| Flag | Owns | Lives in |
|---|---|---|
| `features.attachments` | The upload lane (capture → queue → `/api/v1/attachments`) | this doc + `OFFLINE-SYNC` §9 |
| `claim_proof_mode` | Which UI the claim sheet shows (`checklist` \| `photo` \| `checklist+photo`) | `KID-UX-WIREFRAMES` K5 |
| `chore.photo_policy` | Whether *this* chore needs a photo (`off` \| `optional` \| `required`) | `AI-VERIFICATION-PIPELINE` §0 |
| `features.verification` | The AI pre-screening layer on top of uploaded photos | `AI-VERIFICATION-PIPELINE` |

Attachments can be on while verification is off (a human just looks at the photo). Verification
cannot be on with attachments off. That dependency is the only ordering constraint between them.

### 4.1 Call

```ts
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

export async function captureProof(): Promise<Blob | null> {
  const photo = await Camera.getPhoto({
    quality: 82,
    allowEditing: false,          // no crop UI; kids get lost in it
    resultType: CameraResultType.Uri,
    source: CameraSource.Camera,  // camera only — no gallery, no media permission needed
    saveToGallery: false,         // never write to the shared photo library
    width: 1600,
    correctOrientation: true,     // bakes EXIF rotation in before we re-encode
    presentationStyle: 'popover',
  });
  if (!photo.webPath) return null;
  const res = await fetch(photo.webPath);
  return res.blob();
}
```

Then hand the blob to the stripping worker (`OFFLINE-SYNC` §9.1) and queue it. Two encodings
happen (plugin → our canvas). That is intentional: the plugin's output may retain EXIF, and the
canvas re-encode is what guarantees it's gone on the client side. The **server** re-encode
(`SECURITY` §9.3) is the control that actually matters.

### 4.2 Why `CameraSource.Camera` and `saveToGallery: false`

- No `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE` permission → no photo-library access at all.
  A chore app that can read every photo on a child's phone is a bad look and an unnecessary
  breach surface.
- Nothing lands in the shared gallery, so a sibling browsing Photos can't see the review queue.

### 4.3 Manifest / Info.plist

```xml
<!-- android/app/src/main/AndroidManifest.xml -->
<uses-permission android:name="android.permission.CAMERA" />
<uses-feature android:name="android.hardware.camera" android:required="false" />
```
`required="false"` so the APK still installs on a tablet without a rear camera.

iOS (only if a native build ever happens): `NSCameraUsageDescription` —
*"Take a photo of the finished chore so a parent can approve it."* Required, and a vague string
gets rejected by App Review.

### 4.4 Failure paths

| Case | Behaviour |
|---|---|
| Permission denied | Inline "Camera is off — turn it on in Settings" + a deep link via `App.openUrl` (`app-settings:`) |
| User cancels | `getPhoto` throws `"User cancelled photos app"` — swallow it, no error UI |
| HEIC (iOS only) | Plugin returns JPEG; no HEIC handling needed in the APK |
| No camera hardware | Hide the attach button; claims work without photos by design |
| Photo > 8 MB after encode | Shouldn't happen at 1600 px / q82 (~250 KB); if it does, re-encode at q70 once |

---

## 5. Push notifications

Two channels, deliberately separated. Conflating them is why most "reminder" features are
unreliable.

| Kind | Transport | When |
|---|---|---|
| **Unpredictable, must reach the phone** | **FCM remote push** | Claim approved/sent back, admin nudge, high-value bounty drop, parent approval request (class C) |
| **Predictable, schedule-known** | **Local notification** (no network) | 7:30pm streak reminder, 8pm "chores close", daily check-in nudge |

A 7:30pm reminder does not need a server, a cron, or a network. Scheduling it locally means it
fires when the phone is in airplane mode, when the VPS is down, and when FCM is being FCM. It
also costs zero server push quota.

### 5.1 FCM setup (Android)

1. Firebase project → add Android app with `appId` `party.daemoncloud.wobblychores`.
2. Drop `google-services.json` into `android/app/`.
3. Ensure the Gradle plugin is applied (`android/app/build.gradle`):
   ```gradle
   apply plugin: 'com.google.gms.google-services'
   ```
   and the classpath is in the root `build.gradle`. Capacitor 8's template includes the
   conditional; verify it survived `cap sync`.
4. `cap sync` → `PushNotifications.register()` on app start.

```ts
import { PushNotifications } from '@capacitor/push-notifications';

export async function initPush() {
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return;      // never nag twice; surface in Settings later

  // Android 13+ requires a runtime permission AND a channel before the first notification.
  await PushNotifications.createChannel({
    id: 'approvals', name: 'Chore approvals', importance: 5,    // HIGH: heads-up
    sound: 'chime.wav', vibration: true, lights: true,
  });
  await PushNotifications.createChannel({
    id: 'bounties', name: 'New jobs & bounties', importance: 4,
    sound: 'chime.wav', vibration: true,
  });
  await PushNotifications.createChannel({
    id: 'nudges', name: 'Messages from parents', importance: 3,
  });
  await PushNotifications.createChannel({
    id: 'streaks', name: 'Streak reminders', importance: 2,     // DEFAULT: no heads-up at dinner
  });

  await PushNotifications.addListener('registration', async ({ value }) => {
    await api.post('/push/subscribe', { token: value, platform: 'android' });
  });
  // Token rotation is silent and mandatory to handle — a stale token means no pushes, ever.
  await PushNotifications.addListener('registrationError', e => log.warn('fcm', e));

  await PushNotifications.addListener('pushNotificationReceived', n => {
    // foreground: OS shows nothing on Android; render an in-app toast and bump the badge
    ui.showInApp(n.data);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', a => {
    router.navigate(a.notification.data.route ?? '/');   // deep link from payload
  });

  await PushNotifications.register();
}
```

**Payload contract** (server → FCM):

```jsonc
{
  "notification": { "title": "✅ Approved!", "body": "Wipe kitchen counters · +45 pts" },
  "data": { "route": "/claims/cl_77a", "kind": "claim_approved", "collapse": "claim_cl_77a" },
  "android": {
    "priority": "high",
    "notification": { "channel_id": "approvals", "tag": "claim_cl_77a", "sound": "chime" }
  }
}
```
- `tag` collapses duplicates, so a kid who gets 5 approvals while offline doesn't get 5 tray rows.
- `priority: high` only for approvals/bounties. Everything else `normal`, or Android's battery
  manager will start deferring our pushes and Joseph will call it "broken".
- **No PII in the payload body.** FCM payloads render on the lock screen. "Chore approved" is
  fine; a chore title is borderline (it's in the household's own notifications, acceptable);
  never a code, a PIN, a full name, or a photo.

### 5.2 Streak reminders

Two layers, because "streak at risk" is sometimes conditional and sometimes routine.

**Layer 1 — local, scheduled (default, always on):**
```ts
import { LocalNotifications } from '@capacitor/local-notifications';

/** Wall-clock offset of `tz` at a given instant, in ms. */
function tzOffsetMs(instant: number, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instant));
  const g = (t: string) => Number(p.find(x => x.type === t)!.value);
  const asUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
  return asUTC - instant;
}

/** The instant whose wall clock in `tz` reads y-mo-d h:mi. Two passes handle DST edges. */
function localToInstant(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  let guess = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    guess = Date.UTC(y, mo - 1, d, h, mi) - tzOffsetMs(guess, tz);
  }
  return guess;
}

/** Next 19:30 in the FAMILY timezone, as an absolute instant. Verified across US DST. */
export function nextStreakReminder(tz: string, hour = 19, minute = 30, now = Date.now()): Date {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(now));
  const g = (t: string) => Number(p.find(x => x.type === t)!.value);

  for (let add = 0; add < 3; add++) {
    // Date.UTC rolls day overflow (32nd) into the next month for us.
    const cand = localToInstant(g('year'), g('month'), g('day') + add, hour, minute, tz);
    if (cand > now) return new Date(cand);
  }
  return new Date(now + 86_400_000);
}

export async function scheduleStreakReminder(tz: string, streak: number) {
  await LocalNotifications.cancel({ notifications: [{ id: 1001 }] });
  if (streak <= 0) return;
  const at = nextStreakReminder(tz);
  await LocalNotifications.schedule({ notifications: [{
    id: 1001,
    title: '🔥 Streak at risk',
    body: `${streak}-day streak — check in before midnight!`,
    channelId: 'streaks',
    schedule: { at, allowWhileIdle: true },
    smallIcon: 'ic_stat_wobbly',
  }]});
}
```
- **Absolute `at`, not `{ on: { hour, minute } }`.** The `on` form uses the *device* clock's
  local time, which is wrong the moment anyone travels or the family tz config changes.
- **Reschedule on every app open** and after every check-in (streak count changes the copy).
  Cancel + reschedule, don't accumulate ids.
- **`allowWhileIdle: true`, and do not request `SCHEDULE_EXACT_ALARM`.** A reminder that lands
  ±15 min is fine; the exact-alarm permission is a special-access grant that Android increasingly
  restricts, and chasing it for a streak nudge is a bad trade.
- **Quiet hours:** never schedule inside 20:00–08:00 family time (`SPEC.md` §6). If the computed
  time falls in the window, skip it entirely rather than firing at 8:01am.

**Layer 2 — server push, conditional:** at 18:00 family time a cron checks `streak >= 3 AND no
check-in today` and pushes a single high-value reminder. Only fires for streaks worth protecting,
so it doesn't train kids to ignore the channel. Respects quiet hours and a per-user 1/day cap.

### 5.3 Quiet hours & nudge policy

Enforced **server-side** in the notification dispatcher, not trusted to the client:

```ts
const inQuietHours = (now: Date, tz: string) => {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false })
    .format(now));
  return h >= 20 || h < 8;
};
```
Admin one-off override (`SPEC.md` §6) stamps `bypass_quiet_hours: true` on that single message
and writes an audit row. An override that isn't audited becomes a habit.

### 5.4 PWA parity (iPhone)

Separate transport, same payload contract: **Web Push with VAPID**, home-screen install,
iOS 16.4+. `SPEC.md` §8 already commits to this. Requirements that trip people up:
`display: standalone` in the manifest, the push permission request must follow a user gesture,
and `pushManager.subscribe` only succeeds inside a home-screen PWA on iOS — asking from a Safari
tab fails silently. Show the "Add to Home Screen" instruction *before* the permission prompt.

---

## 6. Audio (sound bites)

**Authority: `UI-DESIGN-SYSTEM.md` §10 owns this.** The bite list, ids, priority/cooldown table,
the two-voice queue, ducking, the `.m4a` AAC mono format, the `≤180 KB / 15 bites` budget, and the
`/audio/manifest.json` shape are all specified there. This section covers only what changes when
the same code runs inside an Android WebView.

Do not fork it. An earlier draft of this document proposed a flat Howler jukebox with seven MP3s;
that was a parallel audio architecture and it has been removed. One queue, one manifest.

### 6.1 What Capacitor must add

1. **Unlock the AudioContext on first gesture.** Android WebView (like iOS Safari) refuses to
   play until a user gesture, and the failure is *silent* — the first approval fanfare simply
   doesn't happen, which reads as a bug. `UI-DESIGN-SYSTEM` §10.2 already specifies the
   `pointerdown` → `ctx.resume()` + silent-buffer unlock. Wire it on `document`, not on a React
   root, so it fires even on the lock screen.
2. **Bundle, never stream.** `dist/audio/*` ships inside the APK and is served from
   `https://localhost/audio/…`. A kid approving a chore in a basement with no signal must still
   hear the fanfare. No CDN, no lazy fetch, no `Cache-Control` negotiation.
3. **Warm the pool during the splash.** `UI-DESIGN-SYSTEM` §10.2 pools six `HTMLAudioElement`s
   with `preload="auto"`. Start that preload in the splash window (§3, 900 ms) so the home screen
   is audio-ready before the first tap.
4. **Persist mute in `@capacitor/preferences`.** `UI-DESIGN-SYSTEM` uses `localStorage kc.audio`;
   in the APK, mirror it to `Preferences` so a WebView data clear doesn't reset a parent's mute
   choice to "on" at 7am.
5. **`Haptics.impact()` alongside every bite**, gated by the same mute toggle's sibling
   (`kc.haptics`, default on). Android phones are frequently on silent/vibrate; audio alone
   conveys nothing there.

### 6.2 Native audio plugin? No.

| | Web Audio / pooled elements (adopted) | `@capacitor-community/native-audio` 8.0.0 |
|---|---|---|
| Works in the PWA | ✅ identical code path | ❌ |
| Latency after unlock | ~20–40 ms | ~10 ms |
| Maintenance | none | extra plugin, duplicated asset paths, iOS/Android divergence |
| The queue/ducking design in `UI-DESIGN-SYSTEM` §10 | direct | must be re-implemented natively |

Every bite is ≤1.4 s and fires in response to a tap. Twenty milliseconds is imperceptible; a
native dependency that exists on one platform and not the other is a permanent divergence tax.
Adopt the plugin only if the target Android shows *audible* lag on `tap_soft` — and if that
happens, swap the playback layer behind the existing `BiteQueue` interface, not the call sites.

### 6.3 Silent mode

Android media plays through the media stream even when the ringer is silent, so "phone is on
silent" does not mute the app. Do not try to detect ringer state (unreliable across OEMs). The
contract is: explicit in-app mute toggle + a visual for every audio event + haptics. Audio is
never the only carrier of meaning — which is also the accessibility requirement.

---

## 7. Asset strategy: pet SVGs

The art system is layered parametric SVG (`SPEC.md` §6, `DESIGN-ANNEX` B). 12 starters × 4
stages of bodies, plus shared eye/mouth/accessory layers, plus ~20 more species in the draw pool.

### 7.1 Bundle everything; don't fetch at runtime

In the APK the bundle is *already* local — `dist/` is inside the APK and served from
`https://localhost`. There is nothing to download and nothing to cache. "Caching pet SVGs" in the
APK is a build-time concern, not a runtime one, and adding a runtime cache layer there only
creates staleness bugs.

| Layer set | Count | Size each | Total |
|---|---|---|---|
| Body, per species × stage (12 × 4) | 48 | 8–14 KB | ~530 KB |
| Eyes (8 variants) | 8 | 1–2 KB | ~12 KB |
| Mouths (8) | 8 | 1–2 KB | ~12 KB |
| Accessories / outfits (30) | 30 | 1–3 KB | ~60 KB |
| Rooms / pet houses (4) | 4 | 5–8 KB | ~28 KB |
| **Total** | | | **~650 KB** |

650 KB of SVG is smaller than two JPEGs and compresses to ~180 KB in the APK (AAB/APK assets are
deflated). Ship all of it. Optimize with SVGO (`--multipass`, strip `id`s, no editor metadata) as
a build step — do **not** hand-edit.

### 7.2 Loading & render

```ts
// client/src/pets/registry.ts
const bodyUrls = import.meta.glob('/public/pets/body/*/*.svg', {
  query: '?raw', import: 'default', eager: false,
}) as Record<string, () => Promise<string>>;

const lru = new Map<string, string>();          // parsed SVG strings, cap 40
const CAP = 40;

export async function loadSvg(path: string): Promise<string> {
  const hit = lru.get(path);
  if (hit) { lru.delete(path); lru.set(path, hit); return hit; }   // refresh recency
  const mod = bodyUrls[`/public/pets/body/${path}.svg`];
  if (!mod) throw new Error(`missing svg ${path}`);
  const svg = await mod();
  lru.set(path, svg);
  if (lru.size > CAP) lru.delete(lru.keys().next().value!);
  return svg;
}
```
- **Inline the SVG string into the DOM** (`dangerouslySetInnerHTML` on a sanitized, build-time
  trusted asset). CSS animations target layer ids (`#body`, `#eyes`, `#accessory`); an `<img>`
  tag can't be animated per-layer. All SVGs are first-party build artifacts, so the injection
  risk is a supply-chain question, not a user-input one — still run `DOMPurify` once at load.
- **Fill colors come from CSS custom properties**, so a palette shift (Bronze→Diamond skin,
  seasonal theme) is a variable change, not a new asset.
- **Preload the home-screen set** (the user's own pet + the 5-pet parade row, `SPEC.md` M6) during
  the splash window; everything else (`Collection`, 20+ species) is lazy on navigation.

### 7.3 Optional remote asset packs (P3, seasonal themes)

Only if art needs to update without a new APK (monthly seasonal theme rotation, `SPEC.md` §13.2).
Because there's no silent APK update (§11.3), this is the escape hatch for *art only*.

```
GET /api/v1/assetpacks/pets-2026-12.json
{
  "version": "2026.12.1",
  "requires_client": ">=1.4.0",
  "files": [ { "path": "body/dragon/elite.svg", "sha256": "…", "bytes": 13421 } ],
  "base_url": "https://chores.daemoncloud.party/assets/pets-2026-12/"
}
```
- Download to `Directory.Data` via `@capacitor/filesystem`, verify each `sha256`, write a
  `.complete` marker **last**. A half-downloaded pack is discarded on next launch, never rendered.
- Render from disk with `Capacitor.convertFileSrc(uri)` — the WebView can't load `file://` directly.
- Fall back to the bundled asset on any error. The app must never show a broken pet.
- PWA equivalent: Workbox `CacheFirst` with a versioned `?v=<hash>` query.

### 7.4 PWA service worker (the other platform)

```ts
// vite.config.ts → vite-plugin-pwa
VitePWA({
  registerType: 'autoUpdate',
  manifest: { name: 'Wobbly Chores', display: 'standalone', theme_color: '#FF9F1C', /* … */ },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,mp3,woff2}'],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api/],
    runtimeCaching: [{
      urlPattern: /\/api\/v1\/attachments\//,           // photos: never cache in SW
      handler: 'NetworkOnly',
    }],
  },
})
```
**Never precache `/api` responses.** API state belongs in Dexie where the sync engine can
reconcile it; a service-worker cache of API JSON is a second, uncontrollable source of truth and
will fight `OFFLINE-SYNC` §8. The one thing SW should cache is the app shell.

---

## 8. Secure storage & WebView durability

### 8.1 Never use `@capacitor/preferences` for secrets

`Preferences` is SharedPreferences **in plaintext** on Android and `UserDefaults` on iOS. Fine
for `theme: dark`; not for a refresh token.

| Data | Store |
|---|---|
| Refresh token | `@aparajita/capacitor-secure-storage` → Android Keystore-backed EncryptedSharedPreferences |
| Unlock verifier (`{salt, iters, hash}`) | same |
| Biometric-wrapped step-up secret | same, AES key from Keystore |
| Theme, mute, last tab | `@capacitor/preferences` (plaintext is fine) |
| App data, outbox | IndexedDB (Dexie) |

`EncryptedSharedPreferences` requires API 23+; set `minSdkVersion 24` and be done.

### 8.2 WebView storage durability

Despite folklore, Android does **not** routinely evict WebView IndexedDB — a user "Clear storage"
or an uninstall does. The real risks are:

| Risk | Handling |
|---|---|
| User taps "Clear storage" in App Info | Nothing can prevent this; the outbox dies. Mitigate by flushing aggressively on every foreground (60 s cap on queue age for claims). |
| `android:allowBackup="true"` (the default) | Set **false** (§9). Otherwise `adb backup` can extract IndexedDB *and* the token store. |
| Low storage / OS cache trim | `navigator.storage.persist()` at first sync; the app's own DB is under `data/`, not `cache/`, so it isn't trimmed. |

Call `navigator.storage.persist()` once after bootstrap and record the result in the Sync Health
panel (`OFFLINE-SYNC` §13). If it returns `false` on Android, it's informational, not alarming.

### 8.3 Contingency: SQLite adapter

`@capacitor-community/sqlite` (8.1.1) is listed but **not adopted**. Trigger for adopting it:
field reports of lost IndexedDB on the actual target devices, or an outbox that needs to exceed
~50 MB. The migration is contained because every read/write already goes through the Dexie
schema module — a repository swap, not a rewrite. Don't pre-build it; two storage engines is a
bug surface, not a safety net.

---

## 9. Native hardening

```xml
<!-- android/app/src/main/AndroidManifest.xml -->
<application
    android:allowBackup="false"
    android:fullBackupContent="false"
    android:dataExtractionRules="@xml/data_extraction_rules"
    android:usesCleartextTraffic="false"
    android:networkSecurityConfig="@xml/network_security_config"
    android:enableOnBackInvokedCallback="true">
```

```xml
<!-- res/xml/network_security_config.xml -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /></trust-anchors>
  </base-config>
</network-security-config>
```

| Control | Why |
|---|---|
| `allowBackup=false` | Stops `adb backup` extracting the keystore-wrapped refresh token and the whole DB. Biggest single native win. |
| `usesCleartextTraffic=false` + network config | No accidental `http://` API call leaking a Bearer token onto the LAN. |
| **No certificate pinning** | Tempting and wrong here: Let's Encrypt rotates every 60 days and a bad pin bricks every phone in the house with no remote fix — and there is no remote fix, because sideloaded apps don't auto-update. System trust anchors are the right level. |
| `@capacitor-community/privacy-screen` | `FLAG_SECURE` on the PIN entry and admin screens — blocks screenshots *and* the recents-thumbnail leak. Enable on `/lock`, `/admin/*`; disable elsewhere so kids can still screenshot their pet. |
| `android:excludeFromRecents` | **Do not.** It breaks normal app switching and doesn't add security beyond the lock screen. |
| `webContentsDebuggingEnabled: false` in release | Stops `chrome://inspect` from attaching to the WebView and reading the DB. |
| ProGuard/R8 keep rules | Capacitor plugins use reflection for `@PluginMethod` dispatch; without `-keep` rules release builds crash with `Plugin not found`. Add `-keep class com.getcapacitor.** { *; }` and the plugin packages. |

`FLAG_SECURE` interaction with the camera plugin: clear it before launching the camera, restore
it after, or the preview renders black on some OEM builds.

---

## 10. Signing, versioning, release

### 10.1 Keystore

```bash
keytool -genkeypair -v -keystore wobbly-release.jks -alias wobbly \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storetype PKCS12 -dname "CN=Wobbly Chores, O=Household, C=US"
```
- **`wobbly-release.jks` is not in git and is backed up in two places** (password manager
  attachment + an offline copy). Losing it means every phone must uninstall before it can
  install the next build — data loss for every kid.
- `android/keystore.properties` (gitignored):
  ```properties
  storeFile=../../wobbly-release.jks
  storePassword=…
  keyAlias=wobbly
  keyPassword=…
  ```
- `android/.gitignore` must include `keystore.properties` and `*.jks`.

```gradle
// android/app/build.gradle
def keystoreProps = new Properties()
file("../keystore.properties").withInputStream { keystoreProps.load(it) }
android {
  signingConfigs { release {
    storeFile file(keystoreProps['storeFile'])
    storePassword keystoreProps['storePassword']
    keyAlias keystoreProps['keyAlias']
    keyPassword keystoreProps['keyPassword']
  }}
  buildTypes { release {
    signingConfig signingConfigs.release
    minifyEnabled true
    shrinkResources true
    proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
  }}
}
```

### 10.2 Versioning

| Field | Rule |
|---|---|
| `versionCode` | **Strictly increasing integer, never reused.** Android refuses a downgrade; a reused code makes `adb install -r` fail with `INSTALL_FAILED_VERSION_DOWNGRADE`. Keep the last code in `CHANGELOG.md`. |
| `versionName` | Semver `MAJOR.MINOR.PATCH`, shown in Profile (long-press → Sync Health). |
| `minSdkVersion` | 24 |
| `targetSdkVersion` | Current Play requirement + the latest stable (35+). Sideloaded, but Play Services still behaves better on a modern target. |

### 10.3 The no-auto-update problem (the main platform tax)

There is no CodePush, no Play Store, no silent update. Consequences, and they are design
constraints on the *server*:

1. **`/api/v1` must be additive-only.** Never remove or rename a field a shipped client reads.
   Breaking changes go to `/api/v2` and both live in parallel.
2. **`/api/v1/health` returns `min_client_version` and `latest_apk_url`.** The client compares
   `versionName` and shows a non-blocking "Update available" banner in Profile; a hard block
   only when `min_client_version` is raised for a genuine security fix.
3. **Support N-2.** Joseph's phone is usually current; Isabella's may be three versions behind
   for months. Assume it.
4. **Art and copy can ship without an APK** (remote asset packs §7.3, server-driven strings for
   notification copy). Anything that changes *JavaScript* needs a reinstall.

### 10.4 Distribution

`adb install -r` over USB, or `adb connect` over Tailscale to install remotely (fits the existing
phone-relay workflow in `BUILD-PLAN` M8). A plain download link is acceptable only if it's behind
`/api/v1/admin/apk` with an admin session — a public APK URL on a family domain is an invitation.

---

## 11. Platform parity matrix

| Capability | iOS PWA | Android APK | Divergence to handle |
|---|---|---|---|
| Install | Add to Home Screen | `adb install` | PWA needs the install prompt before push |
| Offline data | IndexedDB + SW shell | IndexedDB, all assets local | APK never needs the SW |
| Background sync | ❌ none (no Background Sync API) | ❌ none by default | Both rely on foreground flush (`OFFLINE-SYNC` §4) |
| Push | Web Push / VAPID, 16.4+ | FCM | Two transports, one payload shape (§5) |
| Local notifications | ❌ unreliable in PWA | ✅ `@capacitor/local-notifications` | iPhone streak reminder is a server push instead |
| Camera | `<input capture>` | `@capacitor/camera` | Different code path behind one `takePhoto()` façade |
| Audio | WebAudio (works) | WebAudio (works) | None — same Howler code |
| Secure storage | Keychain via PWA? ❌ | Keystore ✅ | **PWA has no keystore.** See below. |
| Auto-lock | `visibilitychange` | `appStateChange` | Both wired to the same lock service |
| Biometric | ❌ | ✅ BiometricPrompt | Admin step-up falls back to PIN on iPhone |
| Screenshot block | ❌ | ✅ FLAG_SECURE | Accept; iOS can't do it from a PWA |

**The PWA secret-storage gap is real and must be acknowledged:** a browser PWA has no keystore,
so the refresh token lives in IndexedDB where a determined sibling with devtools can read it.
Mitigations, in order of value: (a) 30-day sliding / 90-day absolute token lifetime, (b) the
device list + revoke screen, (c) auto-lock so a lifted token still needs an unlocked UI to use,
(d) accept it — this is a family app where the adversary is a 15-year-old, and any abuse is
visible in the audit log and reversible from the ledger.

---

## 12. Device QA (P5 gate)

Run on Joseph's Android (phone relay per `BUILD-PLAN` M8) plus one older/low-end device.

| # | Test | Pass criteria |
|---|---|---|
| 1 | Fresh install → enroll → bootstrap | Board renders < 3 s on LTE; no white flash |
| 2 | Airplane mode: claim 3 chores, kill app, reconnect | Exactly 3 claims, all `pending`, zero duplicates |
| 3 | Approve from Joseph's phone while kid is offline | Push arrives, tap deep-links to the claim |
| 4 | 7:30pm local reminder | Fires within ±15 min, correct family tz, silent outside quiet hours |
| 5 | Notification channels | Approvals heads-up with sound; streak reminder silent banner |
| 6 | Camera → photo → EXIF check on the stored file | No GPS/make/model (`exiftool`) |
| 7 | 12 MP portrait photo | ≤ 400 KB, upright, no crash |
| 8 | Sound bites | Every bite in `/audio/manifest.json` plays after a cold start (first tap unlocks the AudioContext); no clipped or doubled voices |
| 9 | Mute toggle | Silences everything; visual + haptic still present; survives an app restart |
| 10 | Pet parade + collection | All SVGs render, no missing layers, < 100 ms per card |
| 11 | Auto-lock: background 30 s | Stays unlocked |
| 12 | Auto-lock: background 3 min | Locked; previous user's DOM gone; PIN required |
| 13 | Screenshot on the lock screen | Blocked (black) |
| 14 | `adb backup` attempt | Extracts nothing (allowBackup=false) |
| 15 | Release build with R8 | No `Plugin not found`, no missing-class crash |
| 16 | Upgrade install over previous versionCode | Data + session survive |
| 17 | Battery: 1 day idle | < 2% drain (no background polling loops) |
| 18 | Rotation, split-screen, dark mode | No layout break; safe areas respected |

Item 17 is the one that gets skipped and then gets reported as "the app drains my battery" six
weeks later. The sync engine must not poll in the background — flush on foreground/online only.

---

## 13. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Lost signing keystore | Every phone must uninstall; all local data lost | Two offline backups, verified at M1 |
| No auto-update | Stale clients accumulate | Additive-only API, N-2 support, in-app update banner, remote asset packs for art |
| FCM unavailable (no Play Services, e.g. de-Googled phone) | No push | Local notifications still work; add foreground SSE fallback + in-app inbox badge (already in `SPEC.md` M7) |
| WebView IndexedDB cleared by user | Unsynced claims lost | Flush aggressively; "unsynced work" warning on logout |
| R8 stripping a plugin class | Release-only crash | Keep rules + a release-build smoke test in CI, not just debug |
| Android 13 notification permission denied | Silent no-push | Ask once, explain in context, never re-prompt; surface state in Settings |
| Camera permission denied forever | No photo attach | Feature is optional by design; claims never require a photo |

---

## 14. Build order (P5, after real PWA usage)

1. `cap init` with the final `appId` — **it is permanent once installed.**
2. Add `android` platform; verify the debug APK installs and the ORIGINAL PWA flow works unchanged.
3. Secure storage + auto-lock wiring (replaces `localStorage` stubs).
4. Local notifications + streak scheduling.
5. FCM + channels + deep links.
6. Camera + the strip/queue pipeline (if the attachment flag is on).
7. Privacy screen, `allowBackup=false`, network security config, ProGuard.
8. Release signing, R8 smoke test, §12 QA matrix on device.
