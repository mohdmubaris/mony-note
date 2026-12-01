# Money Note: Firebase, sign-in, accounts & admin, step by step

Do the parts in order. ⏱ About 1–2 hours the first time.
You need: a Google account, a credit/debit card (for the Blaze plan; small apps usually stay inside the free allowance), and this project on your PC.

---

## Part 1: Create the Firebase project

1. Go to **console.firebase.google.com** → **Create a project**.
2. Name: `mony-note` → Continue. Google Analytics: **off** (the app doesn't need it; better for privacy) → **Create project**.
3. Left menu → **⚙ Project settings** → **General** → scroll to **Your apps** → click the **Web** icon `</>`.
   - Nickname: `Money Note web` → tick **Also set up Firebase Hosting** → **Register app**.
   - You now see a `firebaseConfig = { apiKey: ..., authDomain: ..., ... }` block. Keep it open.
4. On your PC, copy `.env.example` to `.env.local` (in `D:\Claude Code Projects\mony-note`) and fill in:
```
VITE_FIREBASE_API_KEY=        (apiKey)
VITE_FIREBASE_AUTH_DOMAIN=    (authDomain)
VITE_FIREBASE_PROJECT_ID=     (projectId)
VITE_FIREBASE_APP_ID=         (appId)
VITE_FIREBASE_MESSAGING_SENDER_ID= (messagingSenderId)
```
   These values are public identifiers (they end up in the app anyway). Security comes from the database rules and server code, not from hiding them.
5. Add the same values as **GitHub secrets** (see `docs/MOBILE-APPS.md`, step 1.3).

### 1.1 Upgrade to the Blaze plan
Bottom-left **Spark** → **Upgrade** → **Blaze (pay as you go)** → add a card.
Needed for server functions, Secret Manager and 2-step verification.
Recommended: **Set a budget alert** (e.g. $5/month) in the upgrade dialog, or in Google Cloud console → Billing → Budgets & alerts.

### 1.2 Create the database
Left menu → **Build → Firestore Database** → **Create database** → location **asia-south1 (Mumbai)** (same region as the server code; choose once, can't be changed) → **Start in production mode** → Create.

---

## Part 2: Install the Firebase tools on your PC (one time)

```powershell
npm install -g firebase-tools
```
```powershell
firebase login
```
(A browser opens → choose your Google account → Allow.)
```powershell
cd "D:\Claude Code Projects\mony-note"
```
```powershell
firebase use --add
```
Pick your project → alias: `default`.

---

## Part 3: Sign-in methods (email + social logins)

Firebase console → **Build → Authentication** → **Get started** → **Sign-in method** tab.

### 3.1 Email / password (account creation, password reset)
1. **Email/Password** → enable the first switch → **Save**.
2. Templates tab → customize **Password reset** and **Email address verification** (sender name "Money Note", your support email).

That's all the app needs for **Create account**, **Sign in**, **Forgot password** and **Remember me**.

### 3.2 Google
1. **Add new provider → Google** → Enable → choose a **support email** → **Save**. (Firebase creates the Google OAuth client for you.)
2. Google Cloud console → **APIs & Services → OAuth consent screen**: app name *Money Note*, logo, support email, and links to your `https://YOUR-SITE/privacy.html` and `/terms.html` → **Publish app**.

### 3.3 Facebook
1. **developers.facebook.com** → **My Apps → Create App** → use case **Authenticate and request data from users with Facebook Login** → app name *Money Note*.
2. App settings → **Basic**: copy **App ID** and **App Secret**. Add the Privacy Policy URL (`https://YOUR-SITE/privacy.html`) and the Terms URL.
3. Firebase → Sign-in method → **Add new provider → Facebook** → Enable → paste App ID + App Secret → copy the **OAuth redirect URI** shown at the bottom → Save.
4. Facebook → **Facebook Login → Settings** → **Valid OAuth Redirect URIs** → paste that URI → Save.
5. Switch the Facebook app from **Development** to **Live** (top of the dashboard).

### 3.4 Apple (needs the Apple Developer Program, $99/year)
1. **developer.apple.com** → Certificates, IDs & Profiles:
   - **Identifiers → App IDs**: create `com.monynote.app`, tick **Sign in with Apple**.
   - **Identifiers → Services IDs**: create e.g. `com.monynote.signin` → enable Sign in with Apple → **Configure**: Primary App ID = the one above; Domains = `YOUR-PROJECT.firebaseapp.com`; Return URL = the redirect URI Firebase shows when enabling Apple (`https://YOUR-PROJECT.firebaseapp.com/__/auth/handler`).
   - **Keys** → **+** → tick Sign in with Apple → Configure (your App ID) → **Download** the `.p8` file (only possible once). Note the **Key ID** and your **Team ID** (top right).
2. Firebase → **Add new provider → Apple** → Enable → Services ID, Team ID, Key ID, paste the `.p8` contents → Save.

> After the admin dashboard is live you can manage Google / Facebook / Apple from **Admin → Integrations** instead. The app's sign-in screen automatically shows only the methods you enabled.

### 3.5 Allowed domains
Authentication → **Settings → Authorized domains**: keep your `*.web.app` / `*.firebaseapp.com` site and your own domain. **Remove `localhost` before going live**. It's only for testing on your PC; email sign-in in the phone apps doesn't need it.

### 3.6 2-step verification for admins
Authentication → **Settings → Multi-factor authentication** → if asked, **Upgrade to Identity Platform** (free tier is enough) → enable **TOTP (authenticator apps)**. (The owner script below also tries to switch this on automatically.)

---

## Part 4: Deploy the security rules and server code

### 4.1 Encryption key for integration secrets (one time)
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```
Copy the printed value, then:
```powershell
firebase functions:secrets:set INTEGRATIONS_KEY
```
Paste it when asked.

### 4.2 Server settings
```powershell
Copy-Item functions\.env.example functions\.env
```
(`REQUIRE_ADMIN_MFA=true` stays on. `ENFORCE_APP_CHECK=false` until App Check is set up.)

### 4.3 Deploy
```powershell
cd functions; npm install; cd ..
```
```powershell
firebase deploy --only firestore:rules,functions
```
The first deploy can take 5–10 minutes and may ask to enable some Google Cloud APIs: answer **Yes**.

---

## Part 5: Website + admin site (Firebase Hosting)

1. Create a second, private site for the admin dashboard (choose your own hard-to-guess name):
```powershell
firebase hosting:sites:create mony-note-admin-x7k2
```
2. Tell Firebase which build goes where:
```powershell
firebase target:apply hosting app YOUR-PROJECT-ID
```
```powershell
firebase target:apply hosting admin mony-note-admin-x7k2
```
3. Build and publish both:
```powershell
npm run build
```
```powershell
npm run build:admin
```
```powershell
firebase deploy --only hosting
```
Your app: `https://YOUR-PROJECT-ID.web.app` · Admin: `https://mony-note-admin-x7k2.web.app` · Policies: `/privacy.html`, `/terms.html`.
4. Add `mony-note-admin-x7k2.web.app` to **Authentication → Authorized domains**.

---

## Part 6: Your admin (owner) account, the only one

1. Firebase console → ⚙ **Project settings → Service accounts → Generate new private key** → save the file **outside** the project, e.g. `C:\keys\mony-sa.json`. Never upload or share it.
2. Run (use your own email):
```powershell
cd functions
```
```powershell
node scripts/create-owner.mjs you@example.com C:\keys\mony-sa.json
```
   - It makes your email the **only owner**, turns on authenticator-app 2-step for the project, and prints a link to set your password if the account is new.
   - Running it a second time is refused (only one owner can exist). To hand ownership to another email later, use `--transfer`.
3. Open your admin site → sign in → you're asked to **set up 2-step verification**: scan the QR code with Google Authenticator / Microsoft Authenticator → enter the 6-digit code → sign out → sign in again with the code.
4. You're in. Go to **Admin → Integrations** and get the **Security score** to 100%.
5. Delete `C:\keys\mony-sa.json` when you're done (you can generate a new one anytime).

### Adding staff
Admin → **Staff** → **Add staff** → email + the permissions they need → send them the one-time link it shows. They sign in at the admin site and must also set up 2-step verification. Staff can never see users' money data.

### Normal users
Users create accounts **inside the app** (email, Google, Facebook, Apple) or use it without an account. Nothing in the apps can create an admin; that only happens through the owner script and Admin → Staff.

---

## Part 7: Optional extras
| Feature | Steps |
| --- | --- |
| **Push notifications** | Project settings → **Cloud Messaging** → Web Push certificates → **Generate key pair** → paste it into Admin → Integrations → Push. |
| **Weekly e-mail report** | Firebase console → **Extensions** → install **Trigger Email from Firestore** (collection `mail`, with your SMTP, e.g. a Gmail app password) → Admin → Security & reports. |
| **App Check** (blocks fake apps/bots) | Firebase → **App Check** → register the web app with **reCAPTCHA Enterprise** → put the site key in `.env.local` as `VITE_RECAPTCHA_ENTERPRISE_KEY` → rebuild → later set `ENFORCE_APP_CHECK=true` in `functions/.env` and redeploy functions. |
| **Donations** | Admin → **Donations** → paste your donation page link (https). |
| **Own domain** | Hosting → **Add custom domain** → follow the DNS steps → add it to Authorized domains. |

## Part 8: Check everything works
1. Website: create an account with email → check the verification email → sign out → **Forgot password** → reset email arrives.
2. Try Google / Facebook / Apple sign-in on the website.
3. Admin site: Dashboard shows your test user; Errors / Support pages load.
4. Shared spaces: create a space on one account, open the invite link while signed in to a second account, and check each person's sharing choices.
5. Run the security-rule tests (needs Java from `docs/MOBILE-APPS.md` step 2.1):
```powershell
npm run test:rules
```
