import { render } from 'preact'
import App from './App'
import './App.css'

render(<App />, document.getElementById('root')!)

// Visitor counts: Cloudflare Web Analytics (no cookies, so no consent banner).
// Loaded only once the page has finished loading, so it never slows it down,
// and only when a token is set (not in dev). See README, "Visitor analytics".
const token = import.meta.env.VITE_CF_BEACON_TOKEN
if (token)
  addEventListener('load', () => {
    const s = document.createElement('script')
    s.defer = true
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js'
    s.dataset.cfBeacon = JSON.stringify({ token, spa: false })
    document.body.append(s)
  })
