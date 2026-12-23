-- El perfil original mai es modifica. La sessió és la del JWT verificat per PostgREST.
begin;
set local lock_timeout = '5s';
set local search_path = public, pg_catalog;

create table private.admin_center_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  admin_user_id uuid not null,
  center_id uuid not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '2 hours'),
  ended_at timestamptz
);
create unique index active_center_session on private.admin_center_sessions(session_id)
  where ended_at is null;
alter table private.admin_center_sessions enable row level security;
revoke all on private.admin_center_sessions from public, anon, authenticated, service_role;

-- Només el titular pot resoldre el seu context. Una caducitat mai recupera
-- permisos globals automàticament. El retorn continua disponible.
create function private.work_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sid uuid := (auth.jwt()->>'session_id')::uuid;
  u record;
  m private.admin_center_sessions%rowtype;
  label text;
  expected text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-publicat-context';
begin
  select role,center_id into u from public.users where id=actor and is_active;
  if not found or u.role is null or (u.role <> 'admin_global' and u.center_id is null) then return null; end if;
  if u.role='admin_global' then
    if not exists (select from auth.sessions where id=sid and user_id=actor) then return null; end if;
    select * into m from private.admin_center_sessions
      where session_id=sid and admin_user_id=actor and ended_at is null;
    if found then
      if expected is not null and expected <> m.id::text then return null; end if;
      select name into label from public.centers where id=m.center_id and is_active;
      if label is null or m.expires_at <= now() then
        return jsonb_build_object('actor_id',actor,'blocked',true,'mode_id',m.id);
      end if;
      return jsonb_build_object('actor_id',actor,'role','editor_profe','center_id',m.center_id,
        'mode',jsonb_build_object('id',m.id,'name',label,'expiresAt',m.expires_at));
    end if;
  end if;
  if expected is not null and expected <> 'normal' then return null; end if;
  return jsonb_build_object('actor_id',actor,'role',u.role,'center_id',u.center_id);
end $$;

create function public.get_work_profile() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.work_profile() $$;

create or replace function private.current_user_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select (private.work_profile()->>'role')::public.user_role
$$;
create or replace function private.current_user_center_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select (private.work_profile()->>'center_id')::uuid
$$;

create function private.switch_center(p_center uuid,p_expected uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  sid uuid := (auth.jwt()->>'session_id')::uuid;
  m private.admin_center_sessions%rowtype;
begin
  if not exists (select from auth.sessions where id=sid and user_id=actor)
    or not exists (select from public.users where id=actor and is_active and role='admin_global' for share)
  then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(sid::text,0));
  select * into m from private.admin_center_sessions
    where session_id=sid and admin_user_id=actor and ended_at is null for update;
  if m.id is distinct from p_expected then raise insufficient_privilege; end if;
  if p_center is null then
    if m.id is null then raise insufficient_privilege; end if;
    update private.admin_center_sessions set ended_at=now() where id=m.id;
  else
    if m.id is not null or not exists (select from public.centers where id=p_center and is_active for share)
    then raise insufficient_privilege; end if;
    insert into private.admin_center_sessions(session_id,admin_user_id,center_id)
      values(sid,actor,p_center) returning * into m;
  end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
    values(actor,case when p_center is null then 'center_mode.exit' else 'center_mode.enter' end,
      'centers',m.center_id,jsonb_build_object('mode_id',m.id,'center_id',m.center_id));
