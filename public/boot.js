// Applies theme / appearance before first paint (no flash). External file so a strict CSP can block inline scripts.
try {
  var t = localStorage.getItem('theme-cache') || 'system'
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  var r = document.documentElement
  r.dataset.theme = dark ? 'dark' : 'light'
  if (localStorage.getItem('privacy') === '1') r.classList.add('privacy')
  // defaults before the app has saved anything: Badges icons, small text
  r.dataset.icons = 'badge'
  r.dataset.text = 'small'
  var look = JSON.parse(localStorage.getItem('look-cache') || '{}')
  for (var k in look) if (/^[a-z]+$/.test(k) && /^[a-z]+$/.test(look[k])) r.dataset[k] = look[k]
} catch (e) {}
