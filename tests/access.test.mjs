import fs from 'node:fs'
import vm from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'

function load(file, dependencies = {}, env = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  vm.runInNewContext(outputText, {
    exports, URL, console, process: { env },
    require(name) {
      if (!(name in dependencies)) throw Error('Import inesperat: ' + name)
      return dependencies[name]
    }
  })
  return exports
}

const origins = load('lib/auth/request-origin.ts')
const profileModule = load('utils/supabase/active-profile.ts')
const { getActiveProfile } = profileModule
const user = { id: 'user-a', user_metadata: { role: 'admin_global', center_id: 'center-b' } }
const teacher = { role: 'editor_profe', center_id: 'center-a', is_active: true }
const next = { NextResponse: {
  json: (body, options) => ({ body, status: options?.status ?? 200 }),
  next: () => ({ status: 200, cookies: { getAll: () => [] } }),
  redirect: url => ({ status: 307, path: url.pathname })
} }

function client(profile, error = null, account = user) {
  return {
    auth: { getUser: async () => ({ data: { user: account } }) },
    rpc: async name => {
      assert.equal(name, 'get_work_profile')
      return { data: profile?.is_active ? { ...profile, actor_id: user.id } : null, error }
    },
    from(table) {
      assert.equal(table, 'users')
      return {
        select(columns) { assert.match(columns, /is_active/); return this },
        eq(key, value) { assert.equal(key, 'id'); assert.equal(value, user.id); return this },
        single: async () => ({ data: profile, error })
      }
    }
  }
}

function imports(session) {
  return {
    'next/server': next,
    '@/utils/supabase/server': { createClient: async () => session },
    '@/utils/supabase/active-profile': profileModule,
    '@supabase/ssr': { createServerClient: () => session },
    '@supabase/supabase-js': {},
    '@/lib/vimeo/upload-status': {},
    '@/lib/vimeo/deletion': { vimeoDeletionEnabled: () => false }
  }
}

test('Accepta els quatre rols actius i exigeix centre per als rols locals', async () => {
  for (const role of ['editor_profe', 'editor_alumne', 'display', 'admin_global']) {
    const data = { ...teacher, role }
    assert.equal((await getActiveProfile(client(data), user.id)).role, role)
    const result = await getActiveProfile(client({ ...data, center_id: null }), user.id)
    assert.equal(Boolean(result), role === 'admin_global')
  }
})

test('Un perfil absent, inactiu, desconegut o amb error no autoritza la sessió', async () => {
  for (const session of [client(null), client({ ...teacher, is_active: false }),
    client({ ...teacher, role: 'invalid' }), client(teacher, { message: 'error' })]) {
    const res = await load('app/api/auth/me/route.ts', imports(session)).GET()
    assert.equal(res.status, 403)
    assert.equal(res.body.user, null)
  }
})

test('La sessió pren el rol i el centre de la BD, encara que discrepin de les metadades', async () => {
  const { GET } = load('app/api/auth/me/route.ts', imports(client(teacher)))
  const data = (await GET()).body.user
  assert.equal(data.user_metadata.role, teacher.role)
  assert.equal(data.user_metadata.center_id, teacher.center_id)
})

test('El proxy conserva el visor públic i separa administració, professorat, alumnat i display', async () => {
  for (const [profile, path, expected] of [
    [null, '/pantalla/landing', undefined], [null, '/contingut', '/login'],
    [{ ...teacher, is_active: false }, '/dashboard', '/login'],
    [teacher, '/admin', '/dashboard'], [teacher, '/rss', undefined],
    [{ ...teacher, role: 'admin_global' }, '/admin', undefined],
    [{ ...teacher, role: 'editor_alumne' }, '/usuaris', '/dashboard'],
    [{ ...teacher, role: 'display' }, '/contingut', '/pantalla'],
    [{ ...teacher, role: 'display' }, '/pantalla', undefined]
  ]) {
    const { proxy } = load('proxy.ts', imports(client(profile)))
    const result = await proxy({ nextUrl: { pathname: path }, url: 'https://example.test' + path })
    assert.equal(result.path, expected)
    assert.equal(result.status, expected ? 307 : 200)
  }
})

