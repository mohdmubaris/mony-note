/**
 * Privacy Policy & Terms of Use — single source for the in-app screens and the public
 * pages (privacy.html / terms.html, generated at build time for the App Store / Play Store).
 *
 * ⚠️ Before publishing: fill in OWNER, CONTACT_EMAIL and COUNTRY, and have a lawyer review the text.
 */
export const OWNER = 'Money Note'
export const CONTACT_EMAIL = 'info@101dx.com'
export const COUNTRY = 'the United Arab Emirates'
export const UPDATED = '25 November 2026'

export interface LegalSection {
  h: string
  p: string[]
}
export interface LegalDocDef {
  title: string
  intro: string
  sections: LegalSection[]
}

export const PRIVACY: LegalDocDef = {
  title: 'Privacy Policy',
  intro: `Money Note is a money tracker. Your financial data belongs to you. This policy explains, in plain words, what stays on your device, what is stored online if you choose to create an account, and the choices you have.`,
  sections: [
    {
      h: 'The short version',
      p: [
        'Without an account, your transactions, balances, budgets, goals, friends ledger, receipts and bank messages stay on your device.',
        'With an account, the same data (except attached photos and files, and captured bank messages) is synced between your own devices as an encrypted copy that only your signed-in account can open.',
        'We never sell your data, and your money data is never used for ads.',
        'On the free plan, after the first 60 days or 300 entries, the app shows ads. On iPhone and Android these come from Google AdMob, on the website from Google AdSense. Google may use your device\'s advertising identifier and cookies to show and measure ads, only as allowed by the consent you give (you are asked first where the law requires it; on iPhone, Apple asks whether apps may track you). The Windows app shows only our own Money Note Pro banner. Pro has no ads.',
        'If you turn on cloud backup, it is encrypted on your device with a passphrase only you know — we cannot read it.',
        'You can download or delete your data at any time from inside the app.',
      ],
    },
    {
      h: 'Data that stays on your device',
      p: [
        'Transactions, amounts, notes, merchants, categories, accounts and balances, budgets, saving goals, planned payments, widgets, your friends ledger (names, phone numbers and amounts you enter) and attached photos and files are stored in the app on your device. If you sign in, they are also synced (see "Sync between your devices"); attached photos and files never leave the device where they were taken.',
        'Receipt and PDF scanning runs on your device. Images and documents are not uploaded.',
        'Bank SMS, notifications and e-mails you capture or paste are read on your device only, to suggest a transaction. They are never uploaded.',
        'The optional app lock PIN is stored only as a salted, slow hash on your device.',
      ],
    },
    {
      h: 'If you create an account (optional)',
      p: [
        'You can use Money Note without an account. If you sign in, we store: your name, e-mail address and profile details you choose to add (e.g. country), and how you signed in (e-mail, Google, Apple or Facebook).',
        'To keep the app reliable we also store: the platform and app version you use, when you were last active, and simple usage counts (for example the number of transactions or budgets you have — never the amounts, notes or merchants).',
        'When you sign in with Google, Apple or Facebook, that provider shares your name, e-mail and profile picture with us, according to your settings with them.',
      ],
    },
    {
      h: 'Sync between your devices',
      p: [
        'When you sign in, your data is kept in sync between your phone, computer and browser. It is compressed and encrypted (AES-256-GCM) before upload and stored in your account’s private area.',
        'The encryption key is kept in that same private area, which only your signed-in account can open: our staff and admin tools cannot read it. Because the key is held in your account, this is not the same as the passphrase backup below, which even we could never open.',
        'Deleting your account deletes the synced copy. "Remove all user data" also deletes it.',
      ],
    },
    {
      h: 'Encrypted cloud backup (optional)',
      p: [
        'If you turn it on, your data is compressed and encrypted on your device (AES-256) with a key derived from your passphrase before it is uploaded. We only ever receive unreadable encrypted data.',
        'Because we cannot read it, we also cannot recover it: if you forget your passphrase, the cloud backup cannot be restored.',
      ],
    },
    {
      h: 'Support, crash reports and notifications',
      p: [
        'If you send feedback, we store your message, rating and app version so we can reply.',
        'If the app crashes while you are signed in, a technical error report (error message, app version, platform) is sent so we can fix it. It contains no financial data.',
        'If you allow push notifications, we store a device token so we can send you app news and reminders. You can turn this off at any time.',
      ],
    },
    {
      h: 'Payments',
      p: [
        'Money Note Pro is paid through the App Store or Google Play, under their own terms and privacy policies. We never receive your card or bank details — only whether your account has an active subscription and until when.',
        'Subscriptions are checked by RevenueCat, a service that verifies App Store and Google Play receipts for us. To link a purchase to your account, your account id is sent with it.',
      ],
    },
    {
      h: 'Service providers',
      p: [
        'Accounts, the online database, backups, notifications and our website run on Google Firebase (Google Cloud). Exchange rates are fetched by our own server from a rates provider, so your device does not contact them.',
        'These providers process data only on our behalf and under their security and privacy commitments.',
      ],
    },
    {
      h: 'Who at Money Note can see what',
      p: [
        'Our team can see account profiles, usage counts, support messages and crash reports — never your amounts, transactions, notes, friends ledger or backups.',
        'Admin access requires 2-step verification and every admin action is recorded in an audit log.',
      ],
    },
    {
      h: 'Your rights and choices',
      p: [
        'Download all your data: Privacy settings → Download all my data.',
        'Delete your account and online data: Profile → Delete account. This removes your account, profile, synced copy and encrypted backup immediately.',
        'Delete everything on the device: Data settings → Remove all user data.',
        `For any other request (access, correction, objection) contact us at ${CONTACT_EMAIL}. We reply within 30 days.`,
      ],
    },
    {
      h: 'How long we keep data',
      p: [
        'Account data is kept until you delete your account. Support messages and crash reports are kept only as long as needed to help you or fix the problem; you can ask us to delete them.',
      ],
    },
    {
      h: 'Security',
      p: ['Data is encrypted in transit (HTTPS) and protected by strict access rules. Admin accounts require 2-step verification. No system is perfect, so please also protect your device with a screen lock.'],
    },
    {
      h: 'Children',
      p: ['Money Note is not intended for children under 13 (or under 16 in the European Union). We do not knowingly collect their data.'],
    },
    {
      h: 'Changes and contact',
      p: [`If we change this policy we will update the date above and, for important changes, tell you in the app. Questions? Contact ${OWNER} at ${CONTACT_EMAIL}.`],
    },
  ],
}

