begin;
set local lock_timeout = '5s';

-- Cada mostra és l'acumulat que ha comunicat Vimeo, mai una suma amb daily_plays.
create table private.vimeo_daily_views (
  day date not null,
  synced_at timestamptz not null default now(),
  vimeo_id text not null,
  video_id uuid not null,
  center_id uuid not null references public.centers(id) on delete cascade,
  plays bigint not null check (plays >= 0),
  primary key (day,vimeo_id)
);
alter table private.vimeo_daily_views enable row level security;
revoke all on private.vimeo_daily_views from public,anon,authenticated,service_role;

-- El servidor envia només comptadors de la biblioteca pròpia, indexats per ID de Vimeo.
-- El rol de servei no necessita accés general a l'esquema privat.
create function public.save_vimeo_statistics(p_plays jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Europe/Madrid')::date;
  result jsonb;
begin
  if jsonb_typeof(p_plays) is distinct from 'object' then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(23114539);
  if not exists (select from private.vimeo_daily_views where day=today) then
    -- Si s'ha afegit dues vegades el mateix vídeo, preval la primera alta.
    insert into private.vimeo_daily_views(day,vimeo_id,video_id,center_id,plays)
    select distinct on (v.vimeo_id) today,v.vimeo_id,v.id,v.center_id,(p_plays->>v.vimeo_id)::bigint
    from public.videos v join public.centers c on c.id=v.center_id and c.is_active
    where v.status='published' and v.is_active and v.type='content' and p_plays ? v.vimeo_id
    order by v.vimeo_id,v.created_at,v.id;
    if not found then raise exception 'La biblioteca no coincideix amb el catàleg'; end if;
  end if;
  select jsonb_build_object('day',today,'videos',count(*),'plays',sum(plays))
    into result from private.vimeo_daily_views where day=today;
  return result;
end $$;
revoke all on function public.save_vimeo_statistics(jsonb) from public,anon,authenticated;
grant execute on function public.save_vimeo_statistics(jsonb) to service_role;

create function private.vimeo_statistics() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  last_day date;
begin
  if private.work_profile()->>'role' is distinct from 'admin_global' then
    raise insufficient_privilege;
  end if;
  select max(day) into last_day from private.vimeo_daily_views;
  if last_day is null then return null; end if;
  return (
    with latest as (
      select d.center_id,d.plays,v.title,v.id from private.vimeo_daily_views d
        join public.centers c on c.id=d.center_id and c.is_active
        join public.videos v on v.id=d.video_id and v.vimeo_id=d.vimeo_id and v.center_id=d.center_id
      where d.day=last_day and v.status='published' and v.is_active and v.type='content'
    ), grouped as (
      select center_id as id,count(*) as videos,count(*) filter(where plays>0) as viewed,sum(plays) as plays
      from latest group by center_id
    ), best as (
      select center_id as center,title,plays,id from latest where plays>0
      order by plays desc,title,id limit 10
    ), evolution as (
      select day,sum(plays) as plays,count(*) as videos
      from private.vimeo_daily_views where day>last_day-30 group by day
    )
    select jsonb_build_object(
      'day',last_day,
      'syncedAt',(select max(synced_at) from private.vimeo_daily_views where day=last_day),
      'centers',coalesce((select jsonb_agg(g) from grouped g),'[]'::jsonb),
      'top',coalesce((select jsonb_agg(b order by plays desc,title,id) from best b),'[]'::jsonb),
      'history',(select jsonb_agg(e order by day) from evolution e)
    )
  );
end $$;
create function public.vimeo_statistics() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.vimeo_statistics() $$;
revoke all on function private.vimeo_statistics(),public.vimeo_statistics() from public,anon,authenticated,service_role;
grant execute on function private.vimeo_statistics(),public.vimeo_statistics() to authenticated;
commit;
