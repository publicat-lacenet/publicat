import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import { NextResponse } from 'next/server.js'

function load(file, dependencies = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    exports, name => dependencies[name], ...Object.values(globals))
  return exports
}

const profile = load('utils/supabase/active-profile.ts')
const centerId = '00000000-0000-4000-8000-000000000101'
const admin = { actor_id: 'admin', role: 'admin_global', center_id: 'lacenet' }
const teacher = { ...admin, role: 'editor_profe', center_id: centerId }
const mode = { ...teacher, mode: { id: 'temporary', name: 'Centre A' } }

function fixture(data, id = 'admin') {
  const calls = []
  const client = {
    auth: { getUser: async () => ({ data: { user: id && { id, user_metadata: admin } } }) },
    rpc(name, args) {
      if (name === 'get_work_profile') return { data }
      assert.equal(name, 'switch_center')
      calls.push(args)
      return { error: null }
    }
  }
  const modules = {
    'next/server': { NextResponse },
    '@/lib/auth/request-origin': load('lib/auth/request-origin.ts'),
    '@/utils/supabase/active-profile': profile,
    '@/utils/supabase/server': { createClient: async () => client }
  }
  const route = load('app/api/auth/center-mode/route.ts', modules)
  const me = load('app/api/auth/me/route.ts', modules)
  return {
    client, calls, me,
    change(method = 'POST', expected = 'normal', origin = 'https://example.test', center = centerId) {
      return route[method](new Request('https://example.test/api/auth/center-mode', {
        method, headers: { origin, 'x-publicat-context': expected },
        body: JSON.stringify({ centerId: center, role: 'admin_global', user: 'another' })
      }))
    }
  }
}

test('Només pot entrar un administrador de la sessió actual amb origen vàlid', async () => {
  for (const data of [null, teacher, mode, { ...admin, actor_id: 'other' },
    { ...admin, role: 'editor_alumne' }, { ...admin, role: 'display' }]) {
    const f = fixture(data)
    assert.equal((await f.change()).status, 403)
    assert.deepEqual(f.calls, [])
  }
  assert.equal((await fixture(admin, null).change()).status, 401)
  const f = fixture(admin)
  assert.equal((await f.change('POST', 'normal', 'https://other.test')).status, 403)
  assert.equal((await f.change('POST', 'normal', undefined, 'invalid')).status, 400)
  assert.equal((await f.change()).status, 200)
  assert.deepEqual(f.calls, [{ p_center: centerId, p_expected: null }])
})

test('Autoria original, centre efectiu i retorn exclusiu del context vigent', async () => {
  const f = fixture(mode)
  const data = await (await f.me.GET()).json()
  assert.equal(data.user.id, 'admin')
  assert.equal(data.user.user_metadata.role, 'editor_profe')
  assert.equal(data.user.user_metadata.center_id, centerId)
  assert.equal(data.centerMode.name, 'Centre A')
  assert.equal((await f.change('DELETE', 'old')).status, 409)
  assert.equal((await f.change('DELETE', 'temporary')).status, 200)
  assert.deepEqual(f.calls, [{ p_center: null, p_expected: 'temporary' }])
})

test('La caducitat bloqueja l’edició i permet el retorn explícit', async () => {
  const f = fixture({ actor_id: 'admin', blocked: true, mode_id: 'expired' })
  assert.equal(await profile.getActiveProfile(f.client, 'admin'), null)
  assert.equal((await f.change()).status, 403)
  assert.equal((await f.change('DELETE', 'expired')).status, 200)
})

test('Una pestanya antiga no adopta el nou context en desar un formulari', async () => {
  let reloads = 0
  const headers = []
  const { bindContext, apiFetch } = load('utils/supabase/center-mode.ts', {}, {
    window: { location: { reload() { reloads++ } } },
    fetch: (_, init) => headers.push(init.headers.get('x-publicat-context'))
  })
  assert.ok(bindContext('admin', 'mode-a'))
  assert.equal(bindContext('admin', 'mode-b'), false)
  await apiFetch('/api/playlists', { method: 'POST' })
  assert.deepEqual(headers, ['mode-a'])
  assert.equal(reloads, 1)
})
