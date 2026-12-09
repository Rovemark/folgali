// SPDX-License-Identifier: AGPL-3.0-or-later
// Run only in the disposable, network-isolated bench. Does not launch the Hangar.
import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { HANGAR_REVISION, startHangarStub } from '../helpers/hangar-stub-tls.js'

const hangar = process.env.ROVER_HANGAR_SOURCE
const isolated = process.env.FOLGALI_QA_BANCADA_ISOLADA === '1'
if (!isolated || !hangar) {
  console.error('Defina FOLGALI_QA_BANCADA_ISOLADA=1 e ROVER_HANGAR_SOURCE dentro da bancada descartável e sem saída externa.')
  process.exit(2)
}
const git = (...args) => execFileSync('git', ['-C', hangar, ...args], { encoding: 'utf8' }).trim()
if (git('rev-parse', 'HEAD') !== HANGAR_REVISION || git('status', '--porcelain', '--untracked-files=no')) {
  console.error('Use os arquivos versionados sem alterações da revisão ' + HANGAR_REVISION)
  process.exit(2)
}

const fixture = await startHangarStub({ hangar, bancada: true })
const input = createInterface({ input: process.stdin, terminal: false })
const close = () => input.close()
process.once('SIGTERM', close)
process.once('SIGINT', close)
try {
  const { base, relayUrl, proxyUrl, certPath, certSpki, profileDir, issuer, peopleIssuer } = fixture
  console.log(JSON.stringify({ base, relayUrl, proxyUrl, certPath, certSpki, profileDir, issuer, peopleIssuer }))
  console.error('Comando local: pedido ob_… para uma comunidade moderada desta bancada, ou fim.')
  for await (const line of input) {
    if (line === 'fim') break
    const match = /^pedido (ob_[A-Za-z0-9_-]{43})$/.exec(line)
    if (!match) {
      console.error('Comando inválido.')
      continue
    }
    try {
      await fixture.requestEntry(match[1])
      console.log(JSON.stringify({ pedido: 'pendente' }))
    } catch {
      console.error('A fixture não registrou um pedido pendente. Confira a comunidade moderada desta bancada.')
    }
  }
} finally {
  input.close()
  await fixture.stop()
}
