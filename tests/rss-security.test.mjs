// Cap DNS ni connexió real. Només el parser i les primitives locals de Node són reals.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import * as net from 'node:net'
import { Readable } from 'node:stream'
import test from 'node:test'
import vm from 'node:vm'
import Parser from 'rss-parser'
import ts from 'typescript'

const { outputText } = ts.transpileModule(fs.readFileSync('lib/rss/read-public-feed.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
})
const url = 'https://canal.example/rss'
const rss = '<rss version="2.0"><channel><title>Canal</title><item><title>Notícia</title></item></channel></rss>'
const publicIP = '93.184.216.34'
const answers = (...ips) => ips.map(address => ({ address, family: net.isIP(address) }))

function harness({ dns = () => answers(publicIP), replies = [{}], immediateTimeout = false } = {}) {
  const calls = []
  const lookups = []
  function get(target, options, done) {
    const reply = replies[calls.length]
    const stream = Readable.from((reply.chunks ?? [rss]).map(chunk => Buffer.from(chunk)))
    stream.statusCode = reply.status ?? 200
    stream.headers = reply.headers ?? {}
    options.lookup(target.hostname, {}, (_, address, family) => {
      calls.push({ address, family, host: target.hostname, agent: options.agent, stream })
    })
    done(stream)
    return new EventEmitter()
  }
  const modules = {
    'node:net': net,
    'node:http': { get },
    'node:https': { get },
    'node:dns/promises': { lookup: async host => { lookups.push(host); return dns(host) } },
    'rss-parser': { default: Parser }
  }
  const exports = {}
  vm.runInNewContext(outputText, {
    exports, URL, Buffer, AbortController, clearTimeout,
    setTimeout: immediateTimeout ? fn => setTimeout(fn, 1) : setTimeout,
    require(key) { if (!modules[key]) throw Error(key); return modules[key] }
  })
  return { read: exports.readPublicFeed, calls, lookups }
}

test('RSS i Atom públics, IP fixada i nom TLS original a cada salt', async () => {
  const { read, calls, lookups } = harness({
    dns: host => host === 'canal.example' ? answers(publicIP) : answers('2606:4700:4700::1111'),
    replies: [{ status: 301, headers: { location: 'https://nou.example/feed' } }, {}]
  })
  assert.equal((await read(url)).items[0].title, 'Notícia')
  assert.deepEqual(lookups, ['canal.example', 'nou.example'])
  assert.deepEqual(calls.map(c => [c.host, c.address, c.family, c.agent]), [
    ['canal.example', publicIP, 4, false], ['nou.example', '2606:4700:4700::1111', 6, false]
  ])
  assert.ok(calls.every(c => c.stream.destroyed))
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Diari</title><entry><title>Avui</title></entry></feed>'
  assert.equal((await harness({ replies: [{ chunks: [atom] }] }).read(url)).items[0].title, 'Avui')
})

test('Només HTTPS per a adreces noves, sense IP literal, credencials o ports especials', async () => {
  const { read, calls, lookups } = harness()
  for (const address of [null, {}, 'file:///canal', 'http://canal.example/rss', 'https://localhost/',
    'https://127.0.0.1/', 'https://[::1]/', 'https://nom@canal.example/', url + '#x',
    'https://canal.example:8443/rss', 'https://servei.internal/']) {
    await assert.rejects(read(address), { code: 'INVALID_URL' })
  }
  assert.equal(lookups.length, 0)
  assert.equal(calls.length, 0)
  assert.equal((await read('http://canal.example/rss', { stored: true })).title, 'Canal')
})

test('Una sola resposta DNS no pública impedeix tota connexió, també en reintents', async () => {
  for (const ip of ['10.0.0.1', '169.254.1.2', '127.0.0.1', '172.20.0.1', '192.168.1.1',
    '100.64.0.1', '::1', '::ffff:10.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2002::1']) {
    const h = harness({ dns: () => answers(publicIP, ip) })
    await assert.rejects(h.read(url, { stored: true }), { code: 'INVALID_URL' })
    assert.equal(h.calls.length, 0)
  }
})

test('Cada redirecció revalida DNS, protocol i nombre de salts', async () => {
  const redirect = { status: 302, headers: { location: '/segon' } }
  let n = 0
  const h = harness({ replies: [redirect], dns: () => answers(n++ ? '192.168.0.1' : publicIP) })
  await assert.rejects(h.read(url), { code: 'INVALID_URL' })
  assert.equal(h.calls.length, 1)
  const loop = harness({ replies: Array(4).fill(redirect) })
  await assert.rejects(loop.read(url), { code: 'INVALID_URL' })
  assert.equal(loop.calls.length, 4)
  const downgrade = harness({ replies: [{ status: 307, headers: { location: 'http://nou.example' } }] })
  await assert.rejects(downgrade.read(url, { stored: true }), { code: 'INVALID_URL' })
})

test('Límit anunciat i real, compressió, XML invàlid i declaracions externes', async () => {
  for (const [reply, code] of [
    [{ headers: { 'content-length': '2097153' } }, 'TOO_LARGE'],
    [{ chunks: [Buffer.alloc(2097152), 'a'] }, 'TOO_LARGE'],
    [{ headers: { 'content-encoding': 'gzip' } }, 'NOT_FOUND'],
    [{ chunks: ['<!DOCTYPE rss>', rss] }, 'INVALID_FORMAT'],
    [{ chunks: ['<html>'] }, 'INVALID_FORMAT']
  ]) {
    const h = harness({ replies: [reply] })
    await assert.rejects(h.read(url), { code })
    assert.equal(h.calls[0].stream.destroyed, true)
  }
})

test('El termini inclou DNS i els errors no revelen informació de xarxa', async () => {
  let finish
  const h = harness({ dns: () => new Promise(resolve => { finish = resolve }), immediateTimeout: true })
  await assert.rejects(h.read(url), { code: 'TIMEOUT' })
  finish(answers(publicIP))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.calls.length, 0)
  const broken = harness({ dns: () => { throw Error('detall reservat') } })
  await assert.rejects(broken.read(url), e => e.code === 'UNAVAILABLE' && !e.message.includes('reservat'))
})
