# Security Audit Report — Money Note 1.0.0
Date: 26 Nov 2026 · Auditor role: Principal Security Engineer (Secu27)
Scope: `src/` (React/Vite PWA), `admin/src/` (admin dashboard), `firestore.rules`, `firebase.json`, `functions/src/` (Cloud Functions — present but **not deployed**, Spark plan), `electron/` (Windows), `android/` (Capacitor + native capture/widgets), `ios/` (Capacitor + WidgetKit), `.github/workflows/`, `package.json` / lock files, git history.
Stack: React 19 · TypeScript · Dexie (IndexedDB) · Firebase Auth / Firestore / Hosting (Spark) · Electron 45 · Capacitor 8 · GitHub Actions.
Standards: OWASP Top 10 (2021), ASVS 4.0.3, API Security Top 10 (2023), MASVS 2 / MASTG, OWASP Desktop App Security Top 10.

> Architecture note: there is **no custom backend** in production. Firebase Auth handles passwords (salted, memory-hard **scrypt**, server-side), and **Firestore Security Rules are the server-side authorization layer** for every read/write. So "API endpoints" = Firestore paths + rules; SQL injection / OS command injection / file-upload-to-server do not apply (no SQL, no shell, no server uploads — receipts never leave the device).

## 1. Summary
- Total issues discovered: **21** (Critical 0 · High 3 · Medium 8 · Low 7 · Info 3)
- Fixed in code: **18** · Needs your action outside the code: **6** (checklist §8) · Not fixed by design: **3** (explained)

## 2. Findings
| # | Severity | Title | File:line | Status |
|---|---|---|---|---|
| 1 | HIGH | Debuggable Android build distributed to users (WebView inspectable, data readable over USB) | `android/app/build.gradle:29` | Fixed |
| 2 | HIGH | Forged "capture" link could silently add transactions (`?capture=…&cat=`) — CSRF-style integrity attack | `src/lib/capture.ts` `ingestFromUrl` | Fixed |
| 3 | HIGH | Private financial data (sync copy, encrypted backup) writable by unverified e-mail/password accounts | `firestore.rules:44` | Fixed |
| 4 | MEDIUM | Android `allowBackup="true"`: finances, captured bank SMS and keys copied into Google backups | `android/app/src/main/AndroidManifest.xml:4` | Fixed |
| 5 | MEDIUM | Unauthenticated Firestore write (`donationClicks`) could exhaust the free daily write quota → outage for all users (DoS) | `firestore.rules:139` | Fixed |
| 6 | MEDIUM | No rate limit on crash reports / feedback (spam, quota exhaustion) | `firestore.rules:50,61` | Fixed |
| 7 | MEDIUM | Account enumeration: "No account found with this email" | `src/lib/auth.ts:73` | Fixed |
| 8 | MEDIUM | Password reset reveals whether an e-mail exists | `src/lib/auth.ts:145` | Fixed |
| 9 | MEDIUM | Weak password policy (8 chars) | `src/screens/Auth.tsx:55`, `Profile.tsx:284` | Fixed (12+) — set server policy too (§8) |
| 10 | MEDIUM | Bank SMS text / amounts shown on the lock screen in capture pop-ups | `android/.../capture/Prompt.java` | Fixed |
| 11 | MEDIUM | Release builds not shrunk/obfuscated (R8 off) | `android/app/build.gradle:29` | Fixed |
| 12 | LOW | Backup-file restore accepted device-only settings (sign-in session, PIN, keys) and any row shape | `src/lib/data.ts` `restoreBackup` | Fixed |
| 13 | LOW | Shared-space data from other members not validated (CSS colour injection, huge strings, prototype keys) | `src/lib/spaces.ts:309` | Fixed |
| 14 | LOW | Electron path-traversal guard missing separator (`dist-admin` sibling readable) | `electron/main.cjs:69` | Fixed |
| 15 | LOW | Electron IPC handlers did not verify the sender frame | `electron/main.cjs:247-254` | Fixed |
| 16 | LOW | Cloud Functions allowed CORS from any origin (`cors: true`) | `functions/src/*.ts` | Fixed |
| 17 | LOW | Admin `mailto:` built from user-controlled e-mail field without encoding | `admin/src/AdminApp.tsx:632,712` | Fixed |
| 18 | LOW | Cleartext HTTP not explicitly blocked on Android | `AndroidManifest.xml` | Fixed (network_security_config) |
| 19 | INFO | No automated security scanning in CI | `.github/` | Fixed (security.yml + Dependabot) |
| 20 | INFO | 9 moderate advisories in **build-only** tools (minimatch/glob via electron-builder, vite-plugin-pwa) | `package-lock.json` | Not shipped — Dependabot will bump |
| 21 | INFO | "Pro" can be self-granted (`users.pro`) | `firestore.rules:35` | By design (trust-based donation unlock, cosmetic only) |

