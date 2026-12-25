// Només dins la transacció PGlite. Cap dada real, ni xarxa, ni Storage.
export async function verifyIntegrity({ exec, scalar, equal, denied, id, reset, session, count, migration }) {
  const activation = '20261222101256_activate_verified_invitation.sql'
  const zoom = '20261222101305_protect_zoom_upload_completion.sql'
  await reset()
  await exec('SAVEPOINT integrity')
  await exec(`ALTER TABLE auth.users ADD COLUMN email text, ADD COLUMN email_confirmed_at timestamptz,
    ADD COLUMN last_sign_in_at timestamptz, ADD COLUMN encrypted_password text;
    UPDATE auth.users a SET email=u.email FROM public.users u WHERE a.id=u.id;
    UPDATE public.users SET onboarding_status='invited' WHERE id IN (${id(4)},${id(5)},${id(8)})`)
  const resources = process.argv.includes('--resources') ? await import('./verify-resource-vimeo.mjs') : null
  // En producció ja hi ha sis migracions posteriors a les dues pendents.
  if (resources) await resources.prepareResourceSchema(exec, migration)
  await migration(activation)
  await migration(zoom)
  if (resources) await resources.verifyResourceVimeo({ exec, scalar, equal, denied, id, reset, session, migration })
  if (process.argv.includes('--expiration')) {
    if (!resources) throw Error('La prova de caducitat requereix --resources')
    const { verifyExpiration } = await import('./verify-expiration.mjs')
    await verifyExpiration({ exec, scalar, equal, denied, id, reset, session, count, migration })
  }
  const activate = 'SELECT public.activate_own_invitation()'
  const available = "SELECT public.invitation_email_available('USER4@example.test')"
  await exec('SET ROLE anon')
  await denied(activate)
  await denied(available)
  await session(4)
  await denied(available)
  equal(await scalar(activate), false)
  await reset()
  await exec("UPDATE auth.users SET email_confirmed_at=now(), last_sign_in_at=now()")
  await session(4)
  equal(await scalar(activate), false)
  await reset()
  await exec("UPDATE auth.users SET encrypted_password='fictici'")
  await session(8)
  equal(await scalar(activate), false)
  await session(4)
  equal(await scalar(activate), true)
  equal(await scalar(activate), true)
  equal(await count("users WHERE activated_at IS NOT NULL AND onboarding_status='active' AND role='editor_alumne'"), 1)
  await denied("UPDATE users SET onboarding_status='active'")
  await reset()
  equal(await count("users WHERE onboarding_status='invited' AND id="+id(5)), 1)
  await exec('SET ROLE service_role')
  equal(await scalar(available), false)
  equal(await scalar("SELECT public.invitation_email_available('nova@example.test')"), true)
  await reset()
  await session(1)
  await exec(`INSERT INTO zoom_sequences(id,title,summary,publication_month,starts_on,ends_on,education_level,created_by_user_id)
  SELECT ${id(701)}, 'Prova A','Resum','2026-12-01'::date,'2026-12-01'::date,'2026-12-31'::date,'ambdos',${id(1)}::uuid;
  INSERT INTO zoom_sequences(id,title,summary,publication_month,starts_on,ends_on,education_level,created_by_user_id)
  VALUES(${id(702)}, 'Prova B','Resum','2026-12-01','2026-12-01','2026-12-31','ambdos',${id(1)});`)
  await reset()
  await exec(`INSERT INTO tags(id,name) VALUES (${id(703)},'Prova ZOOM')`)
  await session(1)
  await exec(`INSERT INTO zoom_sequence_tags(sequence_id,tag_id) VALUES (${id(701)},${id(703)});
    INSERT INTO zoom_materials(sequence_id,category,source_kind,external_url,title,position)
    VALUES(${id(701)},'link','external_url','https://material.example/','Prova de material',1);
    UPDATE zoom_sequences SET status='published',cover_upload_status='ready',cover_storage_path='test/cover.jpg',
    cover_file_name='cover.jpg',cover_mime_type='image/jpeg',cover_size_bytes=1000 WHERE id=${id(701)}`)
  for(const [n,seq,material] of [[1,2,1],[2,1,1],[3,1,1],[4,1,1],[6,0,0],[8,0,0]]){
    await session(n)
    equal(await count('zoom_sequences'),seq,'zoom_sequences '+n)
    equal(await count('zoom_materials'),material,'zoom_materials '+n)
    equal(await count('zoom_sequence_tags'),material,'zoom_tags '+n)
    equal(await count('users WHERE id='+id(n)),n===8?0:1,'perfil propi '+n)
  }
  await reset()
  console.log('ZOOM: esborrany, publicada, material, etiqueta, dos centres, quatre rols i perfil inactiu correctes')

  const path = n => id(702).slice(1,-1) + '/cover/' + id(n).slice(1,-1) + '-test.png'
  for (const n of [711,712,713]) {
    await exec(`INSERT INTO zoom_pending_uploads(id,sequence_id,upload_kind,storage_path,original_file_name,
        mime_type,size_bytes,created_by_user_id)
      VALUES(${id(n)},${id(702)},'cover','${path(n)}','test.png','image/png',1000,${id(1)})`)
  }
  const finalize = (n,actor=1) => `SELECT public.finalize_zoom_upload(${id(n)},${id(actor)},
    (SELECT jsonb_build_object('sequence_id',sequence_id,'material_id',material_id,'upload_kind',upload_kind,
      'storage_path',storage_path,'previous_storage_path',previous_storage_path,'mime_type',mime_type,
      'size_bytes',size_bytes,'original_file_name',original_file_name)
    FROM zoom_pending_uploads WHERE id=${id(n)}))`
  const claim = (n,actor=null) => `SELECT public.claim_zoom_upload_cleanup(${id(n)},'${path(n)}',${id(actor)})`
  await session(1)
  await denied(finalize(711))
  await denied(claim(711))
  await reset()
  await exec('SET ROLE service_role')
  equal(await scalar(finalize(711,2)), false)
  equal(await scalar(claim(711)), false)
  equal(await scalar(finalize(711)), true)
  equal(await scalar(finalize(711)), false)
  equal(await scalar(claim(711,1)), false)
  equal(await scalar(finalize(712)), false, 'Portada obsoleta')
  equal(await scalar('SELECT cover_storage_path FROM zoom_sequences WHERE id='+id(702)), path(711))
  equal(await count('zoom_pending_uploads WHERE completed_at IS NOT NULL'), 1)
  await exec("UPDATE zoom_pending_uploads SET expires_at=now()-interval '1 hour' WHERE id="+id(713))
  equal(await scalar(claim(713)), true)
  equal(await scalar(claim(713)), false)
  equal(await scalar(finalize(713)), false)
  await reset()
  const file = path(714).replace('/cover/', '/material/').replace('.png', '.pdf')
  await exec(`INSERT INTO zoom_materials(id,sequence_id,category,source_kind,storage_path,original_file_name,
      mime_type,size_bytes,upload_status,title,position)
    VALUES(${id(715)},${id(702)},'document','file','${file}','doc.pdf','application/pdf',150,'pending','Doc',0);
    INSERT INTO zoom_pending_uploads(id,sequence_id,material_id,upload_kind,storage_path,original_file_name,
      mime_type,size_bytes,created_by_user_id)
    VALUES(${id(714)},${id(702)},${id(715)},'material','${file}','doc.pdf','application/pdf',150,${id(1)})`)
  // Forcem un error a la segona escriptura per provar la reversió de la primera.
  await exec('SAVEPOINT fault')
  await exec(`ALTER TABLE zoom_pending_uploads ADD CONSTRAINT test_failure
    CHECK (id <> ${id(714)} OR completed_at IS NULL)`)
  await exec('SET ROLE service_role')
  let failure
  try { await scalar(finalize(714)) } catch (e) { failure = e.code }
  equal(failure,'23514')
  await exec('ROLLBACK TO fault; RELEASE fault')
  equal(await scalar('SELECT upload_status FROM zoom_materials WHERE id='+id(715)), 'pending')
  equal(await count('zoom_pending_uploads WHERE id='+id(714)+' AND completed_at IS NULL'), 1)
  await exec('SET ROLE service_role')
  equal(await scalar(finalize(714)),true)
  equal(await scalar('SELECT upload_status FROM zoom_materials WHERE id='+id(715)), 'ready')
  equal(await count('zoom_pending_uploads WHERE id='+id(714)+' AND completed_at IS NOT NULL'),1)
  await reset()
  await exec('UPDATE zoom_pending_uploads SET completed_at=NULL WHERE id='+id(714))
  await exec('SET ROLE service_role')
  equal(await scalar(`SELECT public.claim_zoom_upload_cleanup(${id(714)},'${file}',${id(1)})`),false)
  await reset()
  await exec('ROLLBACK TO integrity; RELEASE integrity')
  await exec('SAVEPOINT reverse_integrity')
  await exec('ALTER TABLE auth.users ADD COLUMN email text')
  await migration(activation)
  await migration(zoom)
  await migration(zoom, 'rollback')
  await migration(activation, 'rollback')
  equal(await scalar("SELECT to_regprocedure('public.activate_own_invitation()') IS NULL"),true)
  equal(await count("information_schema.columns WHERE table_name='zoom_pending_uploads' AND column_name='cleanup_started_at'"),0)
  await exec('ROLLBACK TO reverse_integrity; RELEASE reverse_integrity')
}
