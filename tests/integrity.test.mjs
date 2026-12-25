import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, imports, env = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  compileFunction(outputText, ['exports', 'require', 'process'])(exports, name => {
    if (!(name in imports)) throw Error('Import no simulat ' + name)
    return imports[name]
  }, {env})
  return exports
}

const profile = {
  id: 'destinatari', role: 'editor_alumne', center_id: 'a', is_active: true,
  email: 'compte@example.test', onboarding_status: 'invited', last_invitation_sent_at: null
}

function example(options = {}) {
  const now = new Date().toISOString()
  const target = { ...profile, ...options.target }
  const account = { ...target, created_at:now, invited_at:now, ...options.auth }
  const calls = []
  let current = target.last_invitation_sent_at
  const admin = {
    rpc: async (name, args) => {
      assert.equal(name, 'invitation_email_available')
      assert.equal(args.p_email, target.email)
      return { data: !options.exists }
    },
    auth:{ admin:{
      getUserById: async () => ({ data: { user: account } }),
      inviteUserByEmail: async email => {
        calls.push(['invite',email])
        return { data:{ user:account }, error:options.failure }
      },
      deleteUser: () => { calls.push(['unexpected deletion']); throw Error() }
    }},
    from(table) {
      let update = null
      const conditions = {}
      return {
        select(){return this},
        eq(k,v){ conditions[k]=v;return this },
        is(k,v){ conditions[k]=v;return this },
        update(data){ update=data;return this },
        insert(data){ calls.push(['profile',data]);return this },
        single(){return options.insertFailure ? {error:{message:'confidencial'}} : {data:target}},
        async maybeSingle(){
          if(table==='centers')return {data:{id:'a'}}
          if(!update)return {data:target}
          if(options.saveError) return {error:{message:'confidencial'}}
          if(conditions.last_invitation_sent_at!==current) return {data:null}
          assert.equal(conditions.is_active,true)
          assert.equal(conditions.onboarding_status,'invited')
          assert.equal(conditions.id,profile.id)
          current=update.last_invitation_sent_at
          calls.push(['reservation'])
          return {data:{id:target.id}}
        }
      }
    }
  }
  const api=load('lib/auth/invitations.ts',{
    'next/server':{ NextResponse:Response },
    '@supabase/supabase-js':{ createClient:()=>admin }
  })
  return {calls, create:()=>api.inviteProfile(profile,'actor',false), resend:()=>api.resendInvitation(profile.id,'a')}
}

test('Alta amb reserva inicial i sense eliminar comptes en errors o respostes ambigües',async()=>{
  const ok=example()
  assert.equal((await ok.create()).status,201)
  assert.deepEqual(ok.calls.map(c=>c[0]),['invite','profile'])
  const row=ok.calls[1][1]
  assert.equal(row.created_by_user_id,'actor')
  assert.equal(row.invited_at,row.last_invitation_sent_at)
  for(const [options,status,events] of [
    [{exists:true},409,[]],
    [{auth:{created_at:'2020-01-01'}},502,['invite']],
    [{auth:{email:'diferent@example.test'}},502,['invite']],
    [{insertFailure:true},502,['invite','profile']],
  ]) {
    const trial=example(options)
    const result=await trial.create()
    assert.equal(result.status,status)
    assert.doesNotMatch(await result.text(),/confidencial/)
    assert.deepEqual(trial.calls.map(c=>c[0]),events)
  }
})

test('Un únic correu simulat en dos reenviaments simultanis',async()=>{
  const trial=example()
  const results=await Promise.all([trial.resend(),trial.resend()])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,429])
  assert.deepEqual(trial.calls.map(c=>c[0]),['reservation','invite'])
})

test('No es reenvia a perfils fora d’abast, activats, inactius o sense reserva confirmada',async()=>{
  for(const [options,status] of [
    [{target:{center_id:'b'}},404], [{target:{role:'admin_global'}},404],
    [{target:{is_active:false}},409], [{target:{onboarding_status:'active'}},409],
    [{target:{invited_at:new Date().toISOString()}},429],
    [{auth:{last_sign_in_at:'2026-12-01'}},409], [{auth:{email_confirmed_at:'2026-12-01'}},409],
    [{auth:{email:'unaltre@example.test'}},409], [{saveError:true},503],
  ]){
    const trial=example(options)
    assert.equal((await trial.resend()).status,status)
    assert.deepEqual(trial.calls,[])
  }
  const failed=example({failure:{message:'confidencial'}})
  const result=await failed.resend()
  assert.equal(result.status,502)
  assert.doesNotMatch(await result.text(),/confidencial/)
  assert.equal((await failed.resend()).status,429)
})

test('L’activació només crida la funció de sessió sense cap identificador',async()=>{
  const {activateOwnInvitation}=load('lib/auth/activate.ts',{})
  for(const reply of [{data:true},{data:false},{error:{}},null]){
    const calls=[]
    const ok=await activateOwnInvitation({rpc:async(...args)=>{calls.push(args);if(!reply)throw Error();return reply}})
    assert.deepEqual(calls,[['activate_own_invitation']])
    assert.equal(ok,reply?.data===true)
  }
})

