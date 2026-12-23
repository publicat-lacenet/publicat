-- La baixa d'un vídeo no esborra l'activitat del centre.
begin;
set local lock_timeout = '5s';

create table private.video_publications (
  video_id uuid primary key,
  center_id uuid not null references public.centers(id) on delete cascade,
  day date not null,
  estimated boolean not null default false
);
create index video_publications_day on private.video_publications(day, center_id);

create table private.daily_plays (
  day date not null,
  center_id uuid not null references public.centers(id) on delete cascade,
  manual integer not null default 0,
  screen integer not null default 0,
  primary key (day, center_id)
);
-- Només per descartar repeticions immediates. No es desa l'usuari al recompte.
create table private.play_guard (
  session_id uuid not null, video_id uuid not null, screen boolean not null,
  seen_at timestamptz not null default now(),
  primary key (session_id,video_id,screen)
);
create index play_guard_recent on private.play_guard(seen_at);
alter table private.video_publications enable row level security;
alter table private.daily_plays enable row level security;
alter table private.play_guard enable row level security;
revoke all on private.video_publications, private.daily_plays, private.play_guard
  from public, anon, authenticated, service_role;

create function private.register_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into private.video_publications(video_id,center_id,day)
    values(new.id,new.center_id,(now() at time zone 'Europe/Madrid')::date)
    on conflict do nothing;
  return new;
end $$;
revoke all on function private.register_publication() from public,anon,authenticated,service_role;
create trigger register_publication after insert or update of status,type,is_active on public.videos
  for each row when (new.status='published' and new.type='content' and new.is_active)
  execute function private.register_publication();

insert into private.video_publications(video_id,center_id,day,estimated)
select id,center_id,(coalesce(approved_at,created_at) at time zone 'Europe/Madrid')::date,approved_at is null
from public.videos where status='published' and type='content' and is_active;

create function private.record_video_play(p_video uuid,p_screen boolean) returns void
language plpgsql security definer set search_path='' as $$
declare
  profile jsonb := private.work_profile();
  viewer uuid := (profile->>'center_id')::uuid;
  sid uuid := (auth.jwt()->>'session_id')::uuid;
  owner_id uuid;
begin
  if sid is null or p_screen is null or (profile->>'role') is null
     or (not p_screen and profile->>'role'='display') then
    raise insufficient_privilege;
  end if;
  select v.center_id into owner_id from public.videos v
    where v.id=p_video and v.status='published' and v.type='content' and v.is_active
      and (v.center_id=viewer or v.is_shared_with_other_centers or profile->>'role'='admin_global')
      and (not p_screen or exists (
        select from public.playlist_items i join public.playlists p on p.id=i.playlist_id
        where i.video_id=v.id and p.is_active and p.center_id=viewer and p.kind not in ('global','announcements')
      ));
  if not found then return; end if;
  delete from private.play_guard where seen_at < now() - interval '1 minute';
  insert into private.play_guard(session_id,video_id,screen) values(sid,p_video,p_screen)
    on conflict(session_id,video_id,screen) do update set seen_at=now()
    where private.play_guard.seen_at <= now() - case when p_screen then interval '2 seconds' else interval '1 minute' end;
  if not found then return; end if;
  insert into private.daily_plays(day,center_id,manual,screen)
    values((now() at time zone 'Europe/Madrid')::date,owner_id,(not p_screen)::int,p_screen::int)
    on conflict(day,center_id) do update set manual=private.daily_plays.manual+excluded.manual,
      screen=private.daily_plays.screen+excluded.screen;
end $$;

create function private.center_statistics() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
begin
  if private.work_profile()->>'role' is distinct from 'admin_global' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'today',today,
    'trackingSince',date '2026-12-23',
    'centers',coalesce((
      with catalog as (
        select v.center_id,count(distinct v.id) shared,
          count(distinct v.id) filter(where other.id is not null) reused
        from public.videos v
        left join public.playlist_items i on i.video_id=v.id
        left join public.playlists p on p.id=i.playlist_id and p.is_active and p.kind <> 'global'
        left join public.centers other on other.id=p.center_id and other.is_active and other.id<>v.center_id
        where v.is_active and v.type='content' and v.status='published' and v.is_shared_with_other_centers
        group by v.center_id
      )
      select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'zone',coalesce(z.name,'Sense zona'),
        'shared',coalesce(k.shared,0),'reused',coalesce(k.reused,0)) order by c.name,c.id)
      from public.centers c left join public.zones z on z.id=c.zone_id
        left join catalog k on k.center_id=c.id where c.is_active
    ),'[]'::jsonb),
    'days',coalesce((
      with pubs as (
        select center_id,day,count(*) videos,bool_or(estimated) estimated
        from private.video_publications where day between today-366 and today group by center_id,day
      ), plays as (select * from private.daily_plays where day between today-366 and today)
      select jsonb_agg(jsonb_build_object('id',center_id,'day',day,'videos',coalesce(videos,0),
        'estimated',coalesce(estimated,false),'manual',coalesce(manual,0),'screen',coalesce(screen,0)))
      from pubs full join plays using(center_id,day)
    ),'[]'::jsonb),
    'vimeo', (select jsonb_build_object('ready',count(*) filter(where vimeo_state='ready'),
      'review',count(*) filter(where vimeo_state='blocked' or
        (vimeo_state='processing' and updated_at < now() - interval '15 minutes')))
      from public.media_cleanup_jobs where resource_type='vimeo_video' and status='pending')
  );
end $$;

create function public.center_statistics() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.center_statistics() $$;
create function public.record_video_play(p_video uuid,p_screen boolean) returns void
language sql security invoker set search_path='' as $$ select private.record_video_play(p_video,p_screen) $$;

revoke all on function public.center_statistics(),private.center_statistics(),
  public.record_video_play(uuid,boolean),private.record_video_play(uuid,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.center_statistics(),private.center_statistics(),
  public.record_video_play(uuid,boolean),private.record_video_play(uuid,boolean) to authenticated;
commit;
