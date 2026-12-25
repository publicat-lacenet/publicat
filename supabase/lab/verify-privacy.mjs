// Exclusivament dins del laboratori PGlite. Cap client de xarxa.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export async function verifyPrivacy({ exec, scalar, equal, denied, id, reset, session, insert }) {
  const count = source => scalar('SELECT count(*)::int FROM ' + source)
  const migration = (file, dir = 'migrations') => {
    const sql = fs.readFileSync(path.join(process.argv[2], 'supabase', dir, file), 'utf8')
    // Ja dins la transacció del laboratori.
    return exec(sql.replace(/^BEGIN;\s*$/im, '').replace(/^COMMIT;\s*$/im, ''))
  }
  const profiles = '20261222094645_restrict_profile_and_landing_reads.sql'
  const rss = '20261222094740_require_https_for_new_feed_urls.sql'
  const grants = () => scalar(`SELECT jsonb_agg(g ORDER BY g::text) FROM (
    SELECT table_name, column_name, privilege_type FROM information_schema.column_privileges
    WHERE table_schema='public' AND grantee='anon'
  ) g`)
  await reset()
  await exec('SAVEPOINT privacy')
  await migration('20261222083724_guard_future_vimeo_deletions.sql')
  await migration('20261222094419_simplify_zoom_sequence_fields.sql')
  const original = await grants()
  await exec("INSERT INTO rss_feeds(name,url,center_id) VALUES ('Antic','http://canal.example/rss'," + id(101) + ")")
  await migration(profiles)
  await migration(rss)
  if (process.argv.includes('--integrity')) {
    const { verifyIntegrity } = await import('./verify-integrity.mjs')
    await verifyIntegrity({ exec, scalar, equal, denied, id, reset, session, count, migration })
  }
  for (const [n, visible] of [[1,8], [2,6], [3,2], [4,1], [5,1], [6,1], [16,1], [8,0]]) {
    await session(n)
    equal(await count('users'), visible, 'Perfils visibles per ' + n)
    equal(await count('users WHERE id=' + id(n)), n === 8 ? 0 : 1)
    if (n === 2) equal(await count('users WHERE center_id=' + id(102)), 0)
    if ([4,6].includes(n)) {
      equal(await count('(SELECT phone,email FROM users WHERE id=' + id(2) + ') contact'), 0)
      await denied("UPDATE users SET role='admin_global' WHERE id=" + id(n))
    }
  }
  await session(4)
  await exec("UPDATE users SET full_name='Prova' WHERE id=" + id(4))
  equal(await scalar('SELECT full_name FROM users'), 'Prova')
  await exec(insert)
  await reset()
  await exec(`UPDATE videos SET status='published',is_shared_with_other_centers=true WHERE id=${id(201)};
    INSERT INTO playlists(id,name,kind) VALUES (${id(300)},'Global','global');
    INSERT INTO playlist_items(playlist_id,video_id,position) VALUES (${id(300)},${id(201)},1)`)
  for (const n of [5,6,2]) {
    await session(n)
    const join = 'videos v LEFT JOIN users u ON v.uploaded_by_user_id=u.id WHERE v.id=' + id(201)
    equal(await count(join), 1)
    equal(await count(join + ' AND u.id IS NOT NULL'), n === 2 ? 1 : 0)
  }
  await reset()
  await exec("RESET request.jwt.claims; SET ROLE anon")
  await denied('SELECT email,phone FROM users')
  await denied('SELECT uploaded_by_user_id FROM videos')
  await denied('SELECT rejection_comment FROM videos')
  await denied('SELECT * FROM playlists')
  equal(await count(`(SELECT p.id,p.name,i.position,v.id AS video,v.title,v.vimeo_url,v.vimeo_id,
      v.vimeo_hash,v.thumbnail_url,v.duration_seconds
    FROM playlists p JOIN playlist_items i ON i.playlist_id=p.id JOIN videos v ON v.id=i.video_id
    WHERE p.kind='global' AND p.center_id IS NULL AND p.is_active AND v.is_active
      AND v.status='published' AND v.is_shared_with_other_centers) landing`), 1)
  await reset()
  await exec("UPDATE rss_feeds SET name='Conservat',url=url")
  for (const statement of ["UPDATE rss_feeds SET url='http://nou.example/rss'",
    "INSERT INTO rss_feeds(name,url,center_id) VALUES ('Nou','http://nou.example/rss'," + id(101) + ")"]) {
    await exec('SAVEPOINT invalid_feed')
    await assert.rejects(exec(statement), e => e.code === '23514')
    await exec('ROLLBACK TO invalid_feed; RELEASE invalid_feed')
  }
  await exec("UPDATE rss_feeds SET url='https://nou.example/rss'")
  equal(await count("rss_feeds WHERE url='https://nou.example/rss'"), 1)
  await migration(rss, 'rollback')
  await migration(profiles, 'rollback')
  equal(await grants(), original, 'Permisos anònims després de revertir')
  await exec('ROLLBACK TO privacy; RELEASE privacy')
}
