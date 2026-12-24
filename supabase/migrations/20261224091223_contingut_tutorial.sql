-- Els tres tutorials requereixen un perfil de professorat o administració.
alter table public.resources
  drop constraint resources_item_check,
  add constraint resources_item_check check (
    not (item ? 'tutorial') or (
      coalesce(item->>'tutorial', '') in ('llistes', 'visor', 'contingut')
      and item @> '{"teachers":true}'::jsonb
    )
  );

insert into public.resources(id, category_id, item) values ('tutorial-contingut', 'cat-0',
  '{"id":"tutorial-contingut","tutorial":"contingut","title":"Com gestionar el contingut",
    "description":"Aprèn a cercar, publicar i compartir vídeos. Revisa les propostes de l’alumnat i demana correccions abans d’aprovar-les.",
    "category":"cat-0","teachers":true,"featured":true,"published":true,"format":"video",
    "created":"2026-12-24T00:00:00Z","duration":222,"cover":false,"author":"Lacenet","center":null}');

update public.resource_revision set revision = revision + 1 where singleton;
