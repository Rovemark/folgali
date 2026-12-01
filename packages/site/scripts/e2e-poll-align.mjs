#!/usr/bin/env node
// THE POLL'S NUMBERS STAY IN ONE COLUMN: in every option of a topic's poll, the percentage and the vote count sit at the inline end
// of the row (the right in pt/de, the left in ar), on the first line of the option text, and it is the option text that wraps.
// FAILS (exit 1) when a number drops to a line of its own (a long option used to push "0% · no votes" below it, to the start), when
// the numbers do not share one inline-end edge, when text and number overlap, when the number itself breaks, or when the page
// scrolls sideways.
//
// The demonstration poll has short options, so by default the check first writes long texts into them, in the page's language:
// a sentence that wraps on the phone, a longer one that wraps even at 768 px and one word longer than the line. With
// --texto-real it measures the options as they are (for the real relay or production).
//
//   npm run dev   (then)   node scripts/e2e-poll-align.mjs [--base http://localhost:3911] [--larguras 320,390,768]
//                          [--linguas pt,ar,de] [--temas claro,escuro] [--topico <id>] [--texto-real] [--saida <dir for photos>]
// Needs the Logica Pilot browser engine: set LOGICA_PILOT to its entry file (index.js).
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pilotPath } from './pilot-path.mjs'
import { id } from './proof-lib.mjs'

const args = process.argv.slice(2)
const flag = (n, d = null) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d }
const BASE = flag('base', 'http://localhost:3911').replace(/\/$/, '')
const WIDTHS = flag('larguras', '320,390,768').split(',').map(Number)
const LANGS = flag('linguas', 'pt,ar,de').split(',')
const THEMES = flag('temas', 'claro,escuro').split(',')
const TOPIC = flag('topico', id('tcinemaenquete'))
const REAL_TEXT = args.includes('--texto-real')
const OUTPUT = flag('saida')

const LONG = {
  pt: ['No segundo quique, raquete no ar', 'Uma pergunta só, bem feita, depois de reler o pedido inteiro duas vezes e anotar o que ficou de fora', 'Paralelepipedoscompridíssimosdemaisparacaberemumalinhasó'],
  de: ['Beim zweiten Aufprall den Schläger in die Luft halten', 'Eine einzige, gut gestellte Frage, nachdem man die ganze Bitte zweimal gelesen und notiert hat, was fehlt', 'Tischtennisschlägerhaltungsweltmeisterschaftsfinalteilnehmer'],
  ar: ['في الارتداد الثاني، المضرب في الهواء', 'سؤال واحد فقط، مكتوب جيدا، بعد قراءة الطلب كله مرتين وتدوين ما بقي خارجه قبل الرد', 'استراتيجياتهمالطويلةجدابلامسافاتولاتنتهيأبدا'],
}

/** Runs in the page: optionally writes long texts into the options, then measures every option of the poll. */
const measure = (texts) => `(async () => {
  const poll = document.querySelector('.poll')
  if (!poll) return JSON.stringify({ error: 'no .poll on the page' })
  const texts = ${JSON.stringify(texts)}
  if (texts) [...poll.querySelectorAll('.poll-text')].forEach((el, i) => {
    if (i >= texts.length) return
    const node = [...el.childNodes].filter((n) => n.nodeType === 3 && n.data.trim()).pop()
    if (node) node.data = texts[i]
  })
  poll.scrollIntoView({ block: 'center' })
  await new Promise((r) => setTimeout(r, 250))
  const W = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth
  const out = { W, sw, options: [] }
  for (const row of poll.querySelectorAll('.poll-row')) {
    const text = row.querySelector('.poll-text'), num = row.querySelector('.poll-num')
    const r = row.getBoundingClientRect(), t = text.getBoundingClientRect(), n = num.getBoundingClientRect()
    const cs = getComputedStyle(text), ncs = getComputedStyle(num)
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3
    const nlh = parseFloat(ncs.lineHeight) || parseFloat(ncs.fontSize) * 1.3
    const rtl = getComputedStyle(row).direction === 'rtl'
    out.options.push({
      label: text.textContent.trim().slice(0, 28), rtl, lh, nlh,
      row: { l: r.left, r: r.right }, text: { l: t.left, r: t.right, top: t.top, h: t.height }, num: { l: n.left, r: n.right, top: n.top, h: n.height },
    })
  }
  return JSON.stringify(out)
})()`

