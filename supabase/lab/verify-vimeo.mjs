// Simulació aïllada. S'executa dins la transacció reversible del laboratori.
import fs from 'node:fs'
import path from 'node:path'

export async function verifyVimeo({ exec, scalar, equal, denied, id, reset, session, insert, replace }) {
  const count = source => scalar('SELECT count(*)::int FROM ' + source)
  const job = n => `INSERT INTO media_cleanup_jobs (video_id,resource_type,resource_identifier)
    VALUES (${id(201)},'vimeo_video','${n}')`
  await reset()
  await exec('SAVEPOINT vimeo')
  // Només files sintètiques. Substitueix el doble de prova pel codi real dins de PGlite.
  const retention = fs.readFileSync(path.join(process.argv[2], 'supabase/migrations',
    '20260716120000_video_retention_and_expiration.sql'), 'utf8')
  for (const fn of ['private.delete_video_and_queue_cleanup_internal', 'public.delete_expired_videos']) {
    const start = retention.indexOf('CREATE OR REPLACE FUNCTION ' + fn + '(')
    const end = retention.indexOf('$$;', start)
    if (start < 0 || end < 0) throw Error('Falta la funció ' + fn)
    // Simula el pas del temps per al cron sense alterar les validacions del formulari.
    await exec(retention.slice(start, end + 3).replace("AT TIME ZONE 'Europe/Madrid')::date;",
      "AT TIME ZONE 'Europe/Madrid')::date + 5;"))
  }
  await exec(`INSERT INTO media_cleanup_jobs (video_id,resource_type,resource_identifier,attempts)
    SELECT ${id(201)},'vimeo_video',(1000 + n)::text,CASE WHEN n <= 155 THEN 1 ELSE 0 END
    FROM generate_series(1,242) n`)
  await exec(fs.readFileSync(path.join(process.argv[2], 'supabase/migrations/20261222083724_guard_future_vimeo_deletions.sql'), 'utf8'))
  equal(await count('media_cleanup_jobs WHERE vimeo_state IS NULL'), 242)
  equal(await scalar('SELECT sum(attempts)::int FROM media_cleanup_jobs'), 155)
  await exec(job(333))
  equal(await count('media_cleanup_jobs WHERE vimeo_state IS NOT NULL'), 0)
  const register = `INSERT INTO vimeo_uploads(vimeo_id,uploader_id,center_id)
    VALUES ('111',${id(4)},${id(101)}), ('222',${id(4)},${id(101)})`
  await session(4)
  await denied(register)
  await denied('SELECT * FROM vimeo_uploads')
  await denied("SELECT public.can_remove_vimeo(gen_random_uuid(),'111')")
  await reset()
  await exec('SET ROLE service_role')
  await exec(register)
  await reset()
  for (const change of ["center_id=" + id(102), "uploader_id=" + id(5),
    "created_at=now()-interval '2 days'"]) {
    await exec('SAVEPOINT badproof')
    await exec('UPDATE vimeo_uploads SET ' + change)
    await session(4)
    await exec(insert)
    await reset()
    equal(await count('vimeo_uploads WHERE video_id IS NOT NULL'), 0)
    await exec('ROLLBACK TO badproof; RELEASE badproof')
  }
  await session(4)
  await exec(insert)
  await reset()
  for (const reason of ['manual','expiration']) {
    await exec('SAVEPOINT removal')
    if (reason === 'manual') {
      await session(3)
      await denied(`SELECT public.delete_video_and_queue_cleanup(${id(201)})`)
      await session(2)
      await exec(`SELECT public.delete_video_and_queue_cleanup(${id(201)})`)
      await reset()
    } else {
      await exec("UPDATE videos SET retention_policy='custom_date', delete_on=current_date+2")
      equal(await scalar('SELECT public.delete_expired_videos()'), 1)
    }
    equal(await count("media_cleanup_jobs WHERE vimeo_state='ready' AND resource_identifier='111'"), 1)
    equal(await count('media_cleanup_jobs WHERE vimeo_state IS NULL'), 243)
    await exec('ROLLBACK TO removal; RELEASE removal')
  }
  await session(2)
  await exec(`UPDATE videos SET status='needs_revision',rejection_comment='Revisar' WHERE id=${id(201)}`)
  await session(4)
  await exec(replace)
  await reset()
  equal(await count('vimeo_uploads WHERE video_id=' + id(201)), 2)
  equal(await count("media_cleanup_jobs WHERE vimeo_state='ready' AND resource_identifier='111'"), 1)
  const check = "SELECT public.can_remove_vimeo(id,'111') FROM media_cleanup_jobs WHERE resource_identifier='111'"
  equal(await scalar(check), false)
  await exec("UPDATE media_cleanup_jobs SET vimeo_state='processing' WHERE vimeo_state='ready'")
  await exec('SET ROLE service_role')
  equal(await scalar(check), true)
  await reset()
  await exec("UPDATE videos SET vimeo_url='https://player.vimeo.com/video/111?h=private'")
  equal(await scalar(check), false)
  equal(await count("media_cleanup_jobs WHERE vimeo_state IS NULL"), 243)
  await exec('ROLLBACK TO vimeo; RELEASE vimeo')
}