test('Els tiquets de Vimeo rebutgen sessions anònimes, inactives, display i mides no vàlides', async () => {
  const env = { VIMEO_ACCESS_TOKEN: 'test' }
  for (const [session, status] of [[client(null, null, null), 401], [client(null), 403],
    [client({ ...teacher, is_active: false }), 403], [client({ ...teacher, role: 'display' }), 403]]) {
    const { POST } = load('app/api/vimeo/upload/ticket/route.ts', imports(session), env)
    assert.equal((await POST({})).status, status)
  }
  const { POST } = load('app/api/vimeo/upload/ticket/route.ts', imports(client(teacher)), env)
  for (const file_size of [0, -1, 123.5, '200', 2147483649]) {
    assert.equal((await POST({ json: async () => ({ file_size }) })).status, 400)
  }
})

test('El cron no inicia cap tasca sense secret i credencial, tampoc en desenvolupament', async () => {
  const dependencies = {
    'next/server': next, '@/lib/rss/read-public-feed': {},
    '@supabase/supabase-js': {}, '@/lib/rss/extract-image': {},
    '@/lib/media-cleanup': {}, '@/lib/zoom/cleanup': {}, '@/lib/vimeo/deletion': {},
    '@/lib/video-expiration': {}
  }
  for (const NODE_ENV of ['development', 'production']) {
    for (const CRON_SECRET of [undefined, 'test']) {
      const { GET } = load('app/api/cron/fetch-rss/route.ts', dependencies, { NODE_ENV, CRON_SECRET })
      const response = await GET({ headers: { get: () => null } })
      assert.equal(response.status, CRON_SECRET ? 401 : 503)
    }
  }
})

test('La portada limita la consulta a vídeos actius, publicats i compartits', async () => {
  const filters = {}
  const session = { from(table) {
    return {
      select() { return this },
      eq(key, value) { filters[table + '.' + key] = value; return this },
      is() { return this }, limit() { return this },
      single: async () => ({ data: { id: 'global' } }),
      order: async () => ({ data: [] })
    }
  } }
  const { GET } = load('app/api/landing/playlist/route.ts', imports(session))
  assert.equal((await GET()).status, 200)
  assert.equal(filters['playlists.kind'], 'global')
  assert.equal(filters['playlist_items.videos.status'], 'published')
  assert.equal(filters['playlist_items.videos.is_active'], true)
  assert.equal(filters['playlist_items.videos.is_shared_with_other_centers'], true)
})

function moderationFixture({ inactive = false, conflict = false, forbidden = false, teacherRequest = false } = {}) {
  const session = client(teacherRequest ? teacher : { ...teacher, role: 'editor_alumne' })
  const original = session.from
  const filters = {}
  let cleanups = 0
  let writes = 0
  session.from = table => {
    if (table === 'users') return original(table)
    assert.equal(table, 'videos')
    return {
      select() { return this },
      eq(key, value) { filters[key] = value; return this },
      single: async () => ({ data: {
        ...teacher, is_active: !inactive, uploaded_by_user_id: user.id,
        status: teacherRequest ? 'pending_approval' : 'needs_revision'
      } }),
      update() { writes++; return this },
      maybeSingle: async () => ({ data: conflict ? null : { id: 'clip' } })
    }
  }
  const resolveProfile = session.rpc
  session.rpc = async name => {
    if (name === "get_work_profile") return resolveProfile(name)
    writes++
    return { error: forbidden ? { code: '42501', message: 'private' } : null }
  }
  const { PATCH } = load('app/api/videos/[id]/route.ts', {
    ...imports(session), '@/lib/hashtags': {}, '@/lib/video-retention': {},
    '@/lib/media-cleanup': { processMediaCleanupJobs: async () => { cleanups++ } }
  })
  return async () => {
    const body = teacherRequest
      ? { action: 'request_revision', rejection_comment: 'Cal revisar el text' }
      : { action: 'submit_revision', ...(forbidden ? { vimeo_id: '222' } : {}) }
    const response = await PATCH({ json: async () => body }, { params: { id: 'clip' } })
    return { response, filters, writes, cleanups }
  }
}

