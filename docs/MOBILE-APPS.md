# Money Note: Android APK & iPhone app (without the app stores)

GitHub builds the phone apps for you in the cloud. You **don't need Android Studio or a Mac**.

| You get | Where it is built | How it gets on your phone |
| --- | --- | --- |
| Android `.apk` | GitHub (Linux) | Copy to the phone and tap it |
| iPhone `.ipa` | GitHub (Mac) | Sideloadly on your Windows PC signs it with your Apple ID |

---

## Part 1: Put the project on GitHub (one time)

### 1.1 Create a GitHub account and a private repository
1. Go to **github.com** and sign up (free).
2. Top right **+** → **New repository**.
3. Name: `mony-note` · choose **Private** · do **not** add a README, .gitignore or license.
4. Click **Create repository**. Keep the page open; you need its URL, e.g. `https://github.com/YOUR-NAME/mony-note.git`.

### 1.2 Upload the project from your PC
Open **PowerShell** and run these one by one:

```powershell
cd "D:\Claude Code Projects\mony-note"
```
```powershell
git init
```
```powershell
git add .
```
```powershell
git commit -m "Money Note first version"
```
```powershell
git branch -M main
```
```powershell
git remote add origin https://github.com/YOUR-NAME/mony-note.git
```
```powershell
git push -u origin main
```

- A browser window opens the first time → **sign in to GitHub** → **Authorize**.
- Secrets are **not** uploaded: `.env.local`, service-account keys and signing keys are excluded by `.gitignore`. Before pushing, you can check what will be uploaded with `git status`.

### 1.3 Add your Firebase settings as GitHub secrets (after Firebase setup)
GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add each one with the value from your `.env.local`:

| Secret name | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | from Firebase web config |
| `VITE_FIREBASE_AUTH_DOMAIN` | e.g. `mony-note.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | e.g. `mony-note` |
| `VITE_FIREBASE_APP_ID` | from Firebase web config |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | from Firebase web config |
| `VITE_FIREBASE_VAPID_KEY` | push key (optional) |

Without these secrets the apps still build and work in guest mode (no online accounts).

### 1.4 Sending later changes to GitHub
```powershell
git add .
```
```powershell
git commit -m "Describe what changed"
```
```powershell
git push
```

---

## Part 2: Android APK

### 2.1 (Strongly recommended, do it before the first install) Create your signing key
Android only lets a new version install over an old one if **both are signed with the same key**. Without your own key, each GitHub build is signed with a random "debug" key, so you would have to uninstall (and **lose the app's data**) before every update.

1. Install Java (needed once for `keytool`):
```powershell
winget install EclipseAdoptium.Temurin.21.JDK
```
2. Close and reopen PowerShell, then create the key (choose a strong password and **write it down**; you can never recover it):
```powershell
keytool -genkeypair -v -keystore "$HOME\mony-note.keystore" -alias mony -keyalg RSA -keysize 4096 -validity 10000
```
3. Copy the key as text (it goes to your clipboard):
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\mony-note.keystore")) | Set-Clipboard
```
4. In GitHub → Settings → Secrets → Actions, add:

| Secret name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | paste (Ctrl+V) |
| `ANDROID_KEYSTORE_PASSWORD` | the password you chose |
| `ANDROID_KEY_ALIAS` | `mony` |
| `ANDROID_KEY_PASSWORD` | the same password |

5. **Back up `mony-note.keystore` and the password** (e.g. a USB drive or a password manager). If you lose them, you can't update the app installed on phones, or publish it to Google Play later.

### 2.2 Build the APK
1. GitHub repo → **Actions** tab → if asked, click **"I understand my workflows, go ahead and enable them"**.
2. Left side: **Build Android APK** → **Run workflow** → **Run workflow**.
3. Wait about 5–10 minutes until it shows a green ✓.
4. Click the run → scroll to **Artifacts** → download **mony-note-android** (a .zip).
5. Unzip it. You get `app-release.apk` (signed with your key) or `app-debug.apk` (if you skipped 2.1), plus an `.aab` for Google Play later.

