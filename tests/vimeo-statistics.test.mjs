import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, imports = {}, env = {}, fetch) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  compileFunction(outputText, ['exports','require','process','fetch'])(exports, name => {
    assert.ok(name in imports, name)
    return imports[name]
  }, {env}, fetch)
  return exports
}

function reader(change = () => {}) {
  const owner = { uri:'/users/7' }
  const get = async (url,options) => {
    const endpoint = new URL(url)
    assert.equal(endpoint.origin,'https://api.vimeo.com')
    assert.equal(options.method,'GET')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer test')
    if (endpoint.pathname === '/me') return Response.json(owner)
    assert.equal(endpoint.pathname,'/me/videos')
    const page = Number(endpoint.searchParams.get('page'))
    const data = Array.from({length:page===1?100:2},(_,i) => ({
      uri:'/videos/'+((page-1)*100+i+1), stats:{plays:i}, user:owner
    }))
    if (page===2) data[1].user={uri:'/users/9'}
    const response = {page,per_page:100,total:102,data}
    change(response)
    return Response.json(response)
  }
  return load('lib/vimeo/statistics.ts',{}, {},get).readVimeoPlays
}

test('Importa totes les pàgines pròpies i distingeix zero d’un comptador absent',async()=>{
  const counts = await reader()('test')
  assert.equal(Object.keys(counts).length,101)
  assert.equal(counts['101'],0)
  assert.equal(counts['100'],99)
  assert.equal(counts['102'],undefined)
})

test('Descarta lots incomplets, duplicats o amb valors invàlids',async()=>{
  for (const change of [
    b => b.data.pop(),
    b => {b.data[0].stats.plays=null},
    b => {b.data[0].stats.plays=-1},
    b => {b.data[0].uri='/videos/1'},
    b => {b.total++},
  ]) await assert.rejects(reader(b=>{ if (b.page===2) change(b) })('test'))
})

test('El cron exigeix un secret configurat i desa un únic lot validat',async()=>{
  const calls=[]
  const env = { VIMEO_ACCESS_TOKEN:'test', NEXT_PUBLIC_SUPABASE_URL:'url', SUPABASE_SERVICE_ROLE_KEY:'key' }
  const { GET } = load('app/api/cron/vimeo-statistics/route.ts',{
    'next/server':{NextResponse:Response},
    '@supabase/supabase-js':{createClient:()=>({rpc:async(name,args)=>{
      calls.push({name,args})
      return {data:{videos:1,plays:102}}
    }})},
    '@/lib/vimeo/statistics':{readVimeoPlays:async token=>{
      if (token!=='test') throw Error('private')
      return {123:102}
    }}
  },env)
  const request = new Request('https://example.test',{headers:{authorization:'Bearer cron'}})
  assert.equal((await GET(request)).status,401)
  env.CRON_SECRET='cron'
  assert.equal((await GET(new Request(request.url))).status,401)
  assert.equal(calls.length,0)
  assert.equal((await GET(request)).status,200)
  assert.deepEqual(calls,[{name:'save_vimeo_statistics',args:{p_plays:{123:102}}}])
  env.VIMEO_ACCESS_TOKEN='other'
  const error = await GET(request)
  assert.equal(error.status,502)
  assert.doesNotMatch(await error.text(),/private/)
  assert.equal(calls.length,1)
})

test('El rànquing de Vimeo ignora el període i no se suma als passis ni a les reproduccions manuals',()=>{
  const {statistics} = load('lib/statistics.ts')
  const data = {
    today:'2026-12-23',
    centers:['A','B','C'].map(id=>({id,name:id,zone:'Nord',shared:0})),
    days:[{id:'A',day:'2026-10-10',manual:9,screen:800,videos:3}],
    library:{centers:[{id:'B',plays:12,viewed:3,videos:4},{id:'A',plays:0,viewed:0,videos:1}]}
  }
  for(const period of [4,12,'course']){
    const report=statistics(data,period,'vimeo')
    assert.equal(report.vimeo,12)
    assert.equal(report.viewed,3)
    assert.equal(report.matched,5)
    assert.equal(report.manual,period===4?0:9)
    assert.equal(report.ranked[0].id,'B')
    assert.equal(report.ranked[2].matched,0)
  }
  assert.equal(statistics(data,12,'manual').ranked[0].id,'A')
})
