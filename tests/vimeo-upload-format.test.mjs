import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const source = readFileSync('lib/vimeo/upload-format.ts', 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const exports = {}
compileFunction(outputText, ['exports'])(exports)
const { uploadMediaType, videoFileAccept } = exports
const avi = 'RIFF\x10\0\0\0AVI LIST\x04\0\0\0hdrl'

test('El selector i la validació admeten els tipus AVI de Windows i altres navegadors', async () => {
  const accept = videoFileAccept.split(',')
  assert.ok(accept.includes('.avi'))
  for (const type of ['video/avi', 'video/x-msvideo', 'video/msvideo', '', 'application/octet-stream']) {
    if (type.startsWith('video/')) assert.ok(accept.includes(type))
    else assert.ok(!accept.includes(type))
    const file = new File([avi], 'Vídeo.AVI', { type })
    assert.equal(await uploadMediaType(file), 'video/x-msvideo')
  }
})

test('Un nom AVI o un tipus MIME AVI no són suficients sense capçalera RIFF AVI', async () => {
  for (const contents of ['', 'RIFF', avi.slice(0, 12), avi.replace('AVI ', 'WAVE'),
    avi.replace('AVI ', 'WEBP'), avi.replace('RIFF', 'DATA'), 'un altre fitxer']) {
    assert.equal(await uploadMediaType(new File([contents], 'fals.avi', {type:'video/avi'})), null)
  }
  for (const [name, type] of [['altre.bin', ''], ['altre.bin', 'application/octet-stream'],
    ['altre.avi', 'text/plain'], ['altre.avi', 'video/mp4'], ['altre.avi.exe', '']]) {
    assert.equal(await uploadMediaType(new File([avi], name, {type})), null)
  }
})

test('La validació AVI només llegeix els primers dotze bytes', async () => {
  const file = new File([avi], 'prova.avi', {type:'video/avi'})
  const slice = file.slice.bind(file)
  file.slice = (start, end) => {
    assert.deepEqual([start, end], [0, 12])
    return slice(start, end)
  }
  assert.equal(await uploadMediaType(file), 'video/x-msvideo')
})

test('Es mantenen els quatre formats anteriors i es rebutgen els tipus aliens', async () => {
  for (const [ext, type] of [['mp4','video/mp4'], ['mov','video/quicktime'],
    ['mkv','video/x-matroska'], ['webm','video/webm']]) {
    assert.ok(videoFileAccept.split(',').includes(type))
    assert.equal(await uploadMediaType(new File(['video'], 'curt.' + ext, {type})), type)
  }
  assert.equal(await uploadMediaType(new File(['doc'], 'text.pdf', {type:'application/pdf'})), null)
})