Also fixed while auditing (functional): Permissions-Policy blocked location on the website (`geolocation=()` → `(self)`).

## 3. Finding details

### #1 — Debuggable Android build distributed (HIGH) — MASVS-RESILIENCE, MASVS-CODE
- Issue: the APK handed out was `assembleDebug` (`android:debuggable=true`); release type had `minifyEnabled false` and no installable signing.
- Impact: anyone with the phone + USB could attach a debugger / Chrome DevTools to the WebView and read IndexedDB (all money data, keys).
- Fix: release type now `minifyEnabled true`, `shrinkResources true`, `debuggable false`, R8 rules (`proguard-rules.pro`) keep Capacitor plugin reflection and strip `Log.d/v`. Without the store key it signs with the local debug key **but stays a non-debuggable release build**; store builds use `MONY_KEYSTORE_*` secrets.
- Verified: `aapt2 dump xmltree app-release.apk` → no `debuggable`; `allowBackup=false`; `usesCleartextTraffic=false`. APK 13.9 MB → 9.4 MB.

### #2 — Forged capture link adds transactions (HIGH) — ASVS V4.2.2 / CSRF
- Issue: `/?capture=<text>&cat=<name>` recorded a transaction immediately.
- Attack: send a victim `mony-note.web.app/?capture=Paid AED 9999 at X&cat=Food` → their books are silently altered.
- Fix: auto-save requires `&k=<captureKey>` — 96-bit random per-account secret (synced setting) shown only inside the app's Shortcut guide. Links without it land in the Capture Inbox (pending, user confirms). The URL is consumed before any `await` (no double processing). Text > 2000 chars ignored.
- Verified (browser): forged link → 0 transactions, item pending in Inbox; link with the right key → exactly 1 transaction in the chosen category.

### #3 — Unverified accounts could store private data (HIGH) — ASVS V2.1 / V2.5, account pre-hijack
- Fix: rules `match /users/{uid}/{private=**}` now require `isSelf(uid) && verifiedOrSocial()` (`email_verified == true` or a Google/Apple provider). Sync shows "Confirm your e-mail to turn on sync · tap to send the link again" and resumes automatically after verification (token refreshed).
- Verified: rules compiled & deployed; new emulator tests (`tests-rules`) cover unverified ✗ / verified ✓ / Google ✓ / other user ✗.

### #4 — Android backups (MEDIUM) — MASVS-STORAGE-2
- Fix: `allowBackup=false`, `fullBackupContent=false`, `dataExtractionRules` excluding every domain for cloud backup and device transfer. (Moving to a new phone = account sync, iCloud Drive or backup file — all explicit.)

### #5/#6 — Quota DoS & missing rate limits (MEDIUM) — API4:2023 Unrestricted Resource Consumption
- Fix: `donationClicks` requires sign-in. `errors` and `feedback` documents must use id `<uid>_<minute>` (±10 min clock tolerance) → **max 1 per user per minute** enforced by the rules (second write in the same minute is an update → denied); `at == request.time`; rating 1–5.
- Verified: live probe — signed-out create on `donationClicks` → **HTTP 403**; signed-out list of `users` → **HTTP 403**. Feedback UI shows "Please wait a minute…".

