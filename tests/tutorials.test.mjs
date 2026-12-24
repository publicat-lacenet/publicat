import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { NextResponse } from 'next/server.js'

function load(file, dependencies = {}, fetch) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  const run = compileFunction(outputText, ['exports', 'require', 'fetch', 'process'])
  run(exports, name => dependencies[name], fetch, { env: { VIMEO_ACCESS_TOKEN: 'test' } })
  return exports
}

const registry = load('lib/tutorials.ts')
const { videoId } = registry.findTutorial('llistes', 'editor_profe')
const link = 'https://vimeo.com/' + videoId + '/testHash'
function fixture(role, options = {}) {
  const calls = []
  const filters = {}
  const profile = { role, center_id: 'centre', is_active: true, ...options.profile }
  const user = role ? { id: 'user', user_metadata: { role: 'admin_global' } } : null
  const client = {
    auth: { getUser: async () => ({ data: { user } }) },
    rpc(name) {
      assert.equal(name, 'get_work_profile')
      filters.profile = name
      return { data: profile.is_active ? { ...profile, actor_id: user.id } : null }
    },
    from(table) {
      filters[table] = {}
      return {
        select() { return this },
        eq(key, value) { filters[table][key] = value; return this },
        limit() { return this },
        single: async () => ({ data: profile }),
        maybeSingle: async () => ({ data: options.editable ? { id: 'list' } : null })
      }
    }
  }
  const dependencies = {
    'next/server': { NextResponse },
    '@/utils/supabase/server': { createClient: async () => client },
    '@/utils/supabase/active-profile': load('utils/supabase/active-profile.ts'),
    '@/lib/tutorials': options.registry || registry
  }
  const access = load('lib/tutorial-access.ts', dependencies)
  const { GET } = load('app/api/tutorials/[section]/route.ts', {
    ...dependencies, '@/lib/tutorial-access': access
  }, async (url, init) => {
    calls.push({ url, init })
    return Response.json({ link, privacy: { view: 'unlisted' }, status: 'available', ...options.video })
  })
  return {
    calls, filters, access,
    get: (section = 'llistes', player = false) => GET(new Request('https://publicat.org/api/tutorials/' + section + (player ? '?player=1' : '')), { params: Promise.resolve({ section }) }),
    status: (id = videoId) => load('app/api/vimeo/status/[videoId]/route.ts', dependencies).GET(null, { params: { videoId: id } })
  }
}

test('Només administració i professorat actius poden obrir el vídeo ocult', async () => {
  for (const role of ['admin_global', 'editor_profe']) {
    const { get, filters, calls } = fixture(role)
    const result = await get()
    assert.equal(result.status, 307)
    assert.equal(result.headers.get('location'), link)
    assert.equal(result.headers.get('cache-control'), 'private, no-store')
    assert.equal(filters.profile, 'get_work_profile')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].init.cache, 'no-store')
    assert.equal(new URL(calls[0].url).pathname, '/videos/' + videoId)
  }
})

test('Sense permisos no es consulta Vimeo, encara que les metadades indiquin admin', async () => {
  for (const [role, profile, section] of [
    [null], ['editor_alumne'], ['display'], ['desconegut'],
    ['admin_global', { is_active: false }], ['editor_profe', { center_id: null }],
    ['editor_profe', {}, 'altres']
  ]) {
    const { get, calls } = fixture(role, { profile, editable: true })
    const response = await get(section)
    assert.equal(response.status, role ? 403 : 401)
    assert.equal(response.headers.has('location'), false)
    assert.equal(calls.length, 0)
  }
})

test('La consulta d’estat de pujades no lliura tutorials', async () => {
  assert.equal((await fixture('editor_alumne').status()).status, 404)
})

test('Un tutorial específic d’alumnat requereix una llista editable del centre', async () => {
  for (const editable of [true, false]) {
    const { access, filters } = fixture('editor_alumne', {
      editable, registry: { findTutorial: () => ({ videoId: '123' }) }
    })
    const result = await access.getTutorialAccess('llistes')
    assert.equal(result.status, editable ? 200 : 403)
    assert.deepEqual(filters.playlists, { center_id: 'centre', is_active: true, is_student_editable: true })
  }
})

test('No redirigeix si Vimeo canvia el domini, el vídeo, la privacitat o l’estat', async () => {
  for (const video of [
    { link: 'https://example.org/' + videoId + '/testHash' }, { link: 'https://vimeo.com/1/other' },
    { link: 'https://vimeo.com/' + videoId }, { privacy: { view: 'anybody' } }, { status: 'uploading' }
  ]) {
    const result = await fixture('editor_profe', { video }).get()
    assert.equal(result.status, 502)
    assert.equal(result.headers.has('location'), false)
  }
})

for (const section of ['visor', 'contingut']) {
  test(`Accés directe i des de Recursos a ${section} només per a professorat editor i administració`, async () => {
    const id = registry.findTutorial(section, 'editor_profe').videoId
    assert.notEqual(id, videoId)
    if (section === 'contingut') assert.notEqual(id, registry.findTutorial('visor', 'editor_profe').videoId)
    const target = 'https://vimeo.com/' + id + '/testHash'
    for (const role of ['editor_profe', 'admin_global']) {
      const { get } = fixture(role, { video: { link: target } })
      const direct = await get(section)
      assert.equal(direct.status, 307)
      assert.equal(direct.headers.get('location'), target)
      const embedded = await get(section, true)
      assert.equal(embedded.headers.get('cache-control'), 'private, no-store')
      assert.deepEqual(await embedded.json(), { player: 'https://player.vimeo.com/video/' + id + '?h=testHash' })
    }
    for (const [role, profile] of [[null], ['display'], ['editor_alumne'], ['editor_profe', {is_active:false}], ['admin_global', {is_active:false}]]) {
      const { get, calls } = fixture(role, { profile, editable: true })
      for (const player of [false, true]) assert.equal((await get(section, player)).status, role ? 403 : 401)
      assert.equal(calls.length, 0)
    }
    assert.equal((await fixture('editor_alumne').status(id)).status, 404)
  })
}
