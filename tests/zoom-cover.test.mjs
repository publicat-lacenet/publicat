import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, imports = {}, fetch) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  compileFunction(outputText, ['exports', 'require', 'fetch'])(exports, name => imports[name], fetch)
  return exports
}

const validation = load('lib/zoom/validation.ts')
const images = load('lib/image-dimensions.ts')

test('ZOOM admet portades horitzontals, verticals i quadrades i comprova tots dos costats', () => {
  for (const [width, height] of [[800, 450], [450, 800], [800, 800], [1280, 720]]) {
    validation.validateCoverDimensions({ width, height })
  }
  for (const [width, height] of [[799, 450], [800, 449], [449, 800], [799, 799], [383, 292]]) {
    assert.throws(() => validation.validateCoverDimensions({ width, height }), new RegExp(`${width} × ${height}`))
  }
  assert.throws(() => validation.validateCoverDimensions(null), /llegir la imatge/)
})

test('ZOOM manté el límit de 5 MB i el format de la portada', () => {
  const input = { fileName: 'pau.png', mimeType: 'image/png', sizeBytes: 5 * 1024 * 1024 }
  validation.validateUpload('cover', input)
  assert.throws(() => validation.validateUpload('cover', { ...input, sizeBytes: input.sizeBytes + 1 }), /5 MB/)
  assert.throws(() => validation.validateUpload('cover', { ...input, mimeType: 'image/gif' }), /WebP/)
})

const cleanup = load('lib/zoom/cleanup.ts', { './validation': validation })
const seq = '00000000-0000-4000-8000-000000000101'
const fakePath = kind => seq + '/' + kind + '/' + seq + '-nova.png'
async function complete(bytes, mime, kind = 'cover', confirmed = true) {
  const removed = []
  const updates = []
  const pending = {
    id: 'test', sequence_id: seq, storage_path: fakePath(kind), previous_storage_path: kind === 'cover' ? 'antiga' : null,
    mime_type: mime, size_bytes: bytes.length, expires_at: '2099-01-01', upload_kind: kind,
    material_id: kind === 'cover' ? null : 'material',
  }
  const supabase = {
    from(table) {
      return {
        select() { return this }, is() { return this }, eq() { return this },
        single() { return { data: pending } }, delete() { return this },
        update(values) { updates.push({ table, values }); return this }
      }
    }
  }
  const storage = {
    from: () => ({
      createSignedUrl: () => ({ data: { signedUrl: 'https://example.test/imatge' } }),
      remove: paths => removed.push(...paths)
    })
  }
  const route = load('app/api/zoom/uploads/[id]/complete/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/zoom/server': {
      getZoomSession: () => ({ user: {id:'actor'}, profile: { is_active: true, role: 'admin_global' }, supabase }),
      createZoomAdminClient: () => ({
        storage,
        rpc(name, args) {
          if (name === 'claim_zoom_upload_cleanup') return { data: true }
          assert.equal(name, 'finalize_zoom_upload')
          assert.equal(args.p_actor, 'actor')
          assert.equal(args.p_expected.storage_path, pending.storage_path)
          updates.push(args.p_expected)
          return { data: confirmed }
        },
        from() {
          return {
            delete() { return this }, select() { return this }, eq() { return this },
            is() { return this }, not() { return this }, maybeSingle: () => ({data:{id:'test'}})
          }
        }
      })
    },
    '@/lib/zoom/cleanup': cleanup,
    '@/lib/zoom/validation': validation,
    '@/lib/image-dimensions': images
  }, async () => new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } }))
  const response = await route.POST(null, { params: Promise.resolve({ id: 'test' }) })
  return { status: response.status, body: await response.json(), removed, updates }
}

test('ZOOM comprova el fitxer rebut abans de substituir la portada i no limita les imatges adjuntes', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const rejected = await complete(png, 'image/png')
  assert.equal(rejected.status, 400)
  assert.match(rejected.body.error, /1 × 1 píxels/)
  assert.deepEqual(rejected.removed, [fakePath('cover')])
  assert.deepEqual(rejected.updates, [])
  const material = await complete(png, 'image/png', 'material')
  assert.equal(material.status, 200)
  assert.equal(material.updates[0].material_id, 'material')
  const conflict = await complete(png, 'image/png', 'material', false)
  assert.equal(conflict.status, 409)
  assert.deepEqual(conflict.removed, [])
})

test('ZOOM conserva fitxers vinculats, rutes alienes i reserves denegades', async () => {
  const item = {id:'test',storage_path:fakePath('cover'),sequence_id:seq,upload_kind:'cover',material_id:null}
  const denied = {rpc:async()=>({data:false})}
  assert.equal(await cleanup.discardUpload(denied, item, null),false)
  assert.equal(await cleanup.discardUpload({}, {...item,storage_path:'altre/fitxer.pdf'},null),false)
  for(const result of [{data:[{id:seq}]},{error:{code:'ERROR'}},{data:null},{data:[]}]){
    const admin={from:()=>({
      select(){return this},eq(){return this},is(){return this},limit:()=>result
    })}
    assert.equal(await cleanup.unreferenced(admin,item.storage_path),result.data?.length===0)
  }
})

test('L’arxivament ZOOM no activa la neteja destructiva per defecte', async () => {
  const admin={rpc:async name=>{assert.equal(name,'archive_expired_zoom_sequences');return {data:2}}}
  const result=await cleanup.processZoomLifecycle(admin)
  assert.equal(result.archived,2)
  assert.equal(result.abandoned_uploads,0)
  assert.equal(result.deleted_sequences,0)
})