/** Support page (App Store "Support URL"): how to get help, common questions */
export const SUPPORT: LegalDocDef = {
  title: 'Support',
  intro: `Need help with Money Note? Write to us at ${CONTACT_EMAIL}, or use More → Support & Feedback inside the app. We usually reply within two working days.`,
  sections: [
    {
      h: 'Contact',
      p: [`E-mail: ${CONTACT_EMAIL}`, 'In the app: More → Support & Feedback (you can attach what happened and your rating).'],
    },
    {
      h: 'Do I need an account?',
      p: ['No. Tap “Continue without an account” and everything stays on your phone. An account is only needed to sync between your devices.'],
    },
    {
      h: 'Reminders are not arriving',
      p: [
        'Allow notifications for Money Note in your phone settings, then open More → Notifications → Set again. “Waiting on this phone” shows the reminders that are scheduled.',
        'On iPhone, also check Focus: allow Money Note, or turn on Time Sensitive notifications.',
      ],
    },
    {
      h: 'Export or delete my data',
      p: ['Export: More → Import & Export (CSV or Excel).', 'Delete your account and online data: Profile → Delete account. Delete everything on this device: Settings → Delete all data.'],
    },
    {
      h: 'Widgets',
      p: ['Long-press your home screen or lock screen → Edit → add a Money Note widget. Open the app once after installing so the widgets have data.'],
    },
  ],
}

