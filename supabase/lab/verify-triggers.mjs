// Només amb els dos catàlegs de confiança previs a la migració. No hi ha cap client remot.
import fs from 'node:fs'

export async function integrate({ exec, rows, scalar, equal, denied, id, reset }) {
  const schema = JSON.parse(fs.readFileSync(new URL('./schema.json', import.meta.url), 'utf8'))
  const { attributes, constraints, indexes, trigger_funcs: functions, triggers } = schema
  equal([attributes.length, constraints.length, indexes.length, functions.length, triggers.length],
    [231, 108, 35, 13, 25])
  const quote = value => '"' + value.replaceAll('"', '""') + '"'
  await exec('CREATE TABLE auth.users (id uuid PRIMARY KEY); DROP INDEX jobs_test;')
  await exec(schema.uid)
  for (const a of attributes) {
    equal(a.generated, '')
    const alter = 'ALTER TABLE public.' + quote(a.t) + ' ALTER COLUMN ' + quote(a.col)
    if (a.default_expr) await exec(alter + ' SET DEFAULT ' + a.default_expr)
    if (a.required) await exec(alter + ' SET NOT NULL')
  }
  for (const c of constraints) {
    await exec('ALTER TABLE public.' + quote(c.t) + ' ADD CONSTRAINT ' + quote(c.name) + ' ' + c.def)
  }
  for (const def of [...indexes, ...functions, ...triggers]) await exec(def)
  for (const fn of ['notify_pending_video', 'notify_video_needs_revision', 'notify_video_resubmitted', 'notify_video_approved']) {
    await exec('REVOKE EXECUTE ON FUNCTION public.' + fn + '() FROM PUBLIC, anon, authenticated')
  }

  await exec(`
    INSERT INTO zones (id, name) VALUES (${id(100)}, 'Zona de prova');
    INSERT INTO centers (id, name, zone_id) VALUES
      (${id(101)}, 'Lacenet', ${id(100)}), (${id(102)}, 'Centre B', ${id(100)});
  `)
  for (const [n, role, center] of [
    [1, 'admin_global', null], [2, 'editor_profe', 101], [3, 'editor_profe', 102],
    [4, 'editor_alumne', 101], [5, 'editor_alumne', 101], [6, 'display', 101],
    [16, 'editor_alumne', 102], [8, 'editor_profe', 101]
  ]) {
    await exec(`
      INSERT INTO auth.users VALUES (${id(n)});
      INSERT INTO users (id, email, role, center_id, onboarding_status)
        VALUES (${id(n)}, 'user${n}@example.test', '${role}', ${id(center)}, 'active');
    `)
  }
  await exec('UPDATE users SET is_active=false WHERE id=' + id(8))
  const count = source => scalar('SELECT count(*)::int FROM ' + source)
  equal(await count('users WHERE id=' + id(1) + ' AND center_id=' + id(101)), 1)
  equal(await count('display_settings'), 2)
  equal(await count('playlists'), 14)

  // Simula les claims de PostgREST. El rol de les metadades no és autoritzador.
  async function session(n) {
    const claims = JSON.stringify({ sub: id(n).slice(1,-1), user_metadata: { role: 'admin_global' } })
    await reset()
    await exec("SET request.jwt.claims = '" + claims + "'; SET ROLE authenticated;")
    equal(await scalar('SELECT auth.uid()::text'), id(n).slice(1,-1))
  }
  const video = id(201)
  const replace = `SELECT public.replace_revision_vimeo_and_queue_cleanup(
    ${video},'Revisió',NULL,'content','https://vimeo.com/222','222',NULL,NULL,10,'[]','indefinite',NULL)`
  const manual = `SELECT public.delete_video_and_queue_cleanup(${video})`
  const insert = `INSERT INTO public.videos
    (id,center_id,uploaded_by_user_id,title,vimeo_url,vimeo_id,status,retention_policy)
    VALUES (${video},${id(101)},${id(4)},'Prova','https://vimeo.com/111','111','pending_approval','indefinite')`
  return async function verifyTriggers() {
    if (process.argv.includes('--privacy')) {
      const { verifyPrivacy } = await import('./verify-privacy.mjs')
      await verifyPrivacy({ exec, scalar, equal, denied, id, reset, session, insert })
    }
    if (process.argv.includes('--vimeo')) {
      const { verifyVimeo } = await import('./verify-vimeo.mjs')
      await verifyVimeo({ exec, scalar, equal, denied, id, reset, session, insert, replace })
    }
    equal(await count("pg_policies WHERE schemaname='public'"), 86)
    equal(await count("pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('notify_pending_video','notify_video_needs_revision','notify_video_resubmitted','notify_video_approved') AND (has_function_privilege('authenticated',oid,'execute') OR has_function_privilege('anon',oid,'execute'))"), 0)
    await session(4)
    equal(await scalar('SELECT private.current_user_role()'), 'editor_alumne')
    await denied(insert.replace('pending_approval', 'published'))
    await exec(insert)
    equal(await count('videos WHERE zone_id=' + id(100)), 1)
    await denied(replace)
    await session(2)
    equal(await count('notifications WHERE video_id=' + video), 1)
    await exec(`UPDATE videos SET status='needs_revision', rejection_comment='Corregiu el títol',
      rejected_by_user_id=${id(2)}, rejected_at=now() WHERE id=${video}`)
    await reset()
    equal(await count('notifications WHERE user_id IN (' + id(8) + ',' + id(3) + ')'), 0)
    await exec('UPDATE videos SET is_active=false WHERE id=' + video)
    await session(4)
    await denied(replace)
    const direct = "UPDATE videos SET status='pending_approval' WHERE id=" + video + ' RETURNING id'
    equal(await rows(direct), [])
    await reset()
    await exec('UPDATE videos SET is_active=true WHERE id=' + video)
    await session(4)
    await denied("UPDATE videos SET status='pending_approval',is_active=false WHERE id=" + video)
    await exec('SAVEPOINT same_video')
    equal((await rows(direct)).length, 1)
    await exec('ROLLBACK TO same_video; RELEASE same_video')
    for (const n of [1,2,3,5,6,16,17]) {
      await session(n)
      await denied(replace)
      if (![1,2].includes(n)) await denied(manual)
      if ([3,6,16,17].includes(n)) equal(await count('videos'), 0)
    }
    await reset()
    equal(await count('media_cleanup_jobs'), 0)
    equal(await count('private.calls'), 0)
    for (const n of [1,2,4,6]) {
      await exec('UPDATE users SET is_active=false WHERE id=' + id(n))
      await session(n)
      equal(await count('users'), 0)
      equal(await count('videos'), 0)
      await denied(replace)
      await denied(manual)
      await reset()
      await exec('UPDATE users SET is_active=true WHERE id=' + id(n))
    }
    await session(4)
    equal(await count('notifications WHERE video_id=' + video), 1)
    await exec(replace)
    await denied(replace)
    await session(2)
    equal(await count('notifications WHERE video_id=' + video), 2)
    equal(await count("videos WHERE status='pending_approval' AND vimeo_id='222' AND delete_on IS NULL"), 1)
    await exec("UPDATE videos SET status='published' WHERE id=" + video)
    await session(6)
    equal(await count('videos'), 1)
    equal(await rows("UPDATE videos SET title='Canvi' RETURNING id"), [])
    await session(3)
    equal(await count('videos'), 0)
    await session(2)
    await exec(manual)
    await reset()
    equal(await count('notifications WHERE user_id IN (' + id(8) + ',' + id(3) + ')'), 0)
    equal(await count("notifications WHERE type='video_approved' AND user_id=" + id(4)), 1)
    equal(await count("notifications WHERE type='video_needs_revision' AND user_id=" + id(4)), 1)
    equal(await count('notifications'), 4)
    equal(await count('private.calls'), 1)
    equal(await count('videos'), 1)
    equal(await count("media_cleanup_jobs WHERE resource_identifier='111'"), 1)
  }
}