/** The failures of one measured page (pure: the unit of the check). */
function judge(m) {
  const bad = []
  if (m.error) return [m.error]
  if (!m.options.length) return ['the poll has no options']
  if (m.sw - m.W > 1) bad.push(`${m.sw - m.W}px of sideways scroll`)
  const ends = []
  for (const o of m.options) {
    const end = o.rtl ? o.num.l : o.num.r
    const rowEnd = o.rtl ? o.row.l : o.row.r
    ends.push(end)
    // the number starts on the first line of the option text, not below it
    if (o.num.top > o.text.top + o.lh * 0.75) bad.push(`"${o.label}": the number is ${Math.round(o.num.top - o.text.top)}px below the top of the text (a line of its own)`)
    if (Math.abs(end - rowEnd) > 1) bad.push(`"${o.label}": the number ends ${Math.round(Math.abs(end - rowEnd))}px away from the row's ${o.rtl ? 'left' : 'right'} edge`)
    const overlap = o.rtl ? o.num.r - o.text.l : o.text.r - o.num.l
    const sameLines = Math.min(o.text.top + o.text.h, o.num.top + o.num.h) - Math.max(o.text.top, o.num.top) > 1
    if (sameLines && overlap > 1) bad.push(`"${o.label}": text and number overlap by ${Math.round(overlap)}px`)
    if (o.text.l < o.row.l - 1 || o.text.r > o.row.r + 1) bad.push(`"${o.label}": the text passes the row's edge`)
    if (o.num.h > o.nlh * 1.5) bad.push(`"${o.label}": the number breaks into ${Math.round(o.num.h / o.nlh)} lines`)
  }
  if (Math.max(...ends) - Math.min(...ends) > 1) bad.push(`the numbers do not share one edge (${ends.map(Math.round).join(', ')})`)
  return bad
}

async function main() {
  const require = createRequire(import.meta.url)
  const { LogicaPilot } = require(pilotPath())
  if (OUTPUT) await mkdir(OUTPUT, { recursive: true })
  const failures = []
  let pages = 0
  for (const theme of THEMES) {
    const pilot = await new LogicaPilot({ headless: true, width: 1280, height: 900 }).launch()
    try {
      await pilot.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme === 'escuro' ? 'dark' : 'light' }] })
      for (const w of WIDTHS) {
        await pilot.page.send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 2, mobile: w < 700 })
        for (const lang of LANGS) {
          const url = `${BASE}/${lang}/t/${TOPIC}`
          await pilot.goto(url)
          await pilot.page.eval(`localStorage.setItem('rn-tema','${theme}');document.documentElement.dataset.tema='${theme}'`)
          const t0 = Date.now()
          while (Date.now() - t0 < 20000 && (await pilot.page.eval('document.readyState')) !== 'complete') await new Promise((r) => setTimeout(r, 100))
          await new Promise((r) => setTimeout(r, 800))
          const m = JSON.parse(await pilot.page.eval(measure(REAL_TEXT ? null : (LONG[lang] ?? LONG.pt))))
          pages++
          const name = `poll-${lang}-${w}-${theme}`
          for (const b of judge(m)) failures.push(`${name}: ${b}`)
          if (OUTPUT) {
            const b64 = (await pilot.page.send('Page.captureScreenshot', { format: 'png', fromSurface: true })).data
            await writeFile(join(OUTPUT, `${name}.png`), Buffer.from(b64, 'base64'))
          }
        }
      }
    } finally {
      try { await pilot.close() } catch { /* already closed */ }
    }
  }
  if (failures.length) {
    console.error(`✗ poll alignment: ${failures.length} failure(s) in ${pages} pages\n- ${failures.join('\n- ')}`)
    process.exit(1)
  }
  console.log(`✓ poll alignment: ${pages} pages (${LANGS.join(', ')} at ${WIDTHS.join(', ')} px, ${THEMES.join(' and ')}): the numbers share the inline-end edge, on the first line of the text`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
