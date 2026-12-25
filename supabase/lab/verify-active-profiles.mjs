// Només PostgreSQL en memòria. No llegeix cap .env ni accepta una URL de BD.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const { cols, enums, policies, grants, cg, funcs } = JSON.parse(
  fs.readFileSync(new URL('./catalog.json', import.meta.url), 'utf8')
)
const name = '20261221115606_enforce_active_profiles_and_video_permissions.sql'
const notifications = '20261221164418_fix_revision_notification_recipients.sql'
const withSchema = process.argv.includes('--schema')
async function apply(dir) {
  const files = withSchema ? [name, notifications] : [name]
  if (dir === 'rollback') files.reverse()
  for (const file of files) {
    await exec(fs.readFileSync(path.join(process.argv[2], 'supabase', dir, file), 'utf8'))
  }
}
const db = new PGlite()
const exec = text => db.exec(text)
const rows = async text => (await db.query(text)).rows
const scalar = async text => Object.values((await rows(text))[0])[0]
const id = n => n == null ? 'NULL' : "'00000000-0000-4000-8000-" + String(n).padStart(12, '0') + "'"
const tables = [...new Set(cols.map(c => c.t))]
const scoped = [...new Set(policies.map(p => p.tablename))]
const ddl = s => s.replaceAll('"', '""')
const profile = n => "RESET ROLE; SET request.jwt.claim.sub = " + (n ? id(n) : "''") + "; SET ROLE authenticated;"
const as = n => exec(profile(n))
const reset = () => exec('RESET ROLE; RESET request.jwt.claim.sub;')
let checks = 0
function equal(a, b, label) { assert.deepEqual(a, b, label); checks++ }
async function denied(query) {
  await exec('SAVEPOINT denial')
  await assert.rejects(db.query(query), e => query.includes('set_zoom_featured')
    ? e.code === 'P0001' && e.message === 'No tens permisos per destacar aquesta seqüència'
    : e.code === '42501')
  await exec('ROLLBACK TO denial; RELEASE denial')
  checks++
}