test('La moderació no escriu sobre vídeo inactiu ni continua quan la fila ha canviat', async () => {
  for (const teacherRequest of [false, true]) {
    const inactive = await moderationFixture({ inactive: true, teacherRequest })()
    assert.equal(inactive.response.status, 409)
    assert.equal(inactive.writes, 0)
    const race = await moderationFixture({ conflict: true, teacherRequest })()
    assert.equal(race.response.status, 409)
    assert.equal(race.cleanups, 0)
    assert.equal(race.filters.status, teacherRequest ? 'pending_approval' : 'needs_revision')
    assert.equal(race.filters.is_active, true)
    assert.equal(race.filters.center_id, teacher.center_id)
    if (!teacherRequest) assert.equal(race.filters.uploaded_by_user_id, user.id)
    const allowed = await moderationFixture({ teacherRequest })()
    assert.equal(allowed.response.status, 200)
    assert.equal(allowed.writes, 1)
  }
})

test('Un rebuig de la RPC atura la revisió sense exposar l’error intern', async () => {
  const { response, cleanups } = await moderationFixture({ forbidden: true })()
  assert.equal(response.status, 403)
  assert.doesNotMatch(response.body.error, /private/)
  assert.equal(cleanups, 0)
})

test('La baixa requereix el permís de la RPC i no confon captures i confirmació de Vimeo', async () => {
  for (const mode of ['denied', 'accepted', 'pending', 'catalogue']) {
    const session = client(teacher)
    const resolve = session.rpc
    session.rpc = async name => name === 'get_work_profile' ? resolve(name)
      : { error: mode === 'denied' ? { message: 'Sense permisos' } : null }
    session.from = () => ({select(){return this},eq(){return this},maybeSingle:async()=>({data:{vimeo_id:'123'}})})
    const jobs = []
    const { DELETE } = load('app/api/videos/[id]/route.ts', {
      ...imports(session), '@/lib/hashtags': {}, '@/lib/video-retention': {},
      '@/lib/media-cleanup': { processMediaCleanupJobs: async options => {
        jobs.push([options.videoId, options.vimeoId])
        return { completed: 1, pending: mode === 'pending' ? 1 : 0, vimeoAccepted: mode === 'accepted' }
      } }
    })
    const response = await DELETE({}, { params: { id: 'clip' } })
    assert.deepEqual(jobs, mode === 'denied' ? [] : [['clip','123']])
    assert.equal(response.status, mode === 'denied' ? 403 : 200)
    assert.equal(response.body.vimeo_accepted === true, mode === 'accepted')
    assert.equal(/Vimeo ha acceptat/.test(response.body.message), mode === 'accepted')
  }
})

async function cleanupFixture(type, resource, lookup = { data: [] }) {
  const calls = []
  const filters = []
  const updates = []
  const job = { id: 'job', video_id: 'clip', attempts: 0, resource_type: type, resource_identifier: resource }
  const admin = {
    from(table) {
      if (table === 'videos') return {
        select() { return this },
        eq(key, value) { filters.push([key, value]); return this },
        contains(key, value) { filters.push([key, value]); return this },
        limit: async () => lookup
      }
      assert.equal(table, 'media_cleanup_jobs')
      return {
        select() { return this }, lte() { return this }, order() { return this },
        eq() { return this }, limit: async () => ({ data: [job] }),
        update(values) { updates.push(values); return this },
        count: 1
      }
    },
    storage: { from: () => ({
      getPublicUrl: path => ({ data: { publicUrl: 'https://storage.test/' + path } }),
      remove: async paths => { calls.push(...paths); return {} }
    }) }
  }
  const { processMediaCleanupJobs } = load('lib/media-cleanup.ts', {
    '@supabase/supabase-js': { createClient: () => admin },
    '@/lib/vimeo/deletion': { vimeoDeletionEnabled: () => false }
  }, { NEXT_PUBLIC_SUPABASE_URL: 'https://example.test', SUPABASE_SERVICE_ROLE_KEY: 'test' })
  await processMediaCleanupJobs()
  return { calls, filters, updates }
}

test('La cua conserva els recursos referenciats i s’atura si no pot comprovar-los', async () => {
  for (const [type, resource] of [['announcement_frame', 'clip/batch/frame_0.jpg']]) {
    for (const result of [{ data: [{ id: 'another' }] }, { data: [], error: {} }, { data: null }]) {
      const { calls, updates } = await cleanupFixture(type, resource, result)
      assert.deepEqual(calls, [])
      assert.equal(updates[0].attempts, 1)
    }
    const { calls, filters, updates } = await cleanupFixture(type, resource)
    assert.deepEqual(calls, [resource])
    assert.equal(updates[0].status, 'completed')
    assert.deepEqual(filters[0], ['frames_urls', JSON.stringify(['https://storage.test/' + resource])])
  }
})