end $$;
create function public.switch_center(p_center uuid,p_expected uuid) returns void
language sql security invoker set search_path = '' as $$ select private.switch_center(p_center,p_expected) $$;
revoke all on function private.work_profile(),public.get_work_profile(),
  private.switch_center(uuid,uuid),public.switch_center(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.work_profile(),public.get_work_profile(),
  private.switch_center(uuid,uuid),public.switch_center(uuid,uuid) to authenticated;

-- Conservar els predicats originals i substituir només les subconsultes
-- repetides de rol i centre. Fallar si el catàleg no és l'esperat.
do $$
declare
  p record;
  test text;
  check_expr text;
  n integer := 0;
  role_expr text := '( SELECT users.role FROM users WHERE (users.id = auth.uid()))';
  center_expr text := replace(role_expr,'users.role','users.center_id');
begin
  for p in select * from pg_policies where schemaname='public' and
    concat(qual,with_check) like '%users.%' loop
    test := replace(replace(regexp_replace(p.qual,'[[:space:]]+',' ','g'),role_expr,'(select private.current_user_role())'),
      center_expr,'(select private.current_user_center_id())');
    check_expr := replace(replace(regexp_replace(p.with_check,'[[:space:]]+',' ','g'),role_expr,'(select private.current_user_role())'),
      center_expr,'(select private.current_user_center_id())');
    if concat(test,check_expr) like '%users.%' then raise exception 'Política desconeguda %',p.policyname; end if;
    execute format('alter policy %I on public.%I %s %s',p.policyname,p.tablename,
      case when test is null then '' else 'using ('||test||')' end,
      case when check_expr is null then '' else 'with check ('||check_expr||')' end);
    n := n+1;
  end loop;
  if n<>30 then raise exception 'Nombre inesperat de polítiques %',n; end if;
end $$;

create policy "No personal notifications in center mode" on public.notifications as restrictive
  for all to authenticated using ((select private.work_profile()->'mode') is null)
  with check ((select private.work_profile()->'mode') is null);

-- Tancar també les dues RPC amb privilegis que llegien el rol original.
create or replace function public.delete_video_and_queue_cleanup(p_video_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
  v public.videos%rowtype;
  r public.user_role;
begin
  perform 1 from public.users where id=auth.uid() for share;
  r := private.current_user_role();
  if r is null or r not in ('editor_profe','admin_global') then
    raise exception 'No tens permisos per eliminar aquest vídeo' using errcode='42501';
  end if;
  select * into v from public.videos where id=p_video_id for update;
  if not found then raise exception 'Vídeo no trobat'; end if;
  if r='editor_profe' and v.center_id is distinct from private.current_user_center_id() then
    raise exception 'No tens permisos per eliminar aquest vídeo' using errcode='42501';
  end if;
  perform private.delete_video_and_queue_cleanup_internal(p_video_id,'manual');
end $$;

create or replace function public.set_zoom_featured(p_sequence_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if private.current_user_role() is distinct from 'admin_global' then
    raise exception 'No tens permisos per destacar aquesta seqüència';
  end if;
  if not exists(select from public.zoom_sequences where id=p_sequence_id and status='published' and deleted_at is null)
    then raise exception 'La seqüència ha d''estar publicada'; end if;
  update public.zoom_sequences set is_featured=false where is_featured;
  update public.zoom_sequences set is_featured=true where id=p_sequence_id;
end $$;

-- Biblioteca de només lectura amb la sessió original del navegador.
create function private.center_resources() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'revision', s.revision,
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) - 'position' order by c.position),'[]')
                   from public.resource_categories c where c.active),
    'resources', (select coalesce(jsonb_agg(r.item),'[]') from public.resources r
                  join public.resource_categories c on c.id=r.category_id
                  where c.active and r.item->>'published'='true')
  )
  from public.resource_revision s where private.work_profile()->'mode' is not null
$$;
create function public.center_resources() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.center_resources() $$;
revoke all on function private.center_resources(),public.center_resources() from public,anon,authenticated,service_role;
grant execute on function private.center_resources(),public.center_resources() to authenticated;

-- Les peticions amb clau de servei reben l'id de context només del servidor.
-- No guardar ni contingut, ni correus, ni identificadors de sessió d'Auth al registre.
create function private.log_center_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  expected text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-publicat-context';
  m private.admin_center_sessions%rowtype;
  item jsonb;
  sid uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if auth.jwt()->>'role'='service_role' then
    if expected is null or expected='normal' then return null; end if;
    select * into m from private.admin_center_sessions where id=expected::uuid and ended_at is null for share;
    if not found or not exists(select from auth.sessions where id=m.session_id and user_id=m.admin_user_id)
      then raise insufficient_privilege; end if;
  elsif sid is not null then
    select * into m from private.admin_center_sessions where session_id=sid and ended_at is null
      and admin_user_id=auth.uid() for share;
    if not found and (expected is null or expected='normal') then return null; end if;
    if not found or (expected is not null and expected<>m.id::text) then raise insufficient_privilege; end if;
  else
    return null;
  end if;
  if m.expires_at<=now() or not exists(select from public.centers where id=m.center_id and is_active)
    or not exists(select from public.users where id=m.admin_user_id and is_active and role='admin_global')
    then raise insufficient_privilege; end if;
  item := case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
  if auth.jwt()->>'role'='service_role' and (
      (item ? 'center_id' and (item->>'center_id')::uuid is distinct from m.center_id)
      or (tg_table_name='centers' and (item->>'id')::uuid<>m.center_id)
      or (tg_table_name='users' and (item->>'role'='admin_global' or to_jsonb(old)->>'role'='admin_global'))
  ) then raise insufficient_privilege; end if;
  insert into public.audit_logs(user_id,action,entity_type,entity_id,details)
    values(m.admin_user_id,'center_mode.'||lower(tg_op),tg_table_name,
      coalesce(item->>'id',item->>'video_id',item->>'feed_id',item->>'center_id')::uuid,
      jsonb_build_object('mode_id',m.id,'center_id',m.center_id,'playlist_id',item->>'playlist_id'));
  return null;
end $$;
revoke all on function private.log_center_change() from public,anon,authenticated,service_role;
do $$
declare t text;
begin
  foreach t in array array['users','centers','display_settings','hashtags','playlist_items',
    'playlists','rss_center_settings','rss_feeds','rss_rotation_order','schedule_overrides',
    'ticker_messages','videos','video_tags','video_hashtags']
  loop
    execute format('create trigger log_center_change after insert or update or delete on public.%I
      for each row execute function private.log_center_change()',t);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;
