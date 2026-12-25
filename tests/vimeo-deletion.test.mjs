import fs from 'node:fs'
import crypto from 'node:crypto'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

const modules = new Map()
function load(file, env, dependencies, fetch) {
  if (!modules.has(file)) {
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    modules.set(file, new vm.Script(outputText))
  }
  const exports = {}
  dependencies['./credentials.mjs'] ??= { readDeletionToken: async () => env.VIMEO_DELETE_TOKEN }
  modules.get(file).runInNewContext({
    exports, fetch, AbortSignal, console, Buffer, process: { env },
    require(name) {
      if (!(name in dependencies)) throw Error('Import inesperat ' + name)
      return dependencies[name]
    }
  })
  return exports
}

function fixture(options = {}) {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'test',
    VIMEO_ACCESS_TOKEN: 'upload-only', VIMEO_DELETE_TOKEN: 'delete-only',
    VERCEL_ENV: 'production', VIMEO_DELETE_ENABLED: 'true', ...options.env
  }
  const calls = []
  const checks = []
  const jobs = Array.from({ length: 242 }, (_, i) => ({
    id: 'legacy' + i, video_id: 'clip', resource_identifier: String(2000 + i),
    attempts: i < 155 ? 1 : 0, status: 'pending', resource_type: 'vimeo_video', vimeo_state: null
  }))
  const legacy = structuredClone(jobs)
  const job = { ...jobs[0], id: 'new', resource_identifier: options.id ?? '123',
    attempts: options.attempts ?? 0, vimeo_state: 'ready' }
  jobs.push(job)

  const admin = {
    from(table) {
      assert.equal(table, 'media_cleanup_jobs')
      const filters = []
      let patch
      function selected() { return jobs.filter(j => filters.every(f => f(j))) }
      return {
        select() { return this }, order() { return this }, lte() { return this },
        eq(key, value) {
          if (options.onlyVimeo && key === 'resource_type') assert.equal(value, 'vimeo_video')
          filters.push(j => j[key] === value); return this
        },
        in(key, list) { filters.push(j => list.includes(j[key])); return this },
        get count() { return selected().length },
        limit(n) { this.n = n; return this },
        get data() {
          const rows = selected()
          assert.equal(rows.some(j => j.id.startsWith('legacy')), false)
          return structuredClone(rows.slice(0, this.n))
        },
        update(values) { patch = values; return this },
        async maybeSingle() {
          const rows = selected()
          if (!rows.length) return { data: null }
          assert.deepEqual(rows, [job])
          if (options.lost && patch.vimeo_state === 'accepted') return { error: {} }
          Object.assign(job, patch)
          return { data: { id: job.id } }
        }
      }
    },
    async rpc(name, args) {
      checks.push([name, args.p_job_id, args.p_vimeo_id, job.vimeo_state])
      return { data: options.safe ?? true, error: options.dbError }
    }
  }
  const fetch = async (url, init) => {
    const path = url.replace('https://api.vimeo.com', '')
    calls.push([init.method, path, init.headers.Authorization, init.redirect])
    const owner = '/users/88'
    if (path === '/oauth/verify') return { status: 200, json: async () =>
      init.headers.Authorization === 'Bearer upload-only'
        ? { user: { uri: owner }, scope: options.uploadScope ?? 'public upload private video_files' }
        : { user: { uri: options.account ?? owner }, scope: options.scope ?? 'public private delete' }
    }
    if (path === '/videos/123?fields=uri,user.uri') return { status: options.get ?? 200,
      json: async () => ({ uri: '/videos/123', user: { uri: options.owner ?? owner } }) }
    if (options.network) throw Error('private response delete-only')
    return { status: options.status ?? 204 }
  }
  const helper = load('lib/vimeo/deletion.ts', env, {}, fetch)
  const { processMediaCleanupJobs } = load('lib/media-cleanup.ts', env, {
    '@supabase/supabase-js': { createClient: () => admin }, '@/lib/vimeo/deletion': helper
  })
  async function run(params = { videoId: 'clip' }) {
    const result = await processMediaCleanupJobs(params)
    assert.deepEqual(jobs.slice(0, 242), legacy)
    return result
  }
  return { job, calls, checks, run }
}

