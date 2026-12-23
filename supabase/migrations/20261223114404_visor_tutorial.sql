-- Manté l'accés exclusiu del professorat i l'administració als dos tutorials.
alter table public.resources
  drop constraint resources_item_check,
  add constraint resources_item_check check (
    not (item ? 'tutorial') or (
      coalesce(item->>'tutorial', '') in ('llistes', 'visor')
      and item @> '{"teachers":true}'::jsonb
    )
  );

insert into public.resources(id, category_id, item) values ('tutorial-visor', 'cat-0',
  '{"id":"tutorial-visor","tutorial":"visor","title":"Com configurar el visor",
    "description":"Aprèn a configurar el logotip, la capçalera, el rellotge, els anuncis i la franja de missatges. Comprova el resultat a la pantalla de la biblioteca.",
    "category":"cat-0","teachers":true,"featured":true,"published":true,"format":"video",
    "created":"2026-12-23T00:00:00Z","duration":266,"cover":false,"author":"Lacenet","center":null}');

update public.resource_revision set revision = revision + 1 where singleton;