### #7/#8 — Account enumeration (MEDIUM) — ASVS V2.2.x / V3.x
- Fix: `user-not-found` → same text as a wrong password; password reset always shows "If an account exists…" and swallows `user-not-found`. (Also enable Firebase "Email enumeration protection" — §8.)

### #9 — Password policy (MEDIUM) — ASVS V2.1.1
- Fix: minimum **12** characters for sign-up and password change (`MIN_PASSWORD`), strength meter re-scaled. Hashing is Firebase-managed **scrypt** (never stored by the app). Server-side enforcement: §8.

### #10 — Lock-screen leakage (MEDIUM) — MASVS-PLATFORM / privacy
- Fix: capture pop-ups use `VISIBILITY_PRIVATE` with a public version "Money Note · New payment to confirm"; the "Added ✓" confirmation is private too.

### #12 — Restore accepted device-only settings (LOW)
- Fix: max 60 MB, JSON parse errors handled, only object rows, and `pin, session, fx, vaultKey, vaultSalt, vault, icloudDir, icloudAuto, permsDone, seeded` are never taken from a file (this device's own values are kept).

### #13 — Untrusted shared-space payloads (LOW)
- Fix: `cleanPayload()` — known kinds only, numbers clamped, strings length-capped, colours must be `#hex` (they end up in CSS), `__proto__/constructor/prototype` keys dropped, depth/array caps.

### #14/#15 — Electron (LOW) — Desktop Top 10 DA3/DA7
- Already good: `contextIsolation`, `sandbox`, `nodeIntegration:false`, no `<webview>`, strict CSP, navigation lock, only https opens externally, permission allow-list, DevTools off when packaged.
- Fix: path guard `file === DIST || file.startsWith(DIST + path.sep)`; navigation check `ORIGIN + '/'`; every IPC handler checks `senderFrame` origin is `app://mony`; `openExternal` parses the URL and requires `https:`.
- Verified: `/../dist-admin/index.html` and `/..%2f..%2fx` → BLOCKED, `/index.html` → allowed.

### #16 — Cloud Functions CORS (LOW)
- Fix: explicit origin allow-list (app, admin, Capacitor, Electron); integrations callable restricted to the admin site. (Functions are not deployed on Spark.)

### #17 — Admin mailto (LOW): `encodeURIComponent` on the e-mail.

### #18 — Cleartext (LOW): `network_security_config.xml` — `cleartextTrafficPermitted=false`, system CAs only (user-installed CAs not trusted).

### #19 — DevSecOps (INFO): `.github/workflows/security.yml` — Gitleaks (secrets), Semgrep (OWASP Top 10, React, TS, secrets), `npm audit --omit=dev --audit-level=high` (app + functions), unit tests + Firestore rules tests on the emulator; `.github/dependabot.yml` (npm, functions, actions, gradle).

## 4. Potential issues requiring verification / not fixable in code
- **Server-side password policy & enumeration protection** — set in the Firebase console (§8).
- **App Check** — the only real anti-bot layer for Firestore on the free plan; needs reCAPTCHA Enterprise / Play Integrity / App Attest registration (§8).
- **Certificate pinning** — intentionally **not** implemented: all traffic goes to Google (Firebase) endpoints whose certificates rotate frequently; Google advises against pinning them. TLS is enforced (HSTS preload, ATS, cleartext blocked, system CAs only).
- **Root/jailbreak detection** — not added: no money moves through the app (it is a tracker), so tamper detection adds false positives without protecting a server-side asset.
- **Local data at rest** — IndexedDB lives in the OS app sandbox (encrypted at rest by Android/iOS file-based encryption). The optional PIN lock is a UI lock, not a cryptographic key; a passphrase-encrypted vault exists for backups.
- **Sync encryption key** is stored in the user's private Firestore area (owner-only by rules, unreadable by staff/admin dashboard), not passphrase-derived — documented in the privacy policy.

## 5. Regression test results
| Area | Result |
|---|---|
| Unit tests (78: sync merge, ids, twin accounts, statement links, parser, ledger, spaces crypto, keypad, locale…) | ✅ pass |
| Android native tests (TxDetector, 8) | ✅ pass |
| Type check app + admin + functions | ✅ clean |
| Firestore rules compile + deploy | ✅ compiled successfully |
| Live rules probes (signed-out write / list) | ✅ 403 |
| Capture link forged vs trusted | ✅ inbox vs recorded once |
| Electron path guard cases | ✅ |
| Android release APK (R8) builds; manifest flags | ✅ not debuggable, no backup, no cleartext |
| Live security headers (CSP, HSTS, nosniff, XFO DENY, Referrer, Permissions) | ✅ |
| Website home page (/home + first visit), "Use in browser" → app | ✅ |

## 6. Hardening recommendations (not changed, with reason)
- Pin GitHub Actions to commit SHAs (Dependabot now keeps tags current).
- Add a CSP `report-to` endpoint once a collector exists.
- Optional "require app lock with biometrics" using a native BiometricPrompt/LocalAuthentication plugin (the current PIN is PBKDF2-hashed with lockout).

## 7. Files changed
`firestore.rules`, `firebase.json`, `src/lib/{auth,capture,cloud,data,spaces,sync,syncCore,nativeCapture}.ts`, `src/screens/{Auth,Profile,Settings,Capture}.tsx`, `src/App.tsx`, `src/db.ts`, `electron/main.cjs`, `functions/src/{index,integrations,spaces}.ts`, `admin/src/AdminApp.tsx`, `android/app/build.gradle`, `android/app/proguard-rules.pro`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/xml/{network_security_config,data_extraction_rules}.xml`, `android/.../capture/{Prompt,MonyCapturePlugin}.java`, `.github/workflows/security.yml`, `.github/dependabot.yml`, `tests-rules/firestore.rules.test.ts`, `tests/twins.test.ts`.

## 8. Manual infrastructure & deployment checklist (outside the code)
1. **Firebase Authentication → Settings**
   - *Upgrade to Identity Platform* (free tier) — enables 2-step for admins and password policy.
   - *Password policy*: minimum length **12**, enforce on sign-up and on sign-in (require update).
   - *User account management → Email enumeration protection*: **ON**.
   - *Authorized domains*: only `mony-note.web.app`, `mony-note.firebaseapp.com`, `mony-note-admin-fra2o.web.app` (+ `localhost` for development only).
2. **App Check** (Firebase console → App Check): register Web (reCAPTCHA Enterprise), Android (Play Integrity), iOS (App Attest); watch metrics for a week, then **Enforce** for Firestore.
3. **Google Cloud console → APIs & Services → Credentials → Browser API key**: restrict to *HTTP referrers* `https://mony-note.web.app/*`, `https://mony-note-admin-fra2o.web.app/*`, `https://mony-note.firebaseapp.com/*`; restrict APIs to Identity Toolkit, Token Service, Firestore, Firebase Installations.
4. **Service-account key** in `C:\keys`: after setup is finished, delete it (or disable it in Google Cloud IAM) — it is full admin access. Never copy it into the project.
5. **Android signing** (before Play Store): create an upload keystore *outside* the repo; add GitHub secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`; enrol in **Play App Signing**.
6. **iOS signing**: Apple Developer Program → App ID `com.monynote.app` + App Group `group.com.monynote.app` (widgets) + distribution certificate/profile as GitHub secrets.
7. **Windows code signing**: buy an OV/EV Authenticode certificate; set `CSC_LINK` / `CSC_KEY_PASSWORD` for electron-builder. (No auto-updater is shipped, so no update-signature channel exists to protect.)
8. **GitHub**: enable *Secret scanning + push protection*, *Dependabot alerts*, *branch protection* on `main` (require the **Security** workflow to pass), 2FA on the account.
9. **Firebase billing alerts** (even on Spark, set a budget alert if you ever upgrade) and keep Firestore usage dashboard monitored for spikes.

---

# Addendum — Money Note 1.0.1 (7 Dec 2026, Secu28)
Scope: everything changed since the 1.0.0 audit (`9f24a4a..HEAD`): native Google/Apple sign-in (`src/lib/auth.ts`), Delete account
(`src/screens/Profile.tsx`, `firestore.rules`), swipe delete + Undo, sync progress (`src/lib/sync.ts`, `syncCore.ts`, `notices.ts`),
iOS/Android config (Info.plist, entitlements, AndroidManifest, capacitor.config.ts), CI workflows (Xcode 27); plus dependency audit,
secret scan of tracked files and Git history. `admin/`, `electron/`, `functions/src`, `firebase.json` are unchanged since 1.0.0.

| # | Severity | Title | Location | Standard / CWE | Status |
|---|---|---|---|---|---|
| A1 | HIGH (dev only) | `cross-spawn` command/argument injection on Windows (build tooling) | `package-lock.json` | A06:2021 · CWE-78 | Fixed (`npm audit fix`) |
| A2 | MEDIUM (not deployed) | `websocket-driver` memory exhaustion in Cloud Functions deps | `functions/package-lock.json` | A06:2021 · CWE-400 | Fixed (`npm audit fix`) |
| A3 | LOW | Old test builds (IPA, iOS/Android zips from 26 Nov) committed to the public repo | `Final apps test'/` | MASVS-CODE-4 · CWE-538 | Fixed (untracked + `.gitignore`; still in Git history) |
| A4 | LOW | App Store Connect `.p8` keys stored inside the project folder (ignored by `*.p8`, never committed) | `Keeeeeeeeeeeeeeeeeeeey/` | ASVS V6.4 · CWE-522 | Folder ignored; **move the keys out of the project** (checklist) |
| A5 | LOW | Android build version from a workflow input was not validated | `.github/workflows/android.yml` | CWE-20 | Fixed (digits and dots only) |
| A6 | INFO | `tar` <=8.0.1 advisory via `@capacitor/cli` / `electron-builder` (build-time only, extracts trusted archives; fix needs a major upgrade upstream) | `package-lock.json` | A06:2021 | Not fixed — waits for upstream |
| A7 | INFO | GitHub Actions pinned to tags, not commit SHAs (GitHub-owned actions only) | `.github/workflows/*.yml` | CI/CD hardening | Recommendation |

Reviewed, no issue found:
- **Apple sign-in** uses a 256-bit CSPRNG nonce; only its SHA-256 goes to Apple, the raw nonce to Firebase (replay protection). **Google** ID token is verified by Firebase (signature, audience, expiry). OAuth client IDs in code are public identifiers.
- **Re-auth before deleting**: `reauthenticateWithCredential` refuses a credential for a different account (`auth/user-mismatch`).
- **`allow delete: if isSelf(uid)`** lets only the signed-in owner delete their own sub-collections (also before e-mail verification); reading and writing still need verification. New rules tests added (`tests-rules/`), run in `security.yml`.
- **Sync progress / quiet alerts**: no new inputs or sinks; alerts made from merged data are stored as read, not sent.
- **Undo** re-writes the user's own record locally; sync rules unchanged.
- **Production dependencies: 0 known vulnerabilities** (`npm audit --omit=dev`).
- Secret scan: only the public Firebase web config (`.env.production`, by design, protected by rules); no private keys in tracked files or history.

Verification: 141 unit tests pass, type-check and production build pass. The Firestore rules tests could not run on this PC (no Java); they run in GitHub `security.yml` on push — **not runtime-verified locally**.

Your checklist (outside the code):
- [ ] Move `Keeeeeeeeeeeeeeeeeeeey/` (two App Store Connect `.p8` keys) out of the project, e.g. to `C:\keys\appstore\`. If either key was ever shared or uploaded anywhere, revoke it in App Store Connect → Users and Access → Integrations and make a new one.
- [ ] Google Cloud console → APIs & Services → Credentials: restrict the Firebase browser API key to the needed APIs and your app/website.
- [ ] Firebase → Authentication → Settings → Password policy: minimum 12 characters (enforce server-side too).
- [ ] The old test builds stay in Git history; they contain no secrets, so a history rewrite is optional.
