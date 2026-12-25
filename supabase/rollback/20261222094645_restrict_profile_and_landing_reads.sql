-- Només si es confirma que els permisos anteriors coincideixen amb els de la versió 47.
-- Restableix també l'accés anterior a dades personals. No executar automàticament.
BEGIN;
DROP POLICY "Limit personal profile reads" ON public.users;
REVOKE ALL PRIVILEGES ON TABLE public.users, public.videos,
  public.playlists, public.playlist_items FROM anon;
GRANT SELECT, INSERT, REFERENCES, TRIGGER, MAINTAIN ON TABLE
  public.users, public.videos, public.playlists, public.playlist_items TO anon;
GRANT DELETE ON TABLE public.users, public.playlists, public.playlist_items TO anon;
GRANT UPDATE ON TABLE public.videos, public.playlists, public.playlist_items TO anon;
COMMIT;
