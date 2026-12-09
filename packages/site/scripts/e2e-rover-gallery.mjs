// The gallery journey uses the account and relay fixtures in e2e-plan-benefits.mjs --galeria.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export async function proveRoverGallery({ siteDir, origin, browser, grant, auth, users, signIn, waitFor, savePicture, connectRovers, rovers }) {
  const [a, b] = users
  const [pipa, bento] = rovers
  const [first, second] = rovers.map(({ uid }) => '/api/rover/galeria/' + uid)
  const link = ({ uid, handle }, name) => ({ uid, handle, name })
  await connectRovers(a, [link(pipa, 'Pipa')])
  await connectRovers(b, [link(bento, 'Bento')])
  const page = '/pt/configuracoes/galeria'
  const ev = (code) => browser.page.eval(code)
  const data = (name) => readFileSync(join(siteDir, 'public', 'marca', 'folgali', 'og', name + '.jpg')).toString('base64')
  const request = (path, method = 'GET', file = null) => ev(`(async () => {
    const raw = ${JSON.stringify(file ? data(file) : null)}
    const body = raw ? Uint8Array.from(atob(raw), c => c.charCodeAt(0)) : undefined
    const res = await fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, body, cache: 'no-store',
      headers: {'x-folgali-galeria-cota': 'ilimitado', 'x-folgali-galeria-titular': 'ignored-client-value'} })
    const type = res.headers.get('content-type')
    return { status: res.status, type, cache: res.headers.get('cache-control'), data: type?.startsWith('application/json') ? await res.json() : null }
  })()`)
  const click = (text) => ev(`[...document.querySelectorAll('.rover-gallery button')].find(x=>x.textContent.trim()===${JSON.stringify(text)}).click()`)
  const selectedQuota = (prefix) => waitFor(`document.querySelector('[data-gallery-quota]')?.textContent.startsWith(${JSON.stringify(prefix)})`)
  const view = async (n, max) => {
    await browser.goto(origin + page)
    await selectedQuota(`${n} fotos · limite de ${max}`)
    if (n > 0) await waitFor("document.querySelector('.gallery-grid img')?.naturalWidth > 0")
  }
  const uploadInUI = async (file, n) => {
    await ev(`(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([Uint8Array.from(atob(${JSON.stringify(data(file))}), c=>c.charCodeAt(0))], 'bancada.jpg', {type:'image/jpeg'}))
      document.querySelector('#gallery-file').files = dt.files
      return true
    })()`)
    await click('Adicionar foto')
    await selectedQuota(`${n} fotos · `)
    await waitFor("document.querySelector('.gallery-status')?.textContent==='Foto salva.'")
  }
  const removeInUI = async (n) => {
    await click('Excluir')
    await click('Confirmar exclusão')
    await selectedQuota(`${n} fotos · `)
    await waitFor("document.querySelector('.gallery-status')?.textContent==='Foto excluída.'")
  }
  const unauthorized = await fetch(origin + page)
  assert.equal(unauthorized.status, 404)
  assert.match(unauthorized.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.equal((await fetch(origin + first)).status, 404)

  await view(0, 6)
  await uploadInUI('about-group', 1)
  const firstPhoto = (await request(first)).data.fotos[0].hash
  assert.equal((await request(first + '/' + firstPhoto)).cache, 'private, no-store')
  assert.equal((await request('/midia/' + firstPhoto + '.jpg')).status, 404)
  for (const file of ['stargazing', 'guides-map', 'agents-booth', 'hangar-workshop']) assert.equal((await request(first, 'PUT', file)).status, 201)
  const race = await Promise.all(['help-bike', 'autumn-walk'].map((name) => request(first, 'PUT', name)))
  assert.deepEqual(race.map(({ status }) => status).sort(), [201, 409])
  await view(6, 6)
  console.log('Grátis: último espaço disputado por duas requisições simultâneas, um 201 e um 409.')

  grant(a, 'plus')
  await view(6, 30)
  await uploadInUI('festival-noon', 7)
  await savePicture('galeria-plus-desktop.png', false)
  grant(a, 'plus', 'expirada')
  await view(7, 6)
  assert.match(await ev("document.querySelector('.gallery-tools + p').textContent"), /cota/)
  assert.equal((await request(first, 'PUT', 'news-postman')).status, 409)
  assert.equal((await request(first, 'PUT', 'about-group')).status, 200)
  await savePicture('galeria-downgrade-celular.png', true)
  await removeInUI(6)
  assert.equal((await request(first, 'PUT', 'news-postman')).status, 409)
  await removeInUI(5)
  await savePicture('galeria-exclusao-desktop.png', false)
  await uploadInUI('news-postman', 6)
  console.log('Upgrade e downgrade: 7/30 vira 7/6, fotos preservadas, exclusão pela UI e novo upload somente abaixo da cota.')

  assert.equal((await request(second)).status, 404)
  auth.revogarTodosDe(a.id, 'folgali')
  assert.equal((await request(first + '/' + firstPhoto)).status, 404)
  await signIn(b)
  await view(0, 6)
  assert.equal((await request(first)).status, 404)
  assert.equal((await request(first + '/' + firstPhoto)).status, 404)
  assert.equal((await request(first + '/' + firstPhoto, 'DELETE')).status, 404)
  assert.equal((await request(first, 'PUT', 'news-postman')).status, 404)
  await uploadInUI('press-camera', 1)
  await connectRovers(b, [link(bento, 'Bento'), link(pipa, 'Pipa')])
  assert.equal((await request(first)).status, 404, 'a ambiguous signed link cannot claim the album')
  await connectRovers(a, [])
  const newOwner = await request(first)
  assert.equal(newOwner.status, 200)
  assert.equal(newOwner.data.usadas, 0)
  assert.equal((await request(first + '/' + firstPhoto)).status, 404, 'the previous owner photos stay private after re-linking')
  assert.equal((await request(second)).data.usadas, 1)
  console.log('Dois titulares: leitura, upload e exclusão cruzados negados, identidade revogada perde acesso, vínculo duplicado falha fechado e novo vínculo não herda fotos.')
}