test('Les operacions destructives del cron requereixen activació individual en una simulació sense xarxa',async()=>{
  for(const flags of [{},{CRON_ZOOM_CLEANUP_ENABLED:'true'},{CRON_VIDEO_EXPIRATION_ENABLED:'true'},{CRON_MEDIA_CLEANUP_ENABLED:'true'},
    {NODE_ENV:'production',VIMEO_DELETE_ENABLED:'true',CRON_ZOOM_CLEANUP_ENABLED:'true',CRON_VIDEO_EXPIRATION_ENABLED:'true',CRON_MEDIA_CLEANUP_ENABLED:'true'},
    {NODE_ENV:'production',CRON_ZOOM_CLEANUP_ENABLED:'true',CRON_VIDEO_EXPIRATION_ENABLED:'true',CRON_MEDIA_CLEANUP_ENABLED:'true'}]){
    const events=[]
    const db={
      from(table){assert.equal(table,'rss_feeds');return {select(){return this},eq(){return this},lt(){return {data:[]}}}},
      rpc(name){events.push(name);return {data:0}}
    }
    const {GET}=load('app/api/cron/fetch-rss/route.ts',{
      'next/server':{NextResponse:Response},'@supabase/supabase-js':{createClient:()=>db},
      '@/lib/rss/read-public-feed':{},'@/lib/rss/extract-image':{},
      '@/lib/video-expiration':load('lib/video-expiration.ts',{},flags),
      '@/lib/vimeo/deletion':{vimeoDeletionEnabled:()=>flags.VIMEO_DELETE_ENABLED==='true'},
      '@/lib/media-cleanup':{processMediaCleanupJobs:async options=>{events.push(options.vimeoOnly?'vimeo':'media');return {}}},
      '@/lib/zoom/cleanup':{processZoomLifecycle:async(_,cleanup)=>{if(cleanup)events.push('zoom');return {}}}
    },{CRON_SECRET:'simulat',...flags})
    const response=await GET({headers:new Headers({authorization:'Bearer simulat'})})
    assert.equal(response.status,200)
    assert.deepEqual(events,flags.VIMEO_DELETE_ENABLED?['vimeo']:flags.NODE_ENV==='production'?[]:
      flags.CRON_MEDIA_CLEANUP_ENABLED?['media']:flags.CRON_ZOOM_CLEANUP_ENABLED?['zoom']:[])
  }
})

test('La caducitat només funciona en producció explícita, sense reactivar les altres purgues', async () => {
  const production = { NODE_ENV:'production', VERCEL_ENV:'production', CRON_VIDEO_EXPIRATION_ENABLED:'true' }
  for (const override of [{VERCEL_ENV:'preview'}, {VERCEL_ENV:undefined}, {NODE_ENV:'development'},
    {CRON_VIDEO_EXPIRATION_ENABLED:undefined}, {CRON_VIDEO_EXPIRATION_ENABLED:'false'}, {CRON_VIDEO_EXPIRATION_ENABLED:'1'}]) {
    assert.equal(load('lib/video-expiration.ts', {}, {...production, ...override}).videoExpirationEnabled(), false)
  }
  const env = {...production, CRON_SECRET:'simulat', CRON_MEDIA_CLEANUP_ENABLED:'true', CRON_ZOOM_CLEANUP_ENABLED:'true'}
  for (const reply of [{data:{deleted:2, protected_zoom:1, vimeo_review:1}}, {error:{message:'confidencial'}}, {data:42}, null]) {
    const calls = []
    const db = {
      rpc(name) { calls.push(name); if (!reply) throw Error('confidencial'); return reply },
      from(table) { calls.push(table); return {select(){return this},eq(){return this},lt(){return {data:[]}}} },
    }
    const {GET, HEAD} = load('app/api/cron/fetch-rss/route.ts', {
      'next/server':{NextResponse:Response}, '@supabase/supabase-js':{createClient:()=>db},
      '@/lib/rss/read-public-feed':{}, '@/lib/rss/extract-image':{},
      '@/lib/video-expiration':load('lib/video-expiration.ts',{},env),
      '@/lib/vimeo/deletion':{vimeoDeletionEnabled:()=>true},
      '@/lib/media-cleanup':{processMediaCleanupJobs:async options=>{calls.push(options);return {}}},
      '@/lib/zoom/cleanup':{processZoomLifecycle:async(_,cleanup)=>{calls.push(cleanup);return {}}},
    },env)
    assert.equal(HEAD().status,405)
    assert.equal((await GET({headers:new Headers({authorization:'Bearer incorrecte'})})).status,401)
    assert.deepEqual(calls,[])
    const response = await GET({headers:new Headers({authorization:'Bearer simulat'})})
    assert.deepEqual(calls,['expire_due_videos',{limit:5,vimeoOnly:true},false,'rss_feeds'])
    const {results} = await response.json()
    assert.equal(response.status,reply?.data?.deleted ? 200 : 500)
    assert.doesNotMatch(JSON.stringify(results),/confidencial/)
    if (response.ok) assert.deepEqual(results.expired_videos,{deleted:2,protected_zoom:1,vimeo_review:1,error:null})
    else assert.ok(results.expired_videos.error)
  }
})

test('La conservació inclou tot el darrer dia de Catalunya, també quan canvia l’hora', () => {
  const retention = load('lib/video-retention.ts',{})
  for (const [day,hour] of [['2026-03-28',23],['2026-03-29',22],['2026-07-31',22],
    ['2026-10-24',22],['2026-10-25',23],['2026-12-31',23]]) {
    const midnight = Date.parse(day+'T'+hour+':00:00Z')
    assert.equal(retention.nextMadridMidnight(new Date(day+'T00:00:00Z')),midnight)
    assert.equal(retention.getMadridToday(new Date(midnight-1)),day)
    assert.notEqual(retention.getMadridToday(new Date(midnight)),day)
    assert.equal(retention.nextMadridMidnight(new Date(midnight-1)),midnight)
  }
  assert.equal(retention.getEndOfSchoolYearDeleteOn('2026-07-31'),'2026-07-31')
  assert.equal(retention.getEndOfSchoolYearDeleteOn('2026-08-01'),'2027-07-31')
  assert.equal(retention.normalizeVideoRetention('indefinite','2026-07-31').delete_on,null)
})