test('Amb la baixa desactivada no es modifica cap feina aliena a les captures', async () => {
  for (const type of ['vimeo_video', 'unknown']) {
    const { calls, updates } = await cleanupFixture(type, '111')
    assert.deepEqual(calls, [])
    assert.deepEqual(updates, [])
  }
})

test('La cua rebutja rutes alienes o ambigües', async () => {
  for (const [type, resource] of [
    ...['other/frame.jpg', 'clip/../a.jpg', 'clip//a.jpg', 'clip/a%2Fb.jpg', 'clip/a.txt']
      .map(path => ['announcement_frame', path])
  ]) {
    const { calls, updates } = await cleanupFixture(type, resource)
    assert.deepEqual(calls, [])
    assert.equal(updates[0].attempts, 1)
  }
})

test('Supervisió només és accessible a administradors globals actius i exclou l’històric', async () => {
  for (const [profile, expected] of [
    [teacher, 403], [{ ...teacher, role: 'editor_alumne' }, 403], [{ ...teacher, role: 'display' }, 403],
    [{ ...teacher, role: 'admin_global', is_active: false }, 403], [{ ...teacher, role: 'admin_global' }, 200]
  ]) {
    const states = []
    const admin = { from(table) {
      assert.equal(table, 'media_cleanup_jobs')
      return {
        select(col, options) { assert.equal(col, 'id'); assert.equal(options.head, true); return this },
        eq(key, value) { if (key === 'vimeo_state') states.push(value); return this },
        lt() { return this }, count: 1
      }
    } }
    const { GET } = load('app/api/admin/vimeo/route.ts', {
      ...imports(client(profile)), '@supabase/supabase-js': { createClient: () => admin },
      '@/lib/vimeo/credentials.mjs': { deletionCredentialPresent: async () => true }
    }, { VIMEO_DELETE_TOKEN: 'confidential', VIMEO_ACCESS_TOKEN: 'upload' })
    const response = await GET()
    assert.equal(response.status, expected)
    assert.doesNotMatch(JSON.stringify(response.body), /confidential|upload/)
    assert.deepEqual(states, expected === 200 ? ['ready', 'blocked', 'processing'] : [])
    if (expected === 200) assert.equal(response.body.review, 2)
  }
})

test('Autenticació nova, dotze caràcters tant als formularis com a Auth local', () => {
  const policy = load('lib/auth/password-policy.ts')
  assert.equal(policy.MIN_PASSWORD_LENGTH, 12)
  assert.equal(policy.isLongEnough('a'.repeat(11)), false)
  assert.equal(policy.isLongEnough('a'.repeat(12)), true)
  assert.equal(policy.isLongEnough('🌿'.repeat(6)), false)
  const config = fs.readFileSync('supabase/config.toml', 'utf8')
  assert.match(config, /^minimum_password_length = 12\s*$/m)
  assert.match(config, /^otp_expiry = 3600\s*$/m)
  assert.match(config, /^secure_password_change = true\s*$/m)
  assert.doesNotMatch(config, /^enable_signup = true/m)
})

test('El tancament de sessió comprova l’origen abans de contactar amb Auth i torna a /login', async () => {
  let count = 0
  const { POST } = load('app/auth/signout/route.ts', {
    '@/lib/auth/request-origin': origins,
    '@/utils/supabase/server': { createClient: async () => ({
      auth: { getUser: async () => ({ data: { user } }), signOut: async () => count++ },
      rpc: async (name, args) => {
        if (name === 'get_work_profile') return { data: { mode: { id: 'temporary' } } }
        assert.equal(name, 'switch_center')
        assert.equal(args.p_expected, 'temporary')
        assert.equal(args.p_center, null)
        return { error: null }
      }
    }) },
    'next/server': { NextResponse: { ...next.NextResponse,
      redirect: (url, opts) => ({ url, ...opts, cookies: { set() {} } }) } }
  })
  const post = headers => POST(new Request('https://app.example/auth/signout', { method: 'POST', headers }))
  assert.equal((await post({ origin: 'https://extern.example' })).status, 403)
  assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal(count, 0)
  const response = await post({ origin: 'https://app.example', referer: 'https://extern.example' })
  assert.equal(count, 1)
  assert.equal(response.status, 303)
  assert.equal(response.url.href, 'https://app.example/login')
})

