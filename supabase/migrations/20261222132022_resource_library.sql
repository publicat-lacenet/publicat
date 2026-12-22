-- Biblioteca editorial global. L'API comprova auth.getUser() i torna a validar el perfil a les RPC.
create table public.resource_categories (
  id text primary key,
  name text not null check (length(btrim(name)) between 1 and 60),
  position integer not null,
  active boolean not null default true
);
create table public.resources (
  id text primary key,
  category_id text not null references public.resource_categories(id),
  item jsonb not null check (jsonb_typeof(item) = 'object' and item->>'id' = id and item->>'category' = category_id),
  check (not (item ? 'tutorial') or (item->>'tutorial' = 'llistes' and item->>'teachers' = 'true'))
);
create index resources_category on public.resources(category_id);
create table public.resource_revision (
  singleton boolean primary key default true check(singleton),
  revision integer not null default 0
);
create table public.resource_uploads (
  path text primary key,
  owner_id uuid not null,
  name text not null,
  mime text not null,
  bytes integer not null check (bytes between 1 and 52428800),
  kind text not null check (kind in ('file','cover')),
  state text not null default 'pending' check (state in ('pending','attached','retired')),
  expires_at timestamptz not null default now() + interval '2 hours'
);
create index resource_uploads_expiry on public.resource_uploads(state,expires_at);

alter table public.resource_categories enable row level security;
alter table public.resources enable row level security;
alter table public.resource_revision enable row level security;
alter table public.resource_uploads enable row level security;
revoke all on public.resource_categories, public.resources, public.resource_revision, public.resource_uploads from public, anon, authenticated;
grant select,insert,update,delete on public.resource_categories, public.resources, public.resource_revision, public.resource_uploads to service_role;

insert into public.resource_revision default values;
insert into public.resource_categories(id,name,position) values
 ('cat-0','Tutorials de PUBLI*CAT',1), ('cat-1','Maleta pedagògica',2),
 ('cat-2','Producció audiovisual',3), ('cat-3','Suport lingüístic',4),
 ('cat-4','Materials didàctics',5), ('cat-5','Eines i aplicacions',6), ('cat-6','Altres',7);
insert into public.resources(id,category_id,item) values ('tutorial-llistes','cat-0',
  '{"id":"tutorial-llistes","tutorial":"llistes","title":"Com gestionar les llistes de reproducció",
    "description":"Aprèn a crear, editar i organitzar les llistes de reproducció del teu centre.",
    "category":"cat-0","teachers":true,"featured":true,"published":true,"format":"video",
    "created":"2026-12-22T00:00:00Z","duration":316,"cover":false,"author":"Lacenet","center":null}');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('resources','resources',false,52428800,array[
  'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.oasis.opendocument.text','application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.oasis.opendocument.presentation',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.spreadsheet','image/png','image/jpeg','image/webp',
  'audio/mpeg','audio/wav','audio/ogg','video/mp4','video/webm','video/quicktime','application/zip'
]);

create function public.resource_library_read(p_actor uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'revision', s.revision,
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) - 'position' order by c.position),'[]')
                   from public.resource_categories c where c.active or u.role = 'admin_global'),
    'resources', (select coalesce(jsonb_agg(r.item),'[]') from public.resources r
                  join public.resource_categories c on c.id=r.category_id
                  where u.role = 'admin_global' or (c.active and r.item->>'published'='true'
                    and (u.role = 'editor_profe' or (r.item->>'teachers'='false' and not (r.item ? 'tutorial')))))
  )
  from public.resource_revision s, public.users u
  where u.id=p_actor and u.is_active and (u.role='admin_global' or
    (u.role in ('editor_profe','editor_alumne') and u.center_id is not null))
$$;

-- Una sola escriptura per revisió. El tiquet passa a adjunt dins la mateixa transacció.
create function public.resource_library_write(p_actor uuid, p_revision integer, p_categories jsonb,
  p_id text, p_item jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  next_revision integer;
  previous jsonb;
  part text;
  new_path text;
  old_path text;
begin
  if not exists (select 1 from public.users where id=p_actor and is_active and role='admin_global') then
    raise insufficient_privilege;
  end if;
  update public.resource_revision set revision=revision+1 where revision=p_revision returning revision into next_revision;
  if not found then return null; end if;
  if p_categories is not null then
    insert into public.resource_categories(id,name,position,active)
      select c->>'id', c->>'name', ord::integer, (c->>'active')::boolean
      from jsonb_array_elements(p_categories) with ordinality as items(c,ord)
      on conflict (id) do update set name=excluded.name, position=excluded.position, active=excluded.active;
    delete from public.resource_categories where id not in (select c->>'id' from jsonb_array_elements(p_categories) c);
  else
    select item into previous from public.resources where id=p_id;
    foreach part in array array['file','poster'] loop
      old_path := previous->part->>'key';
      new_path := p_item->part->>'key';
      if new_path is distinct from old_path then
        if new_path is not null then
          update public.resource_uploads set state='attached'
          where path=new_path and owner_id=p_actor and state='pending' and expires_at>now()
            and kind=(case when part='file' then 'file' else 'cover' end)
            and bytes=(p_item->part->>'bytes')::integer and mime=p_item->part->>'mime';
          if not found then raise exception 'invalid upload'; end if;
        end if;
        if old_path is not null then
          update public.resource_uploads set state='retired' where path=old_path and state='attached';
        end if;
      end if;
    end loop;
    if p_item is null then
      delete from public.resources where id=p_id;
    else
      insert into public.resources(id,category_id,item) values(p_id,p_item->>'category',p_item)
        on conflict (id) do update set category_id=excluded.category_id,item=excluded.item;
    end if;
  end if;
  return next_revision;
end $$;

revoke all on function public.resource_library_read(uuid), public.resource_library_write(uuid,integer,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.resource_library_read(uuid), public.resource_library_write(uuid,integer,jsonb,text,jsonb) to service_role;
