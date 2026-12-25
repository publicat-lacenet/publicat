BEGIN;

-- Se suma a la política de perfil actiu i no amplia les polítiques permissives.
CREATE POLICY "Limit personal profile reads" ON public.users
AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  id = (SELECT auth.uid())
  OR (SELECT private.current_user_role()) = 'admin_global'
  OR (
    (SELECT private.current_user_role()) = 'editor_profe'
    AND center_id = (SELECT private.current_user_center_id())
  )
);

-- Les polítiques de fila continuen filtrant la llista i els vídeos visibles.
-- Inclou les claus de la relació de PostgREST i les columnes dels filtres.
REVOKE ALL PRIVILEGES ON TABLE public.users, public.videos,
  public.playlists, public.playlist_items FROM anon;
GRANT SELECT (id, name, kind, center_id, is_active) ON public.playlists TO anon;
GRANT SELECT (playlist_id, video_id, position) ON public.playlist_items TO anon;
GRANT SELECT (id, title, vimeo_url, vimeo_id, vimeo_hash, thumbnail_url,
  duration_seconds, is_active, status, is_shared_with_other_centers) ON public.videos TO anon;

COMMIT;