export const TERMS: LegalDocDef = {
  title: 'Terms of Use',
  intro: `These terms apply when you use Money Note on the web, iPhone, Android or Windows. By using the app you agree to them.`,
  sections: [
    {
      h: 'Free plan, ads and Money Note Pro',
      p: [
        'Money Note is free. There are no ads for your first 60 days or 300 recorded entries, whichever comes first (counted from the first time you use the app, or for an account the first time it is used on any device; reinstalling does not restart it). After that the free plan shows ads.',
        'The free plan includes up to 1,000 entries. After that a Money Note Pro subscription is needed to add new entries. You can always open, view, edit, export and delete everything you already have. Pro removes ads and the entry limit. Pro is a monthly or yearly subscription bought in the Money Note app through the App Store or Google Play, at the price shown there (about $1 per month). It renews automatically until you cancel it in your Apple ID or Google Play subscription settings, at least 24 hours before the renewal; it then stays active until the end of the paid period. The App Store or Google Play handles payment and refunds under its own terms.',
        'Pro bought while signed in belongs to your account and also works on the website and the Windows app. You can always delete your data, even without Pro.',
        '"Pro for life" is not sold; it is only given by Money Note.',
        'People who unlocked "Pro for life" with a donation before 15 December 2026 keep it.',
      ],
    },
    { h: 'Not financial advice', p: ['Money Note helps you record and understand your money. Figures such as "Safe to spend", budgets and insights are estimates based on what you enter. They are not financial, tax or legal advice.'] },
    {
      h: 'Automatic detection',
      p: ['Bank-message capture, receipt scanning and exchange rates are automated and may sometimes be wrong. Please check amounts before relying on them. Exchange rates are indicative.'],
    },
    {
      h: 'Your data and backups',
      p: [
        'Your data is stored on your device and, if you sign in, synced between your devices. You are responsible for keeping your devices secure and for making backups (cloud backup, iCloud Drive or backup file). If you lose your device or forget your backup passphrase, we may not be able to recover your data.',
      ],
    },
    {
      h: 'Friends ledger',
      p: ['The friends ledger is a personal record to help you remember money lent and borrowed. It is not a contract or legal proof of a debt. Reminders are only sent when you choose to send them.'],
    },
    {
      h: 'Your account',
      p: ['Keep your sign-in details safe. You are responsible for activity on your account. We may suspend accounts that abuse the service, attack it or break the law.'],
    },
    { h: 'Acceptable use', p: ['Do not misuse the app: no attempts to access other people\'s data, disrupt the service, reverse-engineer security measures, or use it for illegal activity.'] },
    {
      h: 'Availability and liability',
      p: [
        'We work hard to keep Money Note reliable, but it is provided "as is" without guarantees that it will always be available or error-free.',
        `To the extent permitted by law, ${OWNER} is not liable for indirect losses or for decisions you make based on the app. Nothing in these terms limits rights you have under consumer law.`,
      ],
    },
    { h: 'Ending use', p: ['You can stop using Money Note and delete your account at any time from Privacy settings.'] },
    { h: 'Changes', p: ['We may update these terms. If changes are important we will tell you in the app. Continuing to use the app means you accept the updated terms.'] },
    { h: 'Law and contact', p: [`These terms are governed by the laws of ${COUNTRY}. Questions? Contact ${OWNER} at ${CONTACT_EMAIL}.`] },
  ],
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Static HTML page (no scripts — works with the strict CSP) */
export function legalHtml(doc: LegalDocDef, other: { href: string; label: string }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${doc.title} · Money Note</title>
<meta name="description" content="${esc(doc.intro.slice(0, 150))}" />
<link rel="icon" type="image/svg+xml" href="./favicon.svg" />
<link rel="stylesheet" href="./legal.css" />
</head>
<body>
<main>
<a class="brand" href="./"><img src="./favicon.svg" width="36" height="36" alt="" /> Money Note</a>
<h1>${doc.title}</h1>
<p class="updated">Last updated: ${UPDATED}</p>
<p class="intro">${esc(doc.intro)}</p>
${doc.sections.map((s) => `<section><h2>${esc(s.h)}</h2>${s.p.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('\n')}
<footer><a href="${other.href}">${other.label}</a> · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></footer>
</main>
</body>
</html>`
}
