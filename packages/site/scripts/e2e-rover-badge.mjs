// Browser proof for the public profile with an independent visitor and disposable account sessions.
import assert from 'node:assert/strict'

export async function proveRoverBadge({ origin, browser, visitor, grant, users, signIn, waitFor, savePicture, connectRovers, rover }) {
  const [a, b] = users
  const link = { uid: rover.uid, handle: rover.handle, name: 'Pipa' }
  const settings = origin + '/pt/configuracoes/selos'
  const profile = '/pt/r/' + rover.handle
  const badgeApi = '/api/rover/selo/' + rover.uid
  const badge = 'span[title="Plano Rover Hangar"]'
  const setButton = 'form button.btn-calm'
  const settingsState = (text) => waitFor(`document.querySelector('.linked-list')?.textContent.includes(${JSON.stringify(text)})`)
  const changePreference = async (show) => {
    const label = show ? 'Exibir selo' : 'Ocultar selo'
    const button = `[...document.querySelectorAll(${JSON.stringify(setButton)})].find(x=>x.textContent.trim()===${JSON.stringify(label)})`
    await waitFor(`Object.keys(${button} ?? {}).some(k => k.startsWith('__reactProps'))`)
    await browser.page.eval(`${button}.click()`)
    await settingsState(show ? 'Autorizado' : 'Oculto')
  }
  const visit = async (expected) => {
    await visitor.goto(origin + profile)
    await waitFor("document.querySelector('main h1')?.textContent.trim() === 'Pipa'", visitor)
    const response = await visitor.page.eval(`fetch(${JSON.stringify(badgeApi)},{credentials:'omit',cache:'no-store'}).then(async r=>[r.status,r.headers.get('cache-control'),await r.json()])`)
    assert.deepEqual(response, [200, 'no-store', { selo: expected }])
    const selector = JSON.stringify(badge)
    await waitFor(`(document.querySelector(${selector})?.textContent ?? null) === ${JSON.stringify(expected)}`, visitor)
    const { cookies } = await visitor.page.send('Network.getCookies', { urls: [origin] })
    assert.ok(cookies.every((cookie) => cookie.name !== 'folgali_sessao'))
  }
  const logout = async () => {
    assert.equal(await browser.page.eval("fetch('/api/auth/sair?lang=pt',{method:'POST'}).then(r=>r.ok)"), true)
    const { cookies } = await browser.page.send('Network.getCookies', { urls: [origin] })
    assert.ok(cookies.every((cookie) => cookie.name !== 'folgali_sessao'))
  }

  await connectRovers(a, [link])
  grant(a, 'plus')
  await browser.goto(settings)
  await settingsState('Oculto')
  const { cookies } = await browser.page.send('Network.getCookies', { urls: [origin] })
  assert.deepEqual(cookies.map(({ name, httpOnly }) => ({ name, httpOnly })), [{ name: 'folgali_sessao', httpOnly: true }])
  assert.equal(await browser.page.eval('sessionStorage.length'), 0)
  await visit(null)
  await changePreference(true)
  await visit('Plus')
  await savePicture('visitante-plus-desktop.png', false, null, visitor)
  grant(a, 'pro')
  await visit('Pro')
  await savePicture('visitante-pro-celular.png', true, null, visitor)
  grant(a, 'plus')
  await visit('Plus')
  grant(a, 'plus', 'expirada')
  await visit(null)
  grant(a, 'plus')
  await visit('Plus')
  await changePreference(false)
  await visit(null)
  await savePicture('visitante-opt-out-desktop.png', false, null, visitor)
  await changePreference(true)
  await visit('Plus')
  await logout()
  await visit(null)
  console.log('Visitante: oculto inicialmente, opt-in pela UI, Plus → Pro → Plus → Grátis, opt-out pela UI, saída encerra a autorização.')

  await signIn(a)
  await browser.goto(settings)
  await changePreference(true)
  await visit('Plus')
  grant(b, 'pro')
  await connectRovers(b, [link])
  await visit(null)
  await connectRovers(a, [])
  await visit(null)
  await signIn(b)
  await browser.goto(settings)
  await settingsState('Oculto')
  await changePreference(true)
  await visit('Pro')
  console.log('Transferência: vínculo ambíguo oculta o selo, titular novo não herda preferência e o visitante vê Pro só após novo consentimento.')
}
