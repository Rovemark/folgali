#!/usr/bin/env node
// NO BUTTON GROWS WHEN PRESSED. On each route given, every visible button (and link styled as one) is pressed with a real mouse
// (CDP mousePressed, the finger down, which starts the ripple and the "sink"), measured while pressed, and then released OUTSIDE the
// page content (no click happens: nothing is submitted, followed or published), and measured again. Fails (exit 1) when any size moves
// more than 2 px from the size before. Read only: safe against any site, also production.
// The fault of 2026-12-02: the ripple span of the primary button lost its CSS class in a rename (`vida-onda` vs `.life-wave`), so it
// sat in the flow with its inline size (twice the button) and the button grew into a big block while pressed.
//
//   LOGICA_PILOT=<pilot>/src/index.js node scripts/e2e-buttons-steady.mjs <base url> [/pt /pt/linha ...] [--fotos <dir>] [--larguras 1440,390]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pilotPath } from './pilot-path.mjs'

const args = process.argv.slice(2)
const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : null }
const photos = flag('fotos')
const widths = (flag('larguras') ?? '1440,390').split(',').map(Number)
const base = args.shift()
const routes = args.length ? args : ['/pt', '/pt/linha', '/pt/comunidades', '/pt/descobrir', '/pt/entrar']
if (!base) { console.error('uso: e2e-buttons-steady.mjs <base url> [rotas...]'); process.exit(2) }
if (photos) fs.mkdirSync(photos, { recursive: true })
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const TOLERANCE = 2
const SELECTOR = 'button, .btn, [role=button], .icon-btn, .chip, .tab, .fb-action'

const require = createRequire(import.meta.url)
const { LogicaPilot } = require(pilotPath())
const pilot = await new LogicaPilot({ headless: true, width: 1440, height: 900 }).launch()
const ev = (js) => pilot.page.eval(js)
const mouse = (type, x, y) => pilot.page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
const failures = []
let measured = 0
try {
  for (const width of widths) {
    await pilot.page.send('Emulation.setDeviceMetricsOverride', { width, height: width < 700 ? 844 : 900, deviceScaleFactor: 1, mobile: false })
    for (const route of routes) {
      await pilot.goto(`${base}${route}`)
      await sleep(1500)
      // every visible, enabled control inside the viewport, tagged so the page can find it again
      const n = await ev(`(()=>{let i=0;for(const b of document.querySelectorAll(${JSON.stringify(SELECTOR)})){const r=b.getBoundingClientRect();const s=getComputedStyle(b);if(r.width<8||r.height<8||s.visibility==='hidden'||b.disabled||r.bottom<0||r.top>innerHeight-4||r.left<0||r.right>innerWidth)continue;b.dataset.steady=String(i++)}return i})()`)
      for (let i = 0; i < n; i++) {
        const box = await ev(`(()=>{const b=document.querySelector('[data-steady="${i}"]');if(!b)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,label:(b.innerText||b.getAttribute('aria-label')||b.className).trim().slice(0,40)}})()`)
        if (!box) continue
        await sleep(60)
        const before = await ev(`(()=>{const r=document.querySelector('[data-steady="${i}"]').getBoundingClientRect();return {w:r.width,h:r.height,x:r.left+r.width/2,y:r.top+r.height/2}})()`)
        await mouse('mouseMoved', before.x, before.y)
        await mouse('mousePressed', before.x, before.y)
        await sleep(140)
        const during = await ev(`(()=>{const r=document.querySelector('[data-steady="${i}"]').getBoundingClientRect();return {w:r.width,h:r.height}})()`)
        if (photos && i === 0) {
          const { data } = await pilot.page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })
          fs.writeFileSync(path.join(photos, `pressionado${route.replaceAll('/', '_')}-${width}.jpg`), Buffer.from(data, 'base64'))
        }
        // release far from any control: the browser does not fire a click when the release is not on the pressed element
        await mouse('mouseMoved', 2, 2)
        await mouse('mouseReleased', 2, 2)
        await sleep(700)
        const after = await ev(`(()=>{const r=document.querySelector('[data-steady="${i}"]').getBoundingClientRect();return {w:r.width,h:r.height}})()`)
        measured++
        for (const [when, m] of [['pressionado', during], ['depois', after]]) {
          // the press sinks the button to 0.97: allowed (it shrinks, never grows past the tolerance)
          if (m.w - before.w > TOLERANCE || m.h - before.h > TOLERANCE || before.w - m.w > before.w * 0.05 + TOLERANCE || before.h - m.h > before.h * 0.05 + TOLERANCE) {
            failures.push(`${width}px ${route} "${box.label}" ${when}: ${Math.round(before.w)}x${Math.round(before.h)} -> ${Math.round(m.w)}x${Math.round(m.h)}`)
          }
        }
      }
      console.log(`  ${width}px ${route}: ${n} controles`)
    }
  }
} finally {
  await pilot.close().catch(() => {})
}
if (failures.length) {
  console.error(`\n✗ ${failures.length} controles mudaram de tamanho ao serem pressionados:\n${failures.slice(0, 40).join('\n')}`)
  process.exit(1)
}
console.log(`\n✓ ${measured} controles medidos antes, pressionados e depois: nenhum cresceu`)
