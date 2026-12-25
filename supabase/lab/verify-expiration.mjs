// Només al PostgreSQL en memòria del laboratori, dins d'un SAVEPOINT.
import fs from 'node:fs'
import path from 'node:path'

export async function verifyExpiration({ exec, scalar, equal, denied, id, reset, session, count, migration }) {
  await reset()
  await exec('SAVEPOINT expiration_test')
  // El laboratori base substitueix la baixa per un comptador. Restaurem les funcions reals.
  for (const [file, name] of [
    ['20260710130000_video_media_cleanup.sql', 'public.reindex_playlist_items'],
    ['20260716120000_video_retention_and_expiration.sql', 'private.delete_video_and_queue_cleanup_internal'],
    ['20260716120000_video_retention_and_expiration.sql', 'public.delete_expired_videos'],
  ]) {
    const source = fs.readFileSync(path.join(process.argv[2], 'supabase/migrations', file), 'utf8')
    const start = source.indexOf('CREATE OR REPLACE FUNCTION ' + name + '(')
    const end = source.indexOf('$$;', start)
    if (start < 0 || end < 0) throw Error(name)
    await exec(source.slice(start, end + 3))
  }
  await migration('20261225160539_protect_vimeo_resource_references.sql')
  await migration('20261225180130_enforce_video_expiration.sql')
  await exec(`INSERT INTO media_cleanup_jobs (video_id,resource_type,resource_identifier,attempts)
    SELECT ${id(800)},'vimeo_video',(1000 + n)::text,CASE WHEN n <= 155 THEN 1 ELSE 0 END
    FROM generate_series(1,242) n`)
  const history = "SELECT jsonb_agg(j ORDER BY j.id) FROM media_cleanup_jobs j WHERE j.video_id=" + id(800)
  const original = await scalar(history)
  equal(original.length, 242)
  await exec(`INSERT INTO vimeo_uploads(vimeo_id,uploader_id,center_id) VALUES ('801',${id(2)},${id(101)})`)
  await session(2)
  for (const n of [801,802,803,804,805,806]) {
    await exec(`INSERT INTO videos(id,center_id,uploaded_by_user_id,title,vimeo_url,vimeo_id,
      status,is_shared_with_other_centers,retention_policy)
      VALUES (${id(n)},${id(101)},${id(2)},'Test','https://vimeo.com/${n}','${n}',
        'published',true,'indefinite')`)
  }
  await reset()
  await exec(`INSERT INTO playlists(id,name,kind) VALUES (${id(810)},'Global','global');
    INSERT INTO playlist_items(playlist_id,video_id,position)
      VALUES (${id(810)},${id(801)},0),(${id(810)},${id(802)},1),(${id(810)},${id(803)},2);
    INSERT INTO playlist_items(playlist_id,video_id,position)
      SELECT id,${id(801)},0 FROM playlists WHERE center_id=${id(101)} LIMIT 1;
    INSERT INTO zoom_sequences(id,title,summary,publication_month,starts_on,ends_on,education_level,created_by_user_id)
      VALUES(${id(811)},'Test','Test','2026-12-01','2026-12-01','2026-12-31','ambdos',${id(1)});
    INSERT INTO zoom_materials(sequence_id,category,source_kind,video_id,title,position)
      VALUES(${id(811)},'video','catalog_video',${id(804)},'Test',0);`)
  // Simular el pas dels dies només per preparar les dades de prova.
  await exec(`ALTER TABLE videos DISABLE TRIGGER tr_normalize_video_retention;
    UPDATE videos SET retention_policy='custom_date',
      delete_on=(now() AT TIME ZONE 'Europe/Madrid')::date +
        CASE WHEN id=${id(802)} THEN 0 WHEN id=${id(805)} THEN 1 ELSE -1 END
      WHERE id <> ${id(803)};
    ALTER TABLE videos ENABLE TRIGGER tr_normalize_video_retention;`)
  equal(await count('playlist_items WHERE video_id='+id(801)),2)
  const run = 'SELECT public.expire_due_videos()'
  const legacy = 'SELECT public.delete_expired_videos()'
  for (const role of ['anon',1,2,4,6]) {
    if (role === 'anon') {
      await exec('RESET request.jwt.claims; SET ROLE anon')
      await denied('SELECT delete_on FROM videos')
    } else await session(role)
    await denied(run)
    await denied(legacy)
    equal(await count('videos WHERE id IN ('+[801,804,806].map(id).join(',')+')'),0)
    equal(await count('videos WHERE id IN ('+[802,803].map(id).join(',')+')'),2)
  }
  await reset()
  await exec('SET ROLE service_role')
  equal(await scalar(run),{deleted:2,protected_zoom:1,vimeo_review:1})
  equal(await scalar(run),{deleted:0,protected_zoom:1,vimeo_review:0})
  equal(await scalar(legacy),0)
  await reset()
  equal(await scalar(history), original)
  equal(await count('videos'),4)
  equal(await count('playlists'),15)
  equal(await count('playlist_items WHERE video_id='+id(801)),0)
  equal(await scalar('SELECT array_agg(position ORDER BY position) FROM playlist_items WHERE playlist_id='+id(810)),[0,1])
  equal(await count('zoom_materials WHERE video_id='+id(804)),1)
  equal(await count("media_cleanup_jobs WHERE resource_identifier='801' AND vimeo_state='ready'"),1)
  equal(await count("media_cleanup_jobs WHERE resource_identifier='806' AND vimeo_state IS NULL"),1)
  equal(await count("media_cleanup_jobs WHERE vimeo_state IS NOT NULL"),1)
  // Lot de final de curs. Cap d'aquests enllaços té tiquet de pujada.
  await exec(`ALTER TABLE videos DISABLE TRIGGER tr_normalize_video_retention;
    INSERT INTO videos(center_id,uploaded_by_user_id,title,vimeo_url,vimeo_id,status,retention_policy,delete_on)
      SELECT ${id(101)},${id(2)},'Final de curs','https://vimeo.com/'||n,n::text,
        'published','end_of_school_year',make_date(extract(year from current_date)::int-1,7,31)
      FROM generate_series(2001,2178) n;
    ALTER TABLE videos ENABLE TRIGGER tr_normalize_video_retention;
    SET ROLE service_role;`)
  equal(await scalar(run),{deleted:178,protected_zoom:1,vimeo_review:178})
  await reset()
  equal(await count('videos'),4)
  equal(await count("media_cleanup_jobs WHERE vimeo_state IS NOT NULL"),1)
  equal(await scalar(history), original)
  await exec('ROLLBACK TO expiration_test; RELEASE expiration_test')
  console.log('Caducitat, RLS, ZOOM, llistes i aïllament de la cua històrica correctes')
}
