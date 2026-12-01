# Money Note

**Guides:** [Firebase, sign-in & admin setup](docs/FIREBASE-SETUP.md) · [Android APK & iPhone app via GitHub](docs/MOBILE-APPS.md) · [Security](SECURITY.md)

Track every moment of your money: income, expenses, deposits, withdrawals, savings and transfers across cash, banks, cards and savings accounts.

## Run

```powershell
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/ (installable PWA, works offline)
```

## Turning on online accounts (Firebase, free tier)

1. Create a project at console.firebase.google.com → **Add app → Web**.
2. Copy `.env.example` to `.env.local` and paste the 4 config values.
3. **Authentication → Sign-in method**: enable **Email/Password**, **Google**, **Apple** and **Facebook**.
   - Facebook needs an app ID and secret from developers.facebook.com.
   - Apple needs an Apple Developer account (Services ID + key).
4. **Authentication → Settings → Authorized domains**: add your website domain.
5. Customize the password-reset email under **Authentication → Templates**.

Until this is done, the app runs in guest mode and every feature works on the device.

## Admin dashboard (owner + staff)

A separate website (`admin/` → `dist-admin/`) that is **never bundled into the iOS, Android or desktop apps**.

```powershell
npm run dev:admin      # http://localhost:5190 (demo data until Firebase is connected)
npm run build:admin    # → dist-admin/
```

### Who can do what
| Role | How it is created | Can do |
| --- | --- | --- |
| **Owner** (only you, only one) | `functions/scripts/create-owner.mjs` on your PC | everything, plus staff, audit log and security |
| **Staff** | added by the owner in Admin → Staff | only the permissions the owner switches on |
| App users | sign up in the app | only their own data |

Roles are Firebase **custom claims**, which only the Admin SDK (server or your PC) can set. `firestore.rules` blocks every other path.

### Create your owner account (one time)
1. Firebase console → **Upgrade to Blaze** (needed for Cloud Functions; the free allowance covers small apps).
2. `npm install -g firebase-tools` → `firebase login` → `firebase use --add` (choose your project).
3. Deploy the rules and functions: `cd functions; npm install; cd ..; firebase deploy --only firestore:rules,functions`
4. Firebase console → Project settings → **Service accounts → Generate new private key**. Save it **outside** the project folder.
5. `cd functions` then `node scripts/create-owner.mjs you@example.com C:\keys\mony-service-account.json`
   - It prints a one-time link to set your password if the account is new.
   - Running it again is refused: only one owner can exist (use `--transfer` to hand ownership over).
6. Deploy the admin site to its own private address: `npm run build:admin` → `firebase target:apply hosting admin <admin-site-id>` → `firebase deploy --only hosting:admin`
7. Sign in to the admin site and **turn on 2-step verification** for your account.

## Extra services: setup checklist

| Feature | What to set up |
| --- | --- |
| **SMS formats** (admin → SMS formats) | Nothing. Rules sync to phones automatically |
| **2-step verification** for admins | Firebase console → Authentication → Settings → enable **TOTP MFA** (Identity Platform). Enroll in Admin → Security, then set `REQUIRE_ADMIN_MFA=true` in `functions/.env` |
| **App Check** | Firebase console → App Check → register the web app with reCAPTCHA Enterprise → put the key in `VITE_RECAPTCHA_ENTERPRISE_KEY` → later set `ENFORCE_APP_CHECK=true` |
| **Encrypted cloud backup** | Nothing extra (Firestore). Users choose a passphrase in Data settings |
| **Push notifications** | Project settings → Cloud Messaging → Web Push certificate → `VITE_FIREBASE_VAPID_KEY` (+ messaging sender ID) |
| **Donations** (the app is free) | Admin → Donations → paste your donation page link (https). The apps show a Donate screen and politely ask now and then |
| **Weekly e-mail report** | Install the Firebase extension **Trigger Email from Firestore** (with your SMTP, e.g. Gmail app password or SendGrid). Configure in Admin → Security & reports |
| **Privacy (download/delete)** | Nothing. Built in (Privacy settings in the app) |

## Tests

```powershell
npm test              # 55 tests: SMS parser, friends ledger, balances/budgets, subscriptions, safe-to-spend plans, notifications, contact cards, encryption, donations
npm run test:rules    # Firestore security-rule tests (needs Java 11+ and firebase-tools; runs the local emulator)
```

## Privacy Policy & Terms

