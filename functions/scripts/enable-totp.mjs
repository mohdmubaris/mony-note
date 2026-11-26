#!/usr/bin/env node
/**
 * Turns on authenticator-app 2-step verification (TOTP) for the project.
 * First upgrade: Firebase console → Authentication → Settings → "Upgrade to Identity Platform".
 *   node scripts/enable-totp.mjs C:\keys\service-account.json
 */
import { cert } from 'firebase-admin/app'
import { readFileSync } from 'node:fs'

const keyPath = process.argv[2]
if (!keyPath) {
  console.error('Usage: node scripts/enable-totp.mjs <service-account.json>')
  process.exit(1)
}
const sa = JSON.parse(readFileSync(keyPath, 'utf8'))
const { access_token } = await cert(sa).getAccessToken()
const r = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${sa.project_id}/config?updateMask=mfa`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ mfa: { state: 'ENABLED', providerConfigs: [{ state: 'ENABLED', totpProviderConfig: { adjacentIntervals: 5 } }] } }),
})
if (r.ok) console.log('✔ Authenticator-app 2-step verification is ON. Reload the admin site and press "Set up".')
else {
  console.error('✖', (await r.json())?.error?.message)
  console.error('  Upgrade first: Firebase console → Authentication → Settings → Upgrade to Identity Platform.')
  process.exit(2)
}