test('El token per si sol no activa cap feina ni consulta Vimeo', async () => {
  for (const value of [undefined, 'false', '1', 'TRUE']) {
    const { job, calls, run } = fixture({ env: { VIMEO_DELETE_ENABLED: value } })
    assert.equal((await run()).processed, 0)
    assert.equal(job.attempts, 0)
    assert.deepEqual(calls, [])
  }
})

test('Ni les previsualitzacions ni les compilacions locals activen baixes', async () => {
  for (const VERCEL_ENV of [undefined, 'development', 'preview']) {
    const { job, calls, checks, run } = fixture({env: {NODE_ENV: 'production', VERCEL_ENV}})
    assert.equal((await run()).processed, 0)
    assert.equal(job.attempts, 0)
    assert.deepEqual(checks, [])
    assert.deepEqual(calls, [])
  }
})

test('La confirmació correspon exactament al fitxer de la baixa i exigeix un 204', async () => {
  for (const status of [204, 403, 429, 500, 200]) {
    const { run, calls } = fixture({status})
    for (const vimeoId of [null, '987']) {
      assert.equal((await run({videoId: 'clip', vimeoId})).processed, 0)
      assert.deepEqual(calls, [])
    }
    const result = await run({videoId: 'clip', vimeoId: '123'})
    assert.equal(result.vimeoAccepted === true, status === 204)
    assert.equal(result.pending, status === 204 ? 0 : 1)
  }
})

test('El lot diari de Vimeo exclou les captures i totes les feines històriques', async () => {
  const { run } = fixture({onlyVimeo: true})
  const result = await run({vimeoOnly: true, limit: 5})
  assert.equal(result.completed, 1)
  assert.equal(result.pending, 0)
})

test('Amb 242 feines històriques, dues execucions només poden reservar una baixa nova', async () => {
  const { job, calls, checks, run } = fixture()
  await Promise.all([run(), run()])
  assert.equal(job.vimeo_state, 'accepted')
  assert.equal(job.status, 'completed')
  assert.deepEqual(checks, [['authorize_vimeo_removal', 'new', '123', 'processing']])
  assert.deepEqual(calls, [
    ['GET', '/oauth/verify', 'Bearer delete-only', 'error'],
    ['GET', '/oauth/verify', 'Bearer upload-only', 'error'],
    ['GET', '/videos/123?fields=uri,user.uri', 'Bearer delete-only', 'error'],
    ['DELETE', '/videos/123', 'Bearer delete-only', 'error']
  ])
})

test('Credencial, permisos, propietat, identificadors o referències dubtosos impedeixen la baixa', async () => {
  for (const options of [{ env: { VIMEO_DELETE_TOKEN: undefined } }, { env: { VIMEO_DELETE_TOKEN: 'upload-only' } },
    { scope: 'public private' }, { scope: 'public delete' }, { scope: 'private delete upload' },
    { scope: 'private delete' }, { uploadScope: 'public private upload delete' },
    { uploadScope: 'public private' }, { account: '/users/99' }, { owner: '/users/99' }, { get: 404 }, { get: 403 },
    { safe: false }, { dbError: {} }, { id: '../123' }, { id: '0' }]) {
    const { job, calls, run } = fixture(options)
    await run()
    assert.equal(job.vimeo_state, 'blocked')
    assert.ok(calls.every(([method]) => method === 'GET'))
    assert.equal((await run()).processed, 0)
  }
})

test('Un recurs en ús o una migració absent bloquegen la baixa sense reintentar-la', async () => {
  for (const options of [{ safe: false }, { dbError: { code: 'PGRST202' } }]) {
    const { job, checks, calls, run } = fixture(options)
    await run()
    assert.deepEqual(checks, [['authorize_vimeo_removal', 'new', '123', 'processing']])
    assert.equal(job.vimeo_state, 'blocked')
    assert.equal(job.status, 'pending')
    assert.equal((await run()).processed, 0)
    assert.equal(calls.some(([method]) => method === 'DELETE'), false)
  }
})

