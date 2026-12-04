# Money Note: Google Play submission kit

Package `com.monynote.app` · version 1.0.0 · personal developer account.
Graphics are in `store-shots/play/` (not in git): `icon-512.png`, `feature-graphic.png` (1024×500), six 1080×1920 phone screenshots.

## 1. One-time setup (you)

1. **Developer account**: play.google.com/console → **Yourself** → pay the one-time $25 → verify your ID and phone.
2. **Upload key → GitHub secrets.** The key is already made: `C:\keys\mony-android\` (`mony-upload.p12`, passwords in `SECRETS-README.txt`).
   github.com/mohdmubaris/mony-note → Settings → Secrets and variables → Actions → New repository secret, four times:
   | Name | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | the whole text of `ANDROID_KEYSTORE_BASE64.txt` |
   | `ANDROID_KEYSTORE_PASSWORD` | from `SECRETS-README.txt` |
   | `ANDROID_KEY_ALIAS` | `mony` |
   | `ANDROID_KEY_PASSWORD` | from `SECRETS-README.txt` (same password) |
   **Back up the folder** (password manager or USB). With Play App Signing, Google holds the real signing key, and a lost upload key can be reset through Play support. Even so, keep the backup.
3. **Build**: GitHub → Actions → **Build Android APK** → Run workflow → download **mony-note-android** → `app-release.aab`.

## 2. Create the app (Play Console → Create app)

- App name: **Money Note: Budget Tracker** · Default language: English (United States)
- App: **App** · Free · accept the declarations.

## 3. Store listing

- **Short description (≤80)**: Track expenses, budgets, bills and money with friends. No account needed.
- **Full description**: the same text as the App Store description in `docs/APP-STORE.md` §5, changing "iPhone" to "phone" and "Siri / Shortcuts" to "Quick Settings tiles and app shortcuts".
- Category: **Finance** · Tags: Budget, Personal finance
- Contact e-mail: info@101dx.com · Website: https://mony-note.web.app
- Privacy policy: https://mony-note.web.app/privacy.html

## 4. App content (Policy → App content)

- **Privacy policy**: URL above.
- **Ads**: **No, my app does not contain ads** (1.0 shows none; the AD_ID permission is removed).
- **App access**: all functionality is available without special access ("Continue without an account").
- **Content rating**: questionnaire, category **Utility, productivity, communication or other** → answer No to everything → **Everyone**.
- **Target audience**: 18 and over. Not designed for children.
- **News app**: No. **Government app**: No. **Financial features**: **My app doesn't provide any financial features** (it only records what the user types; no banking, loans, payments or crypto).
- **Health apps**: none (the water tracker is a reminder, not a health feature; if asked, tick nothing).
- **Data safety**:
  - Collects or shares data: **Yes**. Encrypted in transit: **Yes**. Users can request deletion: **Yes**.
  - Account creation: **Username and password / other**. Deletion URL: https://mony-note.web.app/support.html
  - **Personal info → Email address**: collected, not shared, optional, *App functionality, Account management*.
  - **Personal info → User IDs**: collected, not shared, optional, *App functionality, Account management*.
  - **Financial info → Other financial info**: collected, not shared, optional (only when sync is on), *App functionality*.
  - Not collected: location (used once on the phone, never sent), contacts (the chosen contact stays on the phone), photos, app activity, device IDs.

## 5. Closed test (required for new personal accounts)

Testing → **Closed testing** → create track "Testers" → upload `app-release.aab` → add an e-mail list with **at least 12 testers**
(their Google accounts) → Countries: all → **Send for review**. Share the opt-in link; each tester must opt in and keep the
app installed for **14 days** in a row. Then Dashboard → **Apply for production** → answer the questions about the test.

## 6. Production

After Google approves production access: Production → Create release → promote the closed-test build (or a newer one)
→ countries: all → release notes "First release." → **Send for review**.

## 7. Version 1.1 ($0.99/month Pro + ads)

Payments profile + merchant account in Play Console; subscription `mony_pro_monthly`; RevenueCat Android key (`VITE_RC_ANDROID_KEY`);
AdMob Android app + banner (`ADMOB_ANDROID_APP_ID`, `VITE_ADMOB_ANDROID_BANNER`); **delete the `AD_ID … tools:node="remove"` line**
in `AndroidManifest.xml`; Data safety: add **Device or other IDs → Advertising** and set "Contains ads" to Yes.
