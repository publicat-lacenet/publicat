import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { NextResponse } from 'next/server.js'

const require = createRequire(import.meta.url)
function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(), 'publicat-resources-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const env = { LOCALAPPDATA: temp, NODE_ENV: 'development' }
  const modules = { 'next/server': { NextResponse } }
  const backend = {}
  modules['@supabase/supabase-js'] = {createClient: () => backend}
  function load(file) {
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    const exports = {}
    compileFunction(outputText, ['exports','require','process','fetch'])(exports,
      name => modules[name] || require(name), { env }, async url => backend.fetch ? backend.fetch(url) : new Response(null,{status:404}))
    return exports
  }
  let profile = { role:'admin_global', center_id: 'center', is_active: true }
  modules['@/utils/supabase/server'] = { createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: profile.role ? { id: 'user' } : null } }) },
    rpc: () => ({ data: profile.is_active ? { ...profile, actor_id: 'user' } : null }),
    from: () => ({ select() { return this }, eq() { return this }, single: async () => ({data:profile}) })
  }) }
  modules['@/utils/supabase/active-profile'] = load('utils/supabase/active-profile.ts')
  modules['@/lib/tutorials'] = load('lib/tutorials.ts')
  const model = modules['./model'] = load('lib/resources/model.ts')
  modules['./storage'] = load('lib/resources/storage.ts')
  modules['./cloud'] = load('lib/resources/cloud.ts')
  const content = modules['./content'] = load('lib/resources/content.ts')
  const { handle } = load('lib/resources/api.ts')
  const send = async (method='GET', values, revision=0, id, range) => {
    const headers = { host: 'localhost', origin: 'http://localhost', 'x-library-revision': String(revision) }
    const form = new FormData()
    if (values) for (const [k,v] of Object.entries(values)) form.set(k,v)
    if (range) headers.range = range
    const req = new Request('http://localhost/api/recursos?part=file', {method,headers,body:values ? form : undefined})
    if (values) req.headers.set('content-length', String((await req.clone().arrayBuffer()).byteLength))
    return handle(req, ['categories','uploads'].includes(id) ? undefined : id, id === 'categories', id === 'uploads')
  }
  return { send, env, model, content, backend, files: () => readdirSync(join(temp,'Publicat-Lacenet','Recursos-local')),
    act: (role, active = true) => { profile = { role, center_id:'c',is_active:active } } }
}

const fields = {title:'Títol',description:'Descripció',category:'cat-2',published:'on',mode:'link',url:'https://example.org/'}

test('Biblioteca compartida, tiquets, permisos, validació del fitxer i accés temporal', async t => {
  const {send,act,env,backend} = fixture(t)
  Object.assign(env,{NODE_ENV:'production',VERCEL_ENV:'production',SUPABASE_SERVICE_ROLE_KEY:'fake'})
  let ticket
  let snapshot = {categories:[{id:'cat-2',name:'Proves',active:true}],resources:[],revision:0}
  backend.rpc = async (name, args) => {
    assert.equal(args.p_actor,'user')
    if (name === 'resource_library_read') return {data:structuredClone(snapshot)}
    assert.equal(name,'resource_library_write')
    assert.equal(args.p_item.file.key,ticket.path)
    snapshot = {...snapshot,resources:[args.p_item],revision:1}
    return {data:1}
  }
  backend.from = () => ({
    insert(value) {ticket=value; return {}},
    select(){return this},eq(){return this},gt(){return this},in(){return this},lt(){return this},
    limit(){return {data:[]}}, maybeSingle(){return {data:ticket}}
  })
  backend.storage = {from(bucket) {
    assert.equal(bucket,'resources')
    return {
      createSignedUploadUrl:path=>({data:{token:path}}),
      createSignedUrl:path=>({data:{signedUrl:'https://example.org/'+path}})
    }
  }}
  const upload = {name:'doc.pdf',kind:'file',bytes:'6'}
  act('editor_profe')
  assert.equal((await send('POST',upload,0,'uploads')).status,403)
  act('admin_global')
  assert.equal((await send('POST',{...upload,bytes:52428801},0,'uploads')).status,400)
  const signed = await (await send('POST',upload,0,'uploads')).json()
  assert.equal(signed.path,ticket.path)
  const form = {...fields, mode:'file',filePath:signed.path,teachers:'on'}
  assert.equal((await send('POST',form)).status,400)
  backend.fetch = () => new Response('%PDF-1',{status:206,headers:{'content-type':'application/pdf','content-range':'bytes 0-5/6'}})
  const result = await (await send('POST',form)).json()
  assert.equal(result.shared,true)
  assert.equal(result.resources[0].filename,'doc.pdf')
  const id = result.resources[0].id
  act('editor_alumne')
  assert.equal((await send('GET',undefined,0,id)).status,404)
  act('editor_profe')
  assert.equal((await send('GET',undefined,0,id)).status,307)
})

