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

async function complete(bytes, mime, kind = 'cover') {
  const removed = []
  const updates = []
  const pending = {
    id: 'test', sequence_id: 'seq', storage_path: 'nova', previous_storage_path: kind === 'cover' ? 'antiga' : null,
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
      getZoomSession: () => ({ user: {}, profile: { is_active: true, role: 'admin_global' }, supabase }),
      createZoomAdminClient: () => ({ storage })
    },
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
  assert.deepEqual(rejected.removed, ['nova'])
  assert.deepEqual(rejected.updates, [])
  const material = await complete(png, 'image/png', 'material')
  assert.equal(material.status, 200)
  assert.equal(material.updates[0].table, 'zoom_materials')
})