test('La confirmació conserva els paràmetres i la recuperació porta sempre al formulari', async () => {
  const { GET } = load('app/auth/callback/route.ts', {
    '@/lib/auth/request-origin': origins,
    '@/lib/auth/activate': load('lib/auth/activate.ts'),
    'next/headers': { cookies: async () => ({}) },
    'next/server': { NextResponse: { redirect: url => new URL(url) } },
    '@supabase/ssr': { createServerClient: () => ({ auth: { verifyOtp: async () => ({ error: null }) } }) }
  })
  const url = new URL('https://app.example/auth/callback')
  url.searchParams.set('token_hash', 'prova&tipus=altre')
  url.searchParams.set('type', 'invite')
  const confirm = await GET(new Request(url))
  assert.equal(confirm.pathname, '/auth/confirm')
  assert.equal(confirm.searchParams.get('token_hash'), 'prova&tipus=altre')
  assert.equal(confirm.searchParams.size, 2)
  url.searchParams.set('type', 'recovery')
  url.searchParams.set('next', 'https://extern.example')
  assert.equal((await GET(new Request(url))).href, 'https://app.example/reset-password/confirm')
})

test('Les rutes RSS autoritzen abans de llegir, només reintenten l’adreça desada i amaguen detalls', async () => {
  const url = 'https://nou.example/rss'
  const saved = 'http://antic.example/rss'
  const reads = []
  class FeedError extends Error {}
  const session = client(teacher)
  const original = session.from.bind(session)
  session.from = table => table === 'users' ? original(table) : {
    select() { return this }, eq() { return this }, update() { return this },
    single: async () => ({ data: { id: 'a', url: saved, center_id: teacher.center_id } })
  }
  const modules = {
    ...imports(session),
    '@supabase/supabase-js': { createClient: () => session },
    '@/lib/rss/extract-image': {},
    '@/lib/rss/read-public-feed': { FeedError, readPublicFeed: async (target, options) => {
      reads.push([target, options?.stored === true])
      throw Error('detall reservat')
    } }
  }
  const request = { json: async () => ({ name: 'Canal', url }) }
  const params = { params: Promise.resolve({ id: 'a' }) }
  for (const [file, method] of [['validate/', 'POST'], ['', 'POST'], ['[id]/', 'PATCH'], ['[id]/retry/', 'POST']]) {
    const route = 'app/api/rss/' + file + 'route.ts'
    const forbidden = load(route, { ...modules, '@/utils/supabase/server': {
      createClient: async () => client({ ...teacher, role: 'editor_alumne' })
    } })
    assert.equal((await forbidden[method](request, params)).status, 403)
    const result = await load(route, modules)[method](request, params)
    assert.equal(result.status, 400)
    assert.doesNotMatch(JSON.stringify(result.body), /detall reservat/)
  }
  assert.deepEqual(reads, [[url, false], [url, false], [url, false], [saved, true]])
  // No executar les tasques de caducitat ni neteja del cron.
  const cron = fs.readFileSync('app/api/cron/fetch-rss/route.ts', 'utf8')
  assert.match(cron, /readPublicFeed\(feed\.url, \{ stored: true \}\)/)
  assert.doesNotMatch(cron, /parseURL/)
})

test('Els àlies locals només es conserven al mateix port i en local', () => {
  const origin = (url, host) => origins.authOrigin(new Request(url, { headers: { host } }))
  assert.equal(origin('http://localhost:3000', '127.0.0.1:3000'), 'http://127.0.0.1:3000')
  assert.equal(origin('http://localhost:3000', '127.0.0.1:3001'), 'http://localhost:3000')
  assert.equal(origin('https://app.example', '127.0.0.1'), 'https://app.example')
  assert.equal(origin('http://localhost:3000', 'extern.example'), 'http://localhost:3000')
})