test('Cal un perfil actiu i només administració escriu. Producció queda aïllada de les proves', async t => {
  const {send,act,env} = fixture(t)
  for (const [role,status] of [[null,401],['display',403],['editor_alumne',200],['editor_profe',200]]) {
    act(role)
    const result = await send()
    assert.equal(result.status,status)
    if (status === 200) {
      const {resources} = await result.json()
      assert.deepEqual(resources.map(r => r.tutorial), role === 'editor_profe' ? ['llistes', 'visor', 'contingut'] : [])
    }
    assert.equal((await send('POST',fields)).status, role ? 403 : 401)
    assert.equal((await send('POST',{ name:'Test' },0,'categories')).status,role ? 403 : 401)
  }
  act('admin_global',false)
  assert.equal((await send()).status,403)
  act('admin_global')
  env.NODE_ENV = 'production'
  assert.equal((await send()).status,404)
})

test('Fitxers privats, lectura parcial, revisió simultània, ocultació i baixa', async t => {
  const {send,act,files} = fixture(t)
  const file = new File(['ID3abcdefghij'],'àudio.mp3')
  const response = await send('POST',{ ...fields,mode:'file',file,teachers:'on' })
  assert.equal(response.status,200)
  const {resources} = await response.json()
  const uploaded = resources.find(r => r.filename === file.name)
  const id = uploaded.id
  assert.equal(uploaded.file,undefined)
  assert.equal((await send('POST',{...fields,mode:'file',file},0)).status,409)
  assert.equal(files().length,2)
  act('editor_alumne')
  assert.equal((await send('GET',undefined,0,id)).status,404)
  act('editor_profe')
  const audio = await send('GET',undefined,0,id,'bytes=3-5')
  assert.equal(audio.status,206)
  assert.equal(await audio.text(),'abc')
  assert.equal((await send('GET',undefined,0,id,'bytes=100-')).status,416)
  act('admin_global')
  assert.equal((await send('PATCH',{...fields,mode:'file'},1,id)).status,200)
  act('editor_alumne')
  assert.equal((await (await send('GET',undefined,0,id)).text()),'ID3abcdefghij')
  act('admin_global')
  assert.equal((await send('DELETE',{},2,id)).status,200)
  assert.equal(files().length,1)
})

test('Categories ordenades, noms únics, recursos ocults i eliminació protegida', async t => {
  const {send,act} = fixture(t)
  const cat = (method,form,rev) => send(method,form,rev,'categories')
  assert.equal((await cat('POST',{name:'altres'},0)).status,400)
  const created = await (await cat('POST',{name:'Escola'},0)).json()
  const id = created.categories.at(-1).id
  const reordered = await (await cat('PATCH',{id,direction:'up'},1)).json()
  assert.equal(reordered.categories.at(-2).name,'Escola')
  assert.equal((await cat('DELETE',{id},2)).status,200)
  assert.equal((await cat('DELETE',{id:'cat-0'},3)).status,409)
  assert.equal((await cat('PATCH',{id:'cat-0',name:'Guies'},3)).status,200)
  act('editor_profe')
  assert.equal((await (await send()).json()).resources.length,0)
})

test('Tipus de fitxer, URL de vídeo i cerca sense accents', async t => {
  const {send,content,model} = fixture(t)
  assert.equal((await send('POST',{...fields,url:'javascript:alert(1)'})).status,400)
  assert.equal((await send('POST',{...fields,mode:'file',file:new File(['test'],'test.png')})).status,400)
  assert.equal((await send('POST',{...fields,mode:'video',url:'https://example.org/video'})).status,400)
  assert.equal((await content.remoteSource('https://vimeo.com/12345/abcdef',true)).player,'https://player.vimeo.com/video/12345?h=abcdef')
  assert.equal((await content.remoteSource('https://youtu.be/0123456789A',true)).format,'video')
  const result = await (await send('POST',fields)).json()
  assert.equal(model.filterResources(result.resources,'descripcio','cat-2','link','alpha').length,1)
  assert.equal(model.filterResources(result.resources,'','cat-2','video','alpha').length,0)
})
