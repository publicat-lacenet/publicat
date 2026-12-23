import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import fontkit from '@pdf-lib/fontkit'
import * as pdfLib from 'pdf-lib'
import * as zip from 'client-zip'
import ts from 'typescript'

function load(name, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(`lib/zoom/${name}.ts`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  // pdf-lib comprova instanceof Array i necessita el mateix context que el client.
  const run = compileFunction(outputText, ['exports', ...Object.keys(globals)])
  run(exports, ...Object.values(globals))
  return exports
}

const { validateSequencePayload } = load('validation')
const { zoomSections } = load('types')
const minimal = {
  title: 'Seqüència', summary: 'El col·legi', education_level: 'ambdos',
  publication_month: '2026-12', tag_ids: ['etiqueta']
}

test('ZOOM admet una fitxa mínima i manté els requisits de l’esborrany', () => {
  const sequence = validateSequencePayload(minimal)
  for (const key of ['subtitle', 'objectives_text', 'activities_text', 'recommendations_text']) {
    assert.equal(sequence[key], null)
  }
  assert.deepEqual(zoomSections(sequence), [{ title: 'Resum', content: minimal.summary }])
  for (const key of Object.keys(minimal)) {
    assert.throws(() => validateSequencePayload({ ...minimal, [key]: undefined }))
  }
  assert.throws(() => validateSequencePayload({ ...minimal, summary: '  ' }))
  assert.throws(() => validateSequencePayload({ ...minimal, tag_ids: [] }))
})

test('ZOOM ignora els camps retirats i només mostra els apartats amb contingut', () => {
  const legacy = { context_text: 'Context anterior', duration_text: '45 minuts' }
  const sequence = validateSequencePayload({
    ...minimal, ...legacy, objectives_text: '  ', activities_text: ' Debat ', recommendations_text: null
  })
  for (const key of Object.keys(legacy)) assert.ok(!(key in sequence))
  assert.equal(sequence.objectives_text, null)
  assert.equal(sequence.activities_text, 'Debat')
  assert.deepEqual(zoomSections({ ...sequence, ...legacy, recommendations_text: '   ' }), [
    { title: 'Resum', content: minimal.summary },
    { title: 'Desenvolupament i activitats', content: 'Debat' }
  ])
})

const modules = {
  '@pdf-lib/fontkit': { default: fontkit },
  'pdf-lib': pdfLib,
  'client-zip': zip,
  './types': load('types')
}

async function download(overrides = {}) {
  const sequence = {
    ...validateSequencePayload(minimal), ends_on: '2026-12-31',
    cover_storage_path: 'portada.png', cover_file_name: 'portada.png', cover_url: '/portada',
    zoom_materials: [{
      source_kind: 'file', title: 'Activitat', category: 'activity', position: 0,
      original_file_name: 'activitat.pdf', download_url: '/fitxer'
    }],
    ...overrides
  }
  const chunks = []
  const client = load('download-client', {
    require: name => modules[name],
    navigator: { userActivation: { isActive: true } },
    window: {
      async showSaveFilePicker({ suggestedName }) {
        assert.equal(suggestedName, 'obre-els-ulls-Sequencia.zip')
        return { createWritable: () => new WritableStream({ write: bytes => chunks.push(bytes) }) }
      }
    },
    async fetch(url) {
      if (url === '/api/zoom/test/download-manifest') return Response.json({ sequence })
      if (url === '/portada' || url === '/fitxer') return new Response('contingut' + url)
      assert.match(url, /^\/fonts\/[\w-]+\.woff$/)
      const bytes = readFileSync('public' + url)
      const font = fontkit.create(bytes)
      for (const char of 'PUBLI*CAT 0123456789 · Seqüència, Àngels, ús, Lluís, raïm i lliçó d’avui') {
        assert.ok(font.hasGlyphForCodePoint(char.codePointAt(0)), `Falta el caràcter ${char}`)
      }
      return new Response(bytes)
    }
  })
  await client.downloadZoomPackage('test')
  return Buffer.concat(chunks)
}

test('ZOOM empaqueta la fitxa amb font catalana, la portada i els adjunts', async () => {
  const bytes = await download()
  assert.equal(bytes.readUInt32LE(0), 0x04034b50)
  for (const entry of ['fitxa-obre-els-ulls.pdf', '%PDF-', '00-portada-portada.png', 'contingut/portada',
    '01-activitat.pdf', 'contingut/fitxer']) {
    assert.ok(bytes.includes(entry), entry)
  }
  assert.equal(bytes.readUInt32LE(bytes.length - 22), 0x06054b50)
  assert.equal(bytes.readUInt16LE(bytes.length - 12), 3)
})

test('ZOOM evita un ZIP incomplet si falten enllaços de descàrrega', async () => {
  await assert.rejects(download({ cover_url: null }), /portada no està disponible/)
  await assert.rejects(download({ zoom_materials: [{ source_kind: 'file' }] }), /fitxers pendents/)
})
