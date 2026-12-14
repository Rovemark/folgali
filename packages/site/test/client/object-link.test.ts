import { describe, expect, it } from 'vitest'
import { legacyDestination, missingObject, objectPath, ObjectDestination } from '@/lib/domain/object-link'
import { HttpClient } from '@/lib/http-client'
import { RELAY_UNREACHABLE } from '@/lib/relay-error'

const id = 'ob_tN6YlH0pVHq1Y9MwFq2xYxN3kWJsebeE0sS7xfj7SNM'
const parent = 'ob_' + 'T'.repeat(43)
const uid = 'rvr_' + 'a'.repeat(22)
const resolve = (tipo: string, corpo: object) => objectPath(id, { objeto: { id, tipo, corpo } }, async () => ({ handle: 'lia' }))

describe('legacy public object links', () => {
  it('recognizes errors across page bundles without accepting an arbitrary redirect', () => {
    expect(missingObject({ codigo: 'nao-encontrado' })).toBe(true)
    expect(missingObject({ codigo: 'indisponivel' })).toBe(false)
    expect(legacyDestination({ codigo: 'nao-encontrado', path: '//example.org' })).toBeNull()
    expect(legacyDestination(new ObjectDestination('/t/' + id))).toBe('/t/' + id)
  })
  it.each([
    ['postagem', {}, null],
    ['resposta', { alvo: parent }, null],
    ['topico', {}, '/t/' + id],
    ['resposta-forum', { topico: parent }, '/t/' + parent + '#r-' + id.slice(-12)],
    ['recado', { alvo: uid }, '/r/lia#r-' + id.slice(-12)],
    ['reacao', { alvo: parent }, '/p/' + parent],
    ['imagem', { uso: 'anexo', alvo: parent }, '/p/' + parent],
    ['video', { alvo: parent }, '/p/' + parent],
    ['comunidade-posse', { comunidade: parent }, '/comunidades/' + parent],
    ['voto', { topico: parent }, '/t/' + parent],
    ['evento-criar', {}, '/eventos/' + id],
    ['pagina-publicar', { pagina: parent }, '/paginas/' + parent],
    ['comunidade-criar', {}, '/comunidades/' + id],
  ] as const)('routes %s to its public surface', async (type, body, path) => {
    await expect(resolve(type, body)).resolves.toBe(path)
  })
  it.each(['../test', id, 'https://example.org', undefined])('rejects invalid topic %s', async (topico) => {
    await expect(resolve('resposta-forum', { topico })).rejects.toMatchObject({ codigo: 'invalido' })
  })
  it('distinguishes a missing object, bad data and an unreachable relay', async () => {
    const read = (buscar: typeof fetch) => new HttpClient({ base: 'https://example.org', buscar }).getObject(id)
    await expect(read(async () => new Response('', { status: 404 }))).rejects.toMatchObject({ codigo: 'nao-encontrado' })
    await expect(read(async () => new Response('{'))).rejects.not.toHaveProperty('digest')
    await expect(read(async () => { throw new DOMException('Timeout', 'TimeoutError') })).rejects.toHaveProperty('digest', RELAY_UNREACHABLE)
  })
})