test('Només 204 confirma la baixa. Errors permanents i respostes perdudes queden per revisar', async () => {
  for (const options of [{ status: 401 }, { status: 403 }, { status: 404 }, { status: 500 },
    { status: 202 }, { status: 200 }, { network: true }]) {
    const { job, run } = fixture(options)
    const result = await run()
    assert.equal(result.pending, 1)
    assert.equal(job.vimeo_state, 'blocked')
    assert.doesNotMatch(JSON.stringify(result), /delete-only/)
    assert.equal((await run()).processed, 0)
  }
})

test('Màxim tres intents en errors temporals. Una confirmació perduda no es repeteix', async () => {
  for (const options of [{ get: 503 }, { status: 429 }]) {
    const { job, run } = fixture(options)
    await run()
    assert.equal(job.vimeo_state, 'ready')
    assert.ok(Date.parse(job.next_attempt_at) > Date.now())
    await run()
    await run()
    assert.equal(job.attempts, 3)
    assert.equal(job.vimeo_state, 'blocked')
  }
  const { job, run } = fixture({ lost: true })
  await assert.rejects(run, /pendent de revisió/)
  assert.equal(job.vimeo_state, 'processing')
  assert.equal((await run()).processed, 0)
})

test('El tiquet només acredita la resposta de Vimeo i el perfil actiu quan s’ha activat el servei', async () => {
  for (const [enabled, failure] of [[false], [true], [true, 'center'], [true, 'register']]) {
    const writes = []
    const env = { VERCEL_ENV: 'production', VIMEO_ACCESS_TOKEN: 'upload', VIMEO_DELETE_ENABLED: String(enabled) }
    const helper = load('lib/vimeo/deletion.ts', env, {})
    const proof = load('lib/vimeo/upload-status.ts', env, { 'node:crypto': crypto })
    const { POST } = load('app/api/vimeo/upload/ticket/route.ts', env, {
      '@/lib/vimeo/upload-status': proof,
      'next/server': { NextResponse: { json: body => body } },
      '@/utils/supabase/server': { createClient: async () => ({
        auth: { getUser: async () => ({ data: { user: { id: 'real' } } }) }
      }) },
      '@/utils/supabase/active-profile': { getActiveProfile: async () => ({
        role: 'editor_profe', center_id: failure === 'center' ? null : 'our-center'
      }) },
      '@supabase/supabase-js': { createClient: () => ({ from(table) {
        return { insert: async row => { writes.push([table, { ...row }]); return {error: failure} } }
      } }) },
      '@/lib/vimeo/deletion': helper
    }, async () => ({ ok: true, json: async () => ({
      uri: '/videos/123', upload: { upload_link: 'https://example.test/tus' }
    }) }))
    const result = await POST({ json: async () => ({
      file_size: 100, vimeo_id: '999', center_id: 'wrong', uploader_id: 'fake'
    }) })
    if (failure) {
      assert.ok(result.error)
      assert.equal(result.upload_link, undefined)
      assert.equal(writes.length, failure === 'center' ? 0 : 1)
      continue
    }
    assert.equal(result.video_id, '123')
    assert.ok(proof.canReadUpload(result.status_proof, '123', 'real', 'our-center'))
    assert.deepEqual(writes, enabled
      ? [['vimeo_uploads', { vimeo_id: '123', uploader_id: 'real', center_id: 'our-center' }]]
      : [])
  }
})