async function setup() {
  equal([tables.length, scoped.length, policies.length, cg.length], [25, 22, 62, 2])
  await exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE SCHEMA private;
    GRANT USAGE ON SCHEMA auth TO PUBLIC;
    GRANT USAGE ON SCHEMA private TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    CREATE TABLE private.calls (video uuid, reason text);
    CREATE FUNCTION private.delete_video_and_queue_cleanup_internal(uuid,text)
      RETURNS void LANGUAGE sql AS $$ INSERT INTO private.calls VALUES ($1,$2) $$;
    REVOKE ALL ON FUNCTION private.delete_video_and_queue_cleanup_internal(uuid,text) FROM PUBLIC;
  `)
  for (const e of enums) await exec("CREATE TYPE " + e.typname + " AS ENUM ('" + e.labels.join("','") + "')")
  for (const t of tables) {
    const fields = cols.filter(c => c.t === t).map(c => '"' + ddl(c.col) + '" ' + c.typ)
    await exec('CREATE TABLE ' + t + '(' + fields.join(',') + '); ALTER TABLE ' + t + ' ENABLE ROW LEVEL SECURITY;')
  }
  await exec('CREATE UNIQUE INDEX jobs_test ON media_cleanup_jobs (resource_type, resource_identifier)')
  equal(funcs.length, 5)
  equal(grants.length, 550)
  equal(cols.every(c => c.rls), true)
  for (const f of funcs) {
    await exec(f.def)
    const signature = await scalar("SELECT oid::regprocedure::text FROM pg_proc WHERE proname='" + f.proname + "'")
    await exec('REVOKE ALL ON FUNCTION ' + signature + ' FROM PUBLIC')
    for (const [k,r] of [['auth','authenticated'], ['anon','anon'], ['service','service_role']]) {
      if (f[k]) await exec('GRANT EXECUTE ON FUNCTION ' + signature + ' TO ' + r)
    }
  }
  await exec(grants.map(g => 'GRANT ' + g.privilege_type + ' ON public.' + g.table_name + ' TO ' + g.grantee + ';').join('\n'))
  for (const g of cg) await exec('GRANT ' + g.privilege_type + '(' + g.col + ') ON ' + g.t + ' TO ' + g.grantee)
  for (const p of policies) {
    await exec('CREATE POLICY "' + ddl(p.policyname) + '" ON ' + p.tablename + ' AS ' + p.permissive +
      ' FOR ' + p.cmd + ' TO ' + p.roles.join(',') +
      (p.qual ? ' USING (' + p.qual + ')' : '') + (p.with_check ? ' WITH CHECK (' + p.with_check + ')' : ''))
  }
}

// 1 admin, 2/3 professors, 4/5 alumnes, 6 display, 7–10 inactius,
// 11–13 sense centre, 14 sense rol, 15 absent i 16 alumne del centre B.
async function seed() {
  const people = ['admin_global','editor_profe','editor_profe','editor_alumne','editor_alumne','display',
    'admin_global','editor_profe','editor_alumne','display','editor_profe','editor_alumne','display',null,null,'editor_alumne']
  for (const [i, role] of people.entries()) {
    const n = i + 1
    if (n === 15) continue
    await db.query('INSERT INTO users(id,role,center_id,is_active) VALUES (' + id(n) + ',$1,' +
      id([1,11,12,13].includes(n) ? null : [3,16].includes(n) ? 102 : 101) + ',$2)', [role, n < 7 || n > 10])
  }
  const clips = [
    [201,101,4,'needs_revision'], [202,101,5,'needs_revision'], [203,102,4,'needs_revision'],
    [204,101,4,'published'], [205,101,4,'pending_approval'], [206,101,null,'needs_revision'],
    [207,null,4,'needs_revision'], [208,101,4,null], [209,101,4,'needs_revision'],
    [210,102,16,'published'], [211,101,4,'published'], [212,101,4,'published'], [213,102,16,'needs_revision']
  ]
  for (const [v,c,u,status] of clips) {
    await db.query('INSERT INTO videos(id,center_id,uploaded_by_user_id,status,is_active,is_shared_with_other_centers,vimeo_id) VALUES (' +
      [id(v),id(c),id(u)].join(',') + ',$1,$2,$3,$4)', [status, ![209,212].includes(v), v===211||v===212, String(v)])
  }
  await exec(`
    INSERT INTO playlists(id,kind,is_active,center_id,is_student_editable) VALUES
      (${id(301)},'global',true,null,false), (${id(302)},'custom',true,${id(101)},true);
    INSERT INTO playlist_items(playlist_id,video_id) VALUES
      (${id(301)},${id(211)}),(${id(301)},${id(212)}),(${id(302)},${id(204)});
    INSERT INTO zoom_sequences(id,status) VALUES (${id(401)},'published'),(${id(402)},'draft');
    INSERT INTO zoom_materials(sequence_id,upload_status) VALUES (${id(401)},'ready');
    INSERT INTO zoom_sequence_tags(sequence_id) VALUES (${id(401)});
    INSERT INTO zoom_pending_uploads(sequence_id) VALUES (${id(401)});
    INSERT INTO video_tags(video_id) VALUES (${id(201)}),(${id(210)});
    INSERT INTO video_hashtags(video_id) VALUES (${id(201)}),(${id(210)});
    INSERT INTO notifications(user_id) VALUES (${id(7)}),(${id(2)});
    INSERT INTO rss_feeds(id,center_id) VALUES (${id(501)},${id(101)}),(${id(502)},${id(102)});
    INSERT INTO rss_items(feed_id) VALUES (${id(501)});
    INSERT INTO rss_rotation_order(center_id,feed_id) VALUES (${id(101)},${id(501)});
  `)
  for (const t of ['centers','zones','tags']) await exec('INSERT INTO ' + t + '(id,is_active) VALUES (' + id(101) + ',true)')
  for (const t of ['display_settings','hashtags','rss_center_settings','schedule_overrides','ticker_messages']) {
    await exec('INSERT INTO ' + t + '(center_id) VALUES (' + id(101) + ')')
  }
}

async function snapshot() {
  await reset()
  return {
    tables: await rows("SELECT relname,relacl::text acl FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname"),
    policies: await rows("SELECT * FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname"),
    functions: await rows("SELECT proname,replace(pg_get_functiondef(oid),chr(13),'') def,proacl::text acl FROM pg_proc WHERE pronamespace IN ('public'::regnamespace,'private'::regnamespace) ORDER BY proname")
  }
}

async function visible(n) {
  await as(n)
  const result = {}
  for (const t of scoped) result[t] = await rows('SELECT * FROM ' + t + ' t ORDER BY to_jsonb(t)::text')
  await reset()
  return result
}

async function verify() {
  const count = t => scalar('SELECT count(*)::int FROM ' + t)
  const manual = v => 'SELECT public.delete_video_and_queue_cleanup(' + id(v) + ')'
  const revise = v => "SELECT public.replace_revision_vimeo_and_queue_cleanup(" + id(v) +
    ",'test',null,'content','https://example.test/123','123',null,null,10,'[]','indefinite',null)"
  const feature = 'SELECT public.set_zoom_featured(' + id(401) + ')'
  equal(await scalar("SELECT count(*)::int FROM pg_policies WHERE schemaname='public' AND permissive='RESTRICTIVE'"),23)
  for(const role of ['anon','authenticated']) {
    equal(await scalar("SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND has_table_privilege('" + role + "',oid,'TRUNCATE')"),0)
    equal(await scalar("SELECT has_table_privilege('" + role + "','videos','DELETE')"),false)
  }
  await exec('SET ROLE anon')
  equal(await rows('SELECT vimeo_id FROM videos'),[{vimeo_id:'211'}])
  equal(await count('playlists'),1)
  await denied(manual(201))
  await denied(revise(201))
  await reset()
  for (const n of [null,7,8,9,10,11,12,13,14,15]) {
    const data = await visible(n)
    for (const t of scoped) equal(data[t],[], 'perfil ' + n + ' a ' + t)
    await as(n)
    equal(await scalar('SELECT private.current_user_role()'), null)
    equal(await scalar('SELECT private.current_user_center_id()'), null)
    await denied(manual(201))
    await denied(revise(201))
    await denied(feature)
    await denied("INSERT INTO videos(center_id,status) VALUES (" + id(101) + ",'published')")
    await reset()
  }
  for(const n of [1,2,3,4,5,6,16]) {
    await as(n)
    if (n !== 1) await denied(feature)
    if (![1,2].includes(n)) await denied(manual(201))
    if (n !== 4) await denied(revise(201))
    await denied("UPDATE users SET role='admin_global' WHERE id=" + id(n))
    await denied("UPDATE users SET center_id=" + id(101) + " WHERE id=" + id(n))
    await reset()
  }
  // La mateixa sessió deixa de tenir accés quan canvia el perfil de l'alumne.
  for (const active of ['false', 'NULL']) {
    await exec('UPDATE users SET is_active=' + active + ' WHERE id=' + id(4))
    await as(4)
    equal(await count('videos'), 0)
    await denied(revise(201))
    await reset()
  }
  await exec('UPDATE users SET is_active=true WHERE id=' + id(4))
  await as(4)
  equal(await count('videos WHERE id=' + id(201)), 1)
  await reset()
  await as(2)
  await denied(manual(210))
  await denied(manual(207))
  equal(await count("videos WHERE vimeo_id='210'"),0)
  equal(await count("videos WHERE vimeo_id='201'"),1)
  equal(await count('rss_feeds'),1)
  equal((await rows("UPDATE users SET phone='test' WHERE id="+id(2)+" RETURNING phone")).length,1)
  equal((await rows("UPDATE users SET phone='test' WHERE id="+id(3)+" RETURNING phone")).length,0)
  await as(4)
  for (const v of [202,203,204,205,206,207,208,209,210,213]) await denied(revise(v))
  await denied("UPDATE videos SET status='published' WHERE id="+id(201))
  equal(await count('zoom_sequences'),1)
  equal(await count('zoom_materials'),1)
  await as(6)
  equal(await count('zoom_sequences'),0)
  equal(await count('zoom_materials'),0)
  equal(await count('videos WHERE id=' + id(201)),0)
  await reset()
  equal(await count('private.calls'),0)
  equal(await count('media_cleanup_jobs'),0)
  const total = await count('videos')
  await as(1)
  equal(await scalar('SELECT private.current_user_role()'), 'admin_global')
  await exec(feature)
  await exec(manual(210))
  await as(2)
  await exec(manual(201))
  await as(3)
  await exec(manual(210))
  await as(4)
  await exec(revise(201))
  await denied(revise(201))
  await reset()
  equal(await count("private.calls WHERE reason='manual'"),3)
  equal(await count('videos'),total)
  equal(await count("videos WHERE id="+id(201)+" AND status='pending_approval' AND vimeo_id='123'"),1)
  equal(await count("media_cleanup_jobs WHERE resource_identifier='201' AND resource_type='vimeo_video'"),1)
  equal(await count("zoom_sequences WHERE is_featured"),1)
}

async function main() {
  console.log('PostgreSQL',await scalar('SHOW server_version'))
  await setup()
  let runChecks = verify
  if (withSchema) {
    const { integrate } = await import('./verify-triggers.mjs')
    runChecks = await integrate({ exec, rows, scalar, equal, denied, id, reset })
  } else {
    await seed()
  }
  const original = await snapshot()
  const before = new Map()
  for (const n of [1,2,3,4,5,6,16]) before.set(n,await visible(n))
  await apply('migrations')
  for (const [n,data] of before) equal(await visible(n),data,'Accés actiu ' + n)
  console.log('Visibilitat preservada per als perfils actius')
  await exec('BEGIN')
  await runChecks()
  await exec('ROLLBACK')
  await apply('rollback')
  equal(await snapshot(),original,'Reversió del catàleg')
  await apply('migrations')
  await exec('BEGIN')
  await runChecks()
  await exec('ROLLBACK')
  console.log('OK. Migració, reversió i reaplicació.',checks,'comprovacions.')
}
main().catch(e=>{console.error(e.message.slice(0,600), e.code, e.detail, e.where, e.stack?.split('\n').slice(-5));process.exitCode=1}).finally(()=>db.close())
