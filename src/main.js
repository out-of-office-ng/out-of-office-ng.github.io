import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { initAnalytics } from './lib/analytics.js'
import { initPixel } from './lib/pixel.js'
import { captureUtm } from './lib/utm.js'
import { repairStartUrl } from './lib/passLink.js'

// Broken ticket links (?tier=…, an encoded # from Instagram) become ?<utm>#/pass before the app renders,
// so the pass panel opens and captureUtm / GoatCounter read the clean campaign tags.
repairStartUrl()

const app = mount(App, {
  target: document.getElementById('app'),
})

initAnalytics()
initPixel()
captureUtm()

export default app
