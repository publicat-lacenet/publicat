// Exclusiu del laboratori PGlite. Cap client de xarxa, fitxer multimèdia o dada real.
import assert from 'node:assert/strict'

export async function prepareResourceSchema(exec, migration) {
  await exec(`CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid);
    INSERT INTO auth.sessions SELECT id,id FROM public.users;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT jsonb_build_object('session_id',auth.uid(),'role','authenticated')
    $$;`)
  for (const file of [
    '20261222132022_resource_library.sql',
    '20261223102721_center_mode.sql',
    '20261223111918_center_activity_statistics.sql',
    '20261223114404_visor_tutorial.sql',
    '20261223114539_vimeo_daily_statistics.sql',
    '20261224091223_contingut_tutorial.sql',
  ]) await migration(file)
}

export async function verifyResourceVimeo({ exec, scalar, equal, denied, id, reset, session, migration }) {
  const guard = '20261225160539_protect_vimeo_resource_references.sql'
  await reset()
  await exec('SAVEPOINT resource_guard')
  const clip = '987654321'
  const job = id(881)
  const check = `SELECT public.authorize_vimeo_removal(${job},'${clip}')`
  const previous = `SELECT public.can_remove_vimeo(${job},'${clip}')`
  const service = async () => { await reset(); await exec('SET ROLE service_role') }
  const state = value => exec(`UPDATE media_cleanup_jobs SET vimeo_state='${value}' WHERE id=${job}`)
  const revision = 'SELECT revision FROM public.resource_revision'
  const link = 'https://vimeo.com/' + clip + '/secret'
  const player = 'https://player.vimeo.com/video/' + clip + '?h=secret'
  // PGlite té una única sessió i retorna pid nul per als bloquejos consultius.
  const locked = `SELECT EXISTS (SELECT 1 FROM pg_locks,
    (SELECT hashtextextended('resource-vimeo:${clip}', 0) AS key) AS expected
    WHERE locktype='advisory' AND granted AND mode='ExclusiveLock'
      AND classid::bigint=((key >> 32) & 4294967295) AND objid::bigint=(key & 4294967295))`
  const write = (key, values) => `SELECT public.resource_library_write(${id(1)},
    (${revision}), NULL, '${key}', '${JSON.stringify({ id:key, category:'cat-2', published:true,
      format:'link', ...values })}'::jsonb)`
  const conflict = async sql => {
    const before = await scalar(revision)
    await exec('SAVEPOINT conflict')
    await assert.rejects(exec(sql), e => e.code === 'PV001')
    await exec('ROLLBACK TO conflict; RELEASE conflict')
    equal(await scalar(revision), before)
  }

  // Una reserva nova fictícia. No cal donar de baixa cap vídeo ni modificar cap altra feina.
  await exec(`INSERT INTO vimeo_uploads(vimeo_id,uploader_id,center_id,video_id,retired_in)
      VALUES ('${clip}',${id(2)},${id(101)},${id(880)},pg_current_xact_id());
    INSERT INTO media_cleanup_jobs(id,video_id,resource_type,resource_identifier,status)
      VALUES (${job},${id(880)},'vimeo_video','${clip}','pending')`)
  await service()
  await exec(write('first',{url:link,center:id(102).slice(1,-1)}))
  await state('processing')
  equal(await scalar(previous),true,'Reprodueix el risc anterior amb un enllaç actiu')
  await reset()
  await migration(guard)
  await service()
  equal(await scalar(locked),false)
  await exec('SAVEPOINT reservation')
  equal(await scalar(previous),false)
  equal(await scalar(check),false)
  equal(await scalar(locked),true)
  await exec('ROLLBACK TO reservation; RELEASE reservation')
  equal(await scalar(locked),false)
  await reset()
  await migration(guard,'rollback')
  equal(await scalar("SELECT to_regprocedure('public.authorize_vimeo_removal(uuid,text)') IS NULL"),true)
  equal(await scalar(previous),true)
  await migration(guard)

  for (const role of ['anon',1,2,4,6]) {
    if (role === 'anon') await exec('SET ROLE anon')
    else await session(role)
    await denied(check)
    await denied(previous)
    await denied("SELECT public.resource_vimeo_ids('{}'::jsonb)")
    await reset()
  }
  await service()
  await exec('SAVEPOINT new_resource')
  await state('ready')
  equal(await scalar(locked),false)
  await exec(write('other',{player}))
  equal(await scalar(locked),true)
  await exec('ROLLBACK TO new_resource; RELEASE new_resource')
  equal(await scalar(check),false)
  equal(await scalar(`SELECT public.resource_vimeo_ids('{"url":"${link}","player":"${player}"}')`),[clip])
  await exec(write('first',{url:link, published:false, teachers:true, title:'Canvi de títol'}))
  await exec("UPDATE resource_categories SET active=false WHERE id='cat-2'")
  equal(await scalar(check),false,'Esborrany restringit dins d’una categoria inactiva')
  await state('ready')
  await exec(write('second',{format:'video',player}))
  await exec(write('first',{url:'https://example.org/' + clip}))
  await state('processing')
  equal(await scalar(check),false,'Només queda el reproductor')
  await exec(write('second',{url:'https://vimeo.com/' + clip + '0'}))
  equal(await scalar(check),true,'Un altre domini i un altre identificador no bloquegen')
  equal(await scalar(locked),true)
  equal(await scalar(check.replace(job,id(882))),false)
  equal(await scalar(check.replace(clip,'123')),false)
  await conflict(write('third',{url:link}))
  await conflict(write('second',{player}))
  equal(await scalar(check),true)
  await state('accepted')
  await conflict(write('third',{url:link}))
  await state('ready')
  equal(await scalar(check),false)
  for (const url of [
    link, player, 'http://www.vimeo.com/' + clip + '?t=60',
    'https://VIMEO.COM/' + clip + '#t=15s', 'https://m.vimeo.com/0' + clip,
    'https://vimeo.com/channels/education/' + clip,
    'https://vimeo.com/showcase/555/video/' + clip,
    'https://vimeo.com/ondemand/prova/' + clip,
    'https://vimeo.com/usuari/review/' + clip + '/secret',
    'https://vimeo.com/manage/videos/' + clip,
  ]) {
    await exec(write('third',{url}))
    await state('processing')
    equal(await scalar(check),false,url)
    await state('ready')
  }
  await exec(write('third',{url:'https://example.org/?id=' + clip, player:'https://player.vimeo.com/video/123?h=' + clip}))
  await state('processing')
  equal(await scalar(check),true)
  await exec(`INSERT INTO rss_items(feed_id,guid,title,link)
    SELECT id,'prova-recurs','RSS','${link}' FROM rss_feeds LIMIT 1`)
  equal(await scalar(check),false,'Es manté la protecció RSS')
  await reset()
  await exec('ROLLBACK TO resource_guard; RELEASE resource_guard')
  console.log('Recursos i Vimeo: enllaços, reserves, permisos, reversió i reaplicació correctes')
}
