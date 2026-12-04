# Money Note — App Store submission kit

Everything App Store Connect asks for, ready to paste. Bundle ID `com.monynote.app` · Team ID `3R6WKZGW9Q` · version 1.0.0.

## 1. One-time setup (you)

1. **API key** — App Store Connect → Users and Access → Integrations → App Store Connect API → Team Keys → “+”.
   Name `GitHub upload`, Access **Admin** (needed so the build can register the app ID, App Group and signing certificates by itself).
   Download the `AuthKey_XXXXXXXXXX.p8` (only possible once). Note the **Key ID** and the **Issuer ID** shown above the list.
2. **GitHub secrets** — github.com/mohdmubaris/mony-note → Settings → Secrets and variables → Actions → New repository secret:
   | Name | Value |
   |---|---|
   | `APPLE_TEAM_ID` | `3R6WKZGW9Q` |
   | `ASC_KEY_ID` | the Key ID |
   | `ASC_ISSUER_ID` | the Issuer ID |
   | `ASC_KEY_P8` | open the .p8 in Notepad, paste the whole text (including the BEGIN/END lines) |
   Then delete the .p8 from Downloads (keep a copy only in a password manager).
3. **Support e-mail**: info@101dx.com (shown on the privacy policy and support page).

## 2. Build & upload

GitHub → Actions → **App Store upload** → Run workflow (version `1.0.0`). The first run also registers `com.monynote.app`,
`com.monynote.app.MonyWidget` and the App Group `group.com.monynote.app` in your developer account.
If it fails only at “Upload”, the app record below does not exist yet: create it, then run the workflow again.

## 3. App record (App Store Connect → Apps → + → New App)

- Platform: iOS · Name: **Money Note: Budget Tracker**
- Primary language: English (U.S.) · Bundle ID: `com.monynote.app` · SKU: `money-note-ios` · User access: Full Access

## 4. App Information

- Subtitle (≤30): **Expenses, budgets & bills**
- Category: **Finance** · Secondary: **Productivity**
- Content rights: does not contain, show or access third-party content
- Age rating: answer **None / No** to every question → **4+**
- Privacy Policy URL: https://mony-note.web.app/privacy.html
- Support URL: https://mony-note.web.app/support.html · Marketing URL: https://mony-note.web.app

## 5. Version 1.0.0 page

**Promotional text (≤170)**
Track every coin in seconds: expenses, income, budgets, bills, card payments and money with friends, with reminders and widgets. Works without an account.

**Description**
Money Note is the simple way to know where your money goes.

ADD IN SECONDS
• Pick a category, type the amount, done. Expenses, income, transfers, savings and withdrawals.
• Every account in one place: cash, bank, cards and wallets, with a balance for each.
• Every currency in the world, with today's exchange rate.
• Home-screen and lock-screen widgets, and Siri / Shortcuts to add an expense without opening the app.

STAY ON BUDGET
• Monthly, weekly or yearly budgets with clear rings and a pie chart.
• "Safe to spend today": how much you can spend after bills and goals.
• Alerts when a budget reaches 80% and when it is used up.

NEVER MISS A PAYMENT
• Bills, subscriptions, loans and credit-card due dates in one list, with "Pay now".
• Reminders before each due date, and a daily "Have you entered your spendings?" check at the times you choose.

FRIENDS & SPLITS
• Who owes whom, in any currency (INR and AED kept apart).
• Split a bill with friends in one tap, and send a friendly WhatsApp reminder.

SAVE FOR WHAT MATTERS
• Savings goals with your own icon and colour, and progress you can see.

PRIVATE BY DESIGN
• Use it without an account: your data stays on your iPhone.
• Optional account to sync your devices. Delete it any time from Profile.
• No tracking, and your money data is never sold.

**Keywords (≤100)**
budget,expense tracker,spending,bills,savings,finance,wallet,split,debt,subscriptions,money manager

**What's New**: First release.

**Screenshots**: 6.9" iPhone (1320 × 2868), 3–10 images — Tracking, Add expense keypad, Budgets with rings, Bills & subscriptions, Friends, Widgets.
(iPhone only — no iPad screenshots needed.)

## 6. App Review information

- Sign-in required: **No** (tap “Continue without an account”)
- Contact: your name, phone and e-mail
- Notes:
  > Money Note works fully without an account: on the first screen tap “Continue without an account”. Optional e-mail sign-up only syncs data between the user's own devices; accounts can be deleted in Profile → Delete account. Reminders (bills, budgets, daily spending check) are local notifications. Widgets: long-press the home screen → add “Money Note”. Location is used once, on the device, to suggest a currency. There are no in-app purchases in this version.

## 7. App Privacy (Data types)

Data is collected only when the user creates an optional account:
- **Contact Info → Email Address** — linked to the user · App Functionality · not used for tracking
- **Identifiers → User ID** — linked · App Functionality · not used for tracking
- **Financial Info → Other Financial Info** (synced entries) — linked · App Functionality · not used for tracking
Tracking: **No**. Everything else: not collected.

## 7b. Version 1.1: $0.99/month Pro + ads (before turning them on)

1.0 ships with no ads and no subscription on iPhone. For 1.1:
- You: App Store Connect → Business → Paid Apps agreement + bank + tax; RevenueCat iOS public key; AdMob iOS app + banner unit.
- Set `VITE_RC_IOS_KEY`, `VITE_ADMOB_IOS_BANNER`, and the real `GADApplicationIdentifier` in Info.plist.
- **Put `NSUserTrackingUsageDescription` back into Info.plist** (removed in 1.0 because nothing asked for tracking;
  Ads.tsx asks for it once an iOS banner id is set — without the key iOS would crash).
- App Privacy: add "Advertising Data / Device ID — Third-Party Advertising, used for tracking" if personalised ads are on.
- Create the auto-renewable subscription ($0.99/month) and attach it to the version.

## 8. Pricing & availability

Price: **Free** · Availability: all countries (or start with your choice). No in-app purchases in 1.0
(Pro, donations and “Get Pro” banners are hidden on iPhone until App Store subscriptions are set up — Guideline 3.1.1).
