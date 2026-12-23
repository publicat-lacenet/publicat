import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  compileFunction(outputText, ['exports', 'require'])(exports, name => {
    assert.ok(name in imports, name)
    return imports[name]
  })
  return exports
}
const { statistics } = load('lib/statistics.ts')
const centers = ['A','B','C'].map(id => ({ id, name:id, shared:0, reused:0, zone:'Sud' }))
const day = (id,day,videos,manual=0,screen=0) => ({id,day,videos,manual,screen,estimated:false})
const data = { centers, today:'2027-01-05', days:[
  day('A','2026-12-28',2,1,100), day('A','2027-01-01',4),
  day('B','2027-01-03',1), day('B','2027-01-04',2), day('C','2027-01-05',0,8),
  day('A','2026-09-01',3), day('C','2026-08-31',25), day('C','2027-01-06',9)
] }

test('Tres rànquings independents, setmana de dilluns a diumenge i centres sense publicar', () => {
  const report = statistics(data,4,'videos')
  assert.equal(report.bins[0],'2026-12-14')
  assert.equal(report.active,2)
  assert.equal(report.total,9)
  assert.equal(report.ranked[0].name,'A')
  assert.equal(report.ranked[0].weeks,1)
  assert.equal(report.ranked[2].rank,null)
  assert.equal(report.zones[0].count,3)
  assert.equal(report.zones[0].active,2)
  assert.equal(statistics(data,12,'weeks').ranked[0].name,'B')
  const views = statistics(data,12,'manual')
  assert.equal(views.ranked[0].name,'C')
  assert.equal(views.manual,9)
  assert.equal(views.ranked[1].screen,100)
})

test('Curs de setembre a agost, setmanes parcials, empats i canvi d’hora', () => {
  assert.deepEqual(statistics(data,4,'manual').monthly,[3,0,0,2,7])
  const report = statistics(data,'course','weeks')
  assert.equal(report.total,12)
  assert.equal(report.bins[0],'2026-09-01')
  assert.deepEqual(report.ranked.map(r=>r.rank),[1,1,null])
  const august = statistics({...data,today:'2026-08-31'},'course','videos')
  assert.equal(august.monthly[11],25)
  assert.equal(august.monthly.length,12)
  const dst = statistics({...data,today:'2026-10-26'},4,'weeks')
  assert.deepEqual(dst.bins,['2026-10-05','2026-10-12','2026-10-19','2026-10-26'])
})

function endpoints(role, authenticated=true) {
  const calls = []
  const imports = {
    'next/server':{ NextResponse:{json:(body,options)=>({body,status:options?.status ?? 200})} },
    '@/lib/auth/request-origin':load('lib/auth/request-origin.ts'),
    '@/utils/supabase/active-profile':load('utils/supabase/active-profile.ts'),
    '@/utils/supabase/server':{ createClient:async()=>({
      auth:{getUser:async()=>({data:{user:authenticated?{id:'one'}:null}})},
      rpc:async(name,args)=>{
        if(name==='get_work_profile')return {data:{actor_id:'one',role,center_id:'a'}}
        calls.push({name,args})
        return {data:{}}
      }
    })}
  }
  return {calls,get:load('app/api/admin/statistics/route.ts',imports).GET,
    play:load('app/api/videos/play/route.ts',imports).POST}
}

test('Només admin_global efectiu pot consultar les estadístiques',async()=>{
  assert.equal((await endpoints(null,false).get()).status,401)
  for(const role of ['editor_profe','editor_alumne','display',null]){
    const f=endpoints(role)
    assert.equal((await f.get()).status,403)
    assert.equal(f.calls.length,0)
  }
  assert.equal((await endpoints('admin_global').get()).status,200)
})

test('L’API de reproducció valida origen, perfil i vídeo i ignora el centre indicat pel client',async()=>{
  const video='12345678-1234-1234-1234-123456789012'
  const req=(screen,origin='https://example.test',id=video)=>new Request('https://example.test/api/videos/play',{
    method:'POST',headers:{origin},body:JSON.stringify({video:id,screen,center_id:'altre'})
  })
  const f=endpoints('display')
  assert.equal((await f.play(req(false))).status,403)
  assert.equal((await f.play(req(true,'https://other.test'))).status,403)
  assert.equal((await f.play(req(true,undefined,'bad'))).status,400)
  assert.equal((await f.play(req(true))).status,200)
  assert.deepEqual(f.calls,[{name:'record_video_play',args:{p_video:video,p_screen:true}}])
  assert.equal((await endpoints(null,false).play(req(false))).status,401)
})

test('Una pausa no suma cap passi i el vídeo únic compta de nou quan torna a començar',()=>{
  const calls=[]
  const {useVideoPlay}=load('hooks/useVideoPlay.ts',{
    react:{useRef:current=>({current}),useCallback:f=>f},
    '@/utils/supabase/center-mode':{apiFetch:async(_,init)=>calls.push(JSON.parse(init.body))}
  })
  const player=useVideoPlay('a',true)
  player.onPlay()
  player.onPlay()
  for (const percent of [.2,.45,.97,0,.03,.1]) player.onTimeUpdate({percent})
  useVideoPlay(undefined,true).onPlay()
  assert.deepEqual(calls,[{video:'a',screen:true},{video:'a',screen:true}])
})
