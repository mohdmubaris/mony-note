# Money Note: Security & Privacy

## Who can access what

| Who | Can access | Enforced by |
| --- | --- | --- |
| App user | Only their own profile, cloud backup, feedback | `firestore.rules` (`isSelf`) |
| Staff | Only the areas the owner switched on | Custom claims + rules (`can(perm)`) + server checks |
| Owner (1 person) | Everything in the admin dashboard | Custom claim `role=owner`, set only by `create-owner.mjs` |
| Nobody, incl. owner | Users' money data (amounts, notes, bank SMS) | Stays on device; cloud backup is end-to-end encrypted |

- Roles are **Firebase custom claims**. Only the Admin SDK can set them (server / your PC with the service-account key). No app can create an admin.
- **2-step verification is mandatory for admins**, checked in three places: the admin UI won't open without it, the Firestore rules (`mfa()`) block admin data without it, and Cloud Functions refuse admin actions without it.
- The admin dashboard is a **separate site** (`dist-admin`). The phone, desktop and web apps contain **no admin code** (verified on every build).
- Admin sessions end when the browser closes, and after **15 minutes idle**.
- Every admin action is written to the **audit log** (owner-only): staff changes, user disable/enable, integrations, config, SMS formats.

## Secrets & integrations (Admin → Integrations)
- **Sign-in providers** (Google, Facebook, Apple, Email) are configured directly in Firebase Auth via the Identity Toolkit API. Provider secrets go straight to Google; we keep only the last 4 characters.
- **Other API secrets** (e.g. the exchange-rate key) are **AES-256-GCM encrypted** with `INTEGRATIONS_KEY` (stored in Google Secret Manager), saved in `/system` (unreadable by any app), and **write-only**: they can be replaced, never read back.
- **Public values** (enabled sign-in methods, push key) live in `/config/public`.
- **Donation link**: only secure `https://` links are accepted (database rules + app + desktop shell all check). Donate taps are counted anonymously (no user id, no amounts).

Create the encryption key once:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" | firebase functions:secrets:set INTEGRATIONS_KEY
```

## App-side protections
- **Data at rest:** all money data lives on the device (IndexedDB).
- **Cloud backup:** PBKDF2 (310k rounds) → AES-256-GCM, with a passphrase known only to the user.
- **App lock PIN:** PBKDF2 (200k rounds) with a random salt. Lockout after 5 wrong tries (30 s), 8 (5 min), 10+ (30 min).
- **Privacy:** blur amounts (eye button / shake), "hide amounts" on widgets.
- **Exchange rates** come from our own server, so phones never contact a third-party rate service.
- **Receipt scanning** runs fully on-device; images never leave the phone.
- **Self-service privacy:** download all data, delete account (removes account, cloud backup, push tokens).
- **Crash reports** contain no financial data and are accepted only from signed-in users.

## Shared spaces (couples & groups) — end-to-end encrypted
- Each space has its own random AES-256 key. Shared items are encrypted **on the device**; the server stores only ciphertext (plus member ids and the space name).
- Each user has an ECDH P-256 identity key. The space key is delivered to every member wrapped for their public key — it is **never in an invite link** and never readable by the server, the owner or admins.
- Each member decides what *they* share (expenses / categories / income / savings / notes / balances / ledger / goals / start date / pause). Nothing else leaves their device; everyone can see exactly what each member shares.
- Membership changes only happen in Cloud Functions (join with a one-time invite that expires in 7 days, leave, owner removes). Rules stop anyone from adding themselves or editing someone else's items.
- When a member is removed, the server revokes access and the app creates a **new key** for the remaining members.
- The plain backup file never contains space keys or the identity key; the encrypted cloud backup does (so a new phone can restore access).

## Windows app (Electron)
- Sandboxed page with context isolation; no Node.js APIs reachable from the app's code.
- A tiny, validated bridge (`electron/preload.cjs`): open https links, widget actions, nothing else.
- Built-in file server with path-traversal protection and the same strict CSP.
- The app cannot be navigated to another site; external https links open in your browser.
- Only notification and clipboard permissions are granted. Dev tools are disabled in the release build.

## Hosting headers (firebase.json)
Strict **Content-Security-Policy** (no inline scripts, no `eval`), **HSTS** (2 years, preload), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy. The admin site also sends `noindex` and `Cache-Control: no-store`.

## Database rules highlights
- Deny by default. Every collection lists its allowed fields and size limits.
- Users cannot write `plan`, `role`, `disabled` or any admin field.
- SMS-format patterns are limited to 300 characters (protects phones from slow regex).
- Support staff can only change a ticket's status and internal note.

## Before going live (checklist)
- [ ] Generate `INTEGRATIONS_KEY` (above) and deploy rules + functions
- [ ] Run `create-owner.mjs`, sign in, enroll 2-step verification
- [ ] Admin → Integrations: security score 100%
- [ ] Remove `localhost` from allowed domains
- [ ] Enable **App Check** (reCAPTCHA Enterprise / Play Integrity / App Attest), then set `ENFORCE_APP_CHECK=true`
- [ ] Delete the service-account key file from your PC (only needed for the owner script)
- [ ] `npm audit` in the root and `functions/`: 0 vulnerabilities at the time of writing