### 2.3 Install on your Android phone
1. Send the `.apk` to your phone: USB cable, Google Drive, or email/WhatsApp it to yourself.
2. On the phone, tap the file.
3. Android asks to allow installs from this source → **Settings** → turn on **Allow from this source** → back.
4. Tap **Install**. If Play Protect warns about an unknown app → **More details** → **Install anyway**.
5. Open **Money Note**.

**Updating:** build a new APK the same way and install it over the old one. Your data stays (as long as you set up the signing key in 2.1).

---

## Part 3: iPhone app without the App Store

Apple only allows apps outside the App Store to be installed when they're signed with an Apple ID. GitHub builds the app on a Mac; **Sideloadly** on your Windows PC signs it with your Apple ID and installs it.

### 3.1 Build the iPhone file on GitHub
1. GitHub → **Actions** → **Build iOS IPA** → **Run workflow**.
2. Wait about 10–20 minutes → open the run → **Artifacts** → download **mony-note-ios** → unzip → `MoneyNote-unsigned.ipa`.

### 3.2 Prepare your Windows PC (one time)
1. Install **iTunes** and **iCloud** from **apple.com** (the *web downloads*, not the Microsoft Store versions; Sideloadly needs these).
2. Install **Sideloadly** from **sideloadly.io**.
3. Connect your iPhone with a cable → on the iPhone tap **Trust This Computer** and enter your passcode.

> Sideloadly is a free third-party tool, widely used for this. It needs an Apple ID to sign the app. Many people use a **separate free Apple ID** just for this, instead of their main one.

### 3.3 Turn on Developer Mode on the iPhone (iOS 16 or later)
Settings → **Privacy & Security** → **Developer Mode** → on → the iPhone restarts → confirm **Turn On**.
(If Developer Mode isn't shown yet, do step 3.4 first; it appears after the first sideload attempt.)

### 3.4 Install
1. Open Sideloadly → it shows your iPhone.
2. Drag `MoneyNote-unsigned.ipa` into Sideloadly.
3. Enter your **Apple ID** email → **Start** → enter the password and the 2-step code when asked.
4. When it says **Done**, go to the iPhone: Settings → **General** → **VPN & Device Management** → tap your Apple ID → **Trust**.
5. Open **Money Note** from the home screen.

### 3.5 Important limits
| Apple ID type | App keeps working for | Notes |
| --- | --- | --- |
| Free Apple ID | **7 days**, then re-install with Sideloadly (data is kept when you re-sign the same app) | max 3 sideloaded apps |
| Apple Developer Program ($99/year) | **1 year** | Also allows TestFlight: install from a link on up to 100 of your own devices/testers, still without a public App Store listing |

- Sideloadly has an **auto-refresh** option (PC and iPhone on the same Wi-Fi) so you don't have to redo it every week.
- **Updating:** build a new IPA on GitHub and sideload it the same way (same Apple ID): the app updates and keeps its data.

### 3.6 If you get a Mac later
Open `ios/App/App.xcodeproj` in Xcode → **Signing & Capabilities** → choose your **Team** (your Apple ID) → plug in the iPhone → press ▶ Run.

---

## Part 4: Windows
Already built: `release/Money Note-Setup-1.0.0.exe` (or run `npm run desktop:build`).

---

## Good to know
- **Back up before reinstalling.** Money data lives on the phone. Use More → Data → *Save backup* or turn on the encrypted cloud backup first.
- **Sign-in inside the phone apps:** email/password works now. **Google / Facebook / Apple sign-in inside the phone apps** needs a native sign-in plugin (Google blocks its login page inside in-app browsers). This is the next piece to add for the mobile apps.
- The phone apps use exactly the same code as the website; every new feature reaches all platforms with the next build.
