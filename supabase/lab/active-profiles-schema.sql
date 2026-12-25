select json_build_object(
  'attributes', (
    select json_agg(row_to_json(a)) from (
      select c.relname as t, a.attname as col, a.attnotnull as required,
        pg_get_expr(d.adbin, d.adrelid) as default_expr, a.attgenerated as generated
      from pg_class c join pg_attribute a on a.attrelid=c.oid
      left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
      where c.relnamespace='public'::regnamespace and c.relkind='r'
        and a.attnum>0 and not a.attisdropped
    ) a
  ),
  'constraints', (
    select json_agg(row_to_json(s)) from (
      select c.relname as t, k.conname as name, pg_get_constraintdef(k.oid) as def
      from pg_constraint k join pg_class c on k.conrelid=c.oid
      where c.relnamespace='public'::regnamespace and c.relkind='r'
      order by k.contype='f', c.relname, k.conname
    ) s
  ),
  'indexes', (
    select json_agg(pg_get_indexdef(i.indexrelid))
    from pg_index i join pg_class c on i.indrelid=c.oid
    where c.relnamespace='public'::regnamespace and c.relkind='r'
      and not exists(select 1 from pg_constraint k where k.conindid=i.indexrelid and k.contype in ('p','u','x'))
  ),
  'triggers', (
    select json_agg(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on t.tgrelid=c.oid
    where not t.tgisinternal and t.tgenabled='O' and c.relnamespace='public'::regnamespace
  ),
  'trigger_funcs', (
    select json_agg(pg_get_functiondef(p.oid)) from pg_proc p
    where p.oid in (
      select t.tgfoid from pg_trigger t join pg_class c on t.tgrelid=c.oid
      where not t.tgisinternal and t.tgenabled='O' and c.relnamespace='public'::regnamespace
    )
  ),
  'uid', pg_get_functiondef('auth.uid()'::regprocedure)
) as extra;
