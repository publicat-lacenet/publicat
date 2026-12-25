select json_build_object(
  'funcs', (
    select json_agg(item) from (
      select n.nspname,proname,pg_get_functiondef(p.oid) def,
        has_function_privilege('authenticated',p.oid,'execute') auth,
        has_function_privilege('anon',p.oid,'execute') anon,
        has_function_privilege('service_role',p.oid,'execute') service
      from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace
      where n.nspname in ('private','public') and proname in (
        'current_user_role','current_user_center_id','set_zoom_featured','delete_video_and_queue_cleanup','replace_revision_vimeo_and_queue_cleanup')
    ) item
  ),
  'policies', (
    select json_agg(item) from (
      select tablename,policyname,permissive,roles,cmd,qual,with_check
      from pg_policies
      where schemaname='public'
      order by tablename,policyname
    ) item
  ),
  'cols', (
    select json_agg(item) from (
      select c.relname as t,a.attname as col,format_type(a.atttypid,a.atttypmod) typ,c.relrowsecurity rls
      from pg_class c
      join pg_attribute a on a.attrelid=c.oid
      where c.relnamespace='public'::regnamespace and c.relkind='r' and a.attnum>0 and not a.attisdropped
      order by c.relname,a.attnum
    ) item
  ),
  'enums', (
    select json_agg(item) from (
      select t.typname, array_agg(e.enumlabel order by e.enumsortorder) labels
      from pg_type t
      join pg_enum e on e.enumtypid=t.oid
      where t.typnamespace='public'::regnamespace
      group by t.typname
    ) item
  ),
  'grants', (
    select json_agg(item) from (
      select c.relname as table_name,r.rolname as grantee,p.privilege_type
      from pg_class c
      cross join lateral aclexplode(c.relacl) p
      join pg_roles r on r.oid=p.grantee
      where c.relnamespace='public'::regnamespace and c.relkind='r' and r.rolname in ('anon','authenticated','service_role')
      order by 1,2,3
    ) item
  ),
  'cg', (
    select json_agg(item) from (
      select c.relname t,a.attname col,r.rolname grantee,p.privilege_type
      from pg_attribute a
      join pg_class c on c.oid=a.attrelid
      cross join lateral aclexplode(a.attacl) p
      join pg_roles r on r.oid=p.grantee
      where c.relnamespace='public'::regnamespace and c.relkind='r' and r.rolname in ('anon','authenticated','service_role')
    ) item
  )
) as catalog;