test('El diagnòstic només llegeix permisos, no retorna secrets i no habilita baixes', async () => {
  const calls = []
  const env = { VIMEO_ACCESS_TOKEN: 'primary-secret', VIMEO_DELETE_ENABLED: 'false' }
  const credentials = { readDeletionToken: async () => 'separate-secret' }
  const helper = load('lib/vimeo/deletion.ts', env, { './credentials.mjs': credentials },
    async (url, init) => {
      calls.push([init.method, url, init.redirect, init.cache])
      const scope = init.headers.Authorization === 'Bearer separate-secret'
        ? 'public private delete' : 'public private upload video_files'
      return { status: 200, json: async () => ({ scope, user: { uri: '/users/88' }, access_token: 'secret' }) }
    })
  const summary = await helper.checkVimeoCredentials()
  assert.equal(summary.sameAccount, true)
  assert.equal(summary.uploadCanDelete, false)
  assert.doesNotMatch(JSON.stringify(summary), /secret|users|88/)
  await assert.rejects(helper.verifyDeletionAccount, /desactivada/)
  assert.deepEqual(calls, Array(2).fill(['GET', 'https://api.vimeo.com/oauth/verify', 'error', 'no-store']))
})

test('Un canvi de credencial o de configuració atura l’operació abans d’enviar la baixa', async () => {
  for (const change of ['rotate', 'disable']) {
    const env = { VERCEL_ENV: 'production', VIMEO_ACCESS_TOKEN: 'primary', VIMEO_DELETE_TOKEN: 'secondary', VIMEO_DELETE_ENABLED: 'true' }
    const calls = []
    const { verifyDeletionAccount } = load('lib/vimeo/deletion.ts', env, {}, async (url, init) => {
      calls.push(init.method)
      const scope = init.headers.Authorization === 'Bearer primary' ? 'public private upload' : 'public private delete'
      return { status: 200, json: async () => ({ uri: '/videos/123', user: { uri: '/users/88' }, scope }) }
    })
    const remove = await verifyDeletionAccount()
    if (change === 'rotate') env.VIMEO_DELETE_TOKEN = 'changed'
    await assert.rejects(remove('123', async () => { env.VIMEO_DELETE_ENABLED = 'false'; return true }))
    assert.ok(calls.every(method => method === 'GET'))
  }
})

test('L’estat d’una pujada exigeix el tiquet, el vídeo, el compte i el centre correctes', async () => {
  const env = { VIMEO_ACCESS_TOKEN: 'primary' }
  const proof = load('lib/vimeo/upload-status.ts', env, { 'node:crypto': crypto })
  const ticket = proof.issueUploadProof('123', 'user', 'center')
  const expired = proof.issueUploadProof('123', 'user', 'center').replace(/^\d+/, '1000000000')
  const calls = []
  for (const [value, videoId, id, center, status] of [
    [null, '123', 'user', 'center', 403], [expired, '123', 'user', 'center', 403],
    [ticket + 'X', '123', 'user', 'center', 403], [ticket, '124', 'user', 'center', 403],
    [ticket, '123', 'other', 'center', 403], [ticket, '123', 'user', 'other', 403],
    [ticket, '123', 'user', 'center', 200]
  ]) {
    const { GET } = load('app/api/vimeo/status/[videoId]/route.ts', env, {
      'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
      '@/utils/supabase/server': { createClient: async () => ({
        auth: { getUser: async () => ({ data: { user: { id } } }) }
      }) },
      '@/utils/supabase/active-profile': { getActiveProfile: async () => ({
        role: 'editor_profe', center_id: center
      }) },
      '@/lib/tutorials': load('lib/tutorials.ts', env, {}),
      '@/lib/vimeo/upload-status': proof
    }, async (url, init) => {
      calls.push([url, init.redirect, init.cache])
      return { ok: true, json: async () => ({
        uri: '/videos/123', link: 'https://vimeo.com/123/private', status: 'available',
        pictures: { sizes: [{ width: 640, link: 'https://i.vimeocdn.com/video/image.jpg' }] }
      }) }
    })
    const response = await GET({ headers: { get: key => key === 'X-Vimeo-Upload' ? value : null } }, { params: { videoId } })
    assert.equal(response.status ?? 200, status)
    if (status === 200) {
      assert.equal(response.headers['Cache-Control'], 'private, no-store')
      assert.equal(response.body.vimeo_hash, 'private')
      assert.equal(response.body.has_real_thumbnail, true)
    }
  }
  assert.deepEqual(calls, [['https://api.vimeo.com/videos/123', 'error', 'no-store']])
})