Written once in `src/lib/legal.ts` and shown in the app (More → Privacy Policy / Terms of Use, and the sign-up screen). The build also publishes them as `/privacy.html` and `/terms.html`, the URLs the App Store and Play Store ask for.
**Before publishing:** set `OWNER`, `CONTACT_EMAIL` and `COUNTRY` in that file and have the text reviewed by a lawyer.

## Receipt scanner (self-hosted)

The OCR engine and English language data (~7 MB) are copied into `public/ocr` by `scripts/copy-ocr.mjs` on every `dev`/`build`. No CDN is contacted, scanning works offline, and the files are cached after the first scan.

## Windows app

```powershell
npm run desktop          # run the Windows app from source
npm run desktop:build    # → release/Money Note-Setup-1.0.0.exe and Money Note-Portable-1.0.0.exe
```

Tray icon (quick add, scan receipt), floating **desktop widget** (shows your pinned widgets, live), start with Windows, minimise to tray, single instance, remembers window size. Shares the same private on-device data model as the web app.

> The installer is not code-signed yet, so Windows SmartScreen shows "Unknown publisher" (click **More info → Run anyway**). Buy a code-signing certificate before public release to remove the warning.

## Stack

- **React 19 + TypeScript + Vite**: one codebase for web, phone, tablet and desktop
- **IndexedDB (Dexie)**: local-first. Every change appears instantly on every screen with no reload, and the app works offline
- **Framer Motion**: screen transitions, money-burst animations, animated counters and rings
- **PWA**: install to the home screen, use offline, share bank SMS into the app
- Lazy-loaded **Tesseract + pdf.js**: on-device receipt and PDF scanning

## Features

- Tracking: grouped by day, with year tabs, month filter, search and infinite scroll
- Overview: **Safe-to-Spend daily pulse**, summary, budgets, 6-month cash flow, category insights
- **Safe-to-Spend plans**: set "this month I can spend X", a fixed daily amount, or automatic (from balances), with levels Saver / Normal / Above normal / Extreme
- **Notification center** (bell icon): welcome, bills due, budgets at 80% / over, friends due, subscriptions renewing, goals reached, weekly and monthly recaps (made on the device), plus news posted from Admin → In-app notifications
- **Investments** (More → Investments): stocks, funds, gold, crypto, deposits, property, with gain/loss; ideas & partner offers managed from Admin → App links & ideas
- **Pro, free for life**: any donation from $1 unlocks 3 exclusive themes, a supporter badge and no more donation reminders (trust-based, no payment check)
- **Get-the-app banner** on phone browsers (App Store / Google Play links set in the admin), "Open in app" when it's installed (`monynote://`)
- Budgets (weekly / monthly / yearly, per category) with recommended daily spend and history
- **Friends ledger** (own tab): "I gave" / "I got" per friend, you'll get / you'll give totals, due dates with overdue alerts, repayments matched oldest-first, one-tap settle up, WhatsApp or share reminders, an optional linked wallet transaction, and money you owe counted in Safe-to-Spend
- Accounts (cash, bank, card, e-wallet, savings), Categories, Saving Goals, Planned (recurring) items
- **Shared spaces** (couples, families, roommates, trips, groups): invite by WhatsApp, link or QR. Join / leave / remove are enforced by the database rules, so they work on the free Spark plan (no server functions needed)
- **Smart Capture Inbox**: bank SMS, email and notification parser with one-tap categorizing. It learns merchants over time
- **Subscription & leak detector** with renewal alerts 24 hours before a charge
- **Receipt & PDF scanner**: reads merchant, date, tax and total
- **Multi-currency** with live exchange rates; the original amount is kept
- **Privacy blur** (eye button, shake the phone, or press `B`) and a PIN app lock
- Light, dark and automatic themes; glass UI; skeleton loading
- Backup and restore, CSV export, CSV / bank-statement import

Desktop shortcuts: `N` new transaction · `1`–`4` switch tabs · `B` blur amounts · `Ctrl+V` paste a bank message · drop a receipt on the window to scan it.

## Capture sources → `src/lib/capture.ts` `ingest()`

| Source | How |
| --- | --- |
| Paste / Ctrl+V | built in |
| Share sheet (installed PWA, Android) | manifest `share_target` |
| iPhone | Shortcuts automation opens `/?source=sms&capture=<message>` |
| Android native | notification listener + SMS receiver (next phase) |

## Roadmap

1. Capacitor wrapper: Android (notification listener, SMS, home-screen widget) and iOS (WidgetKit widget, Face ID)
2. Electron `.exe` for Windows with a desktop mini-widget
3. Cloud sync across devices and an email-forwarding address
