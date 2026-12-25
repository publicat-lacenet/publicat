-- Reversió manual exclusiva de 20261221115606_enforce_active_profiles_and_video_permissions. No executar com a migració.
-- Restaura la seguretat anterior, incloses les limitacions documentades.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $policies$
DECLARE
  target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'centers',
    'display_settings',
    'hashtags',
    'notifications',
    'playlist_items',
    'playlists',
    'rss_center_settings',
    'rss_feeds',
    'rss_items',
    'rss_rotation_order',
    'schedule_overrides',
    'tags',
    'ticker_messages',
    'users',
    'video_hashtags',
    'video_tags',
    'videos',
    'zones',
    'zoom_materials',
    'zoom_pending_uploads',
    'zoom_sequence_tags',
    'zoom_sequences'
  ] LOOP
    EXECUTE format(
      'DROP POLICY "Require active application profile" ON public.%I',
      target
    );
  END LOOP;
END;
$policies$;

DROP POLICY "Require active public videos" ON public.videos;

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role
  FROM public.users
  WHERE id = (SELECT auth.uid())
$$;

CREATE OR REPLACE FUNCTION private.current_user_center_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT center_id
  FROM public.users
  WHERE id = (SELECT auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.delete_video_and_queue_cleanup(p_video_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_video public.videos%ROWTYPE;
  v_role public.user_role;
  v_center_id uuid;
BEGIN
  SELECT role, center_id
  INTO v_role, v_center_id
  FROM public.users
  WHERE id = (SELECT auth.uid());

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Perfil d''usuari no trobat';
  END IF;

  IF v_role NOT IN ('editor_profe', 'admin_global') THEN
    RAISE EXCEPTION 'No tens permisos per eliminar aquest vídeo';
  END IF;

  SELECT *
  INTO v_video
  FROM public.videos
  WHERE id = p_video_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vídeo no trobat';
  END IF;

  IF v_role <> 'admin_global' AND v_video.center_id <> v_center_id THEN
    RAISE EXCEPTION 'No tens permisos per eliminar aquest vídeo';
  END IF;

  PERFORM private.delete_video_and_queue_cleanup_internal(p_video_id, 'manual');
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_revision_vimeo_and_queue_cleanup(
  p_video_id uuid,
  p_title text,
  p_description text,
  p_type public.video_type,
  p_vimeo_url text,
  p_vimeo_id text,
  p_vimeo_hash text,
  p_thumbnail_url text,
  p_duration_seconds integer,
  p_frames_urls jsonb,
  p_retention_policy public.video_retention_policy,
  p_delete_on date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_video public.videos%ROWTYPE;
  v_role public.user_role;
  v_frame_url text;
  v_frame_path text;
BEGIN
  SELECT role
  INTO v_role
  FROM public.users
  WHERE id = (SELECT auth.uid());

  IF v_role <> 'editor_alumne' THEN
    RAISE EXCEPTION 'Sense permisos per enviar revisió';
  END IF;

  SELECT *
  INTO v_video
  FROM public.videos
  WHERE id = p_video_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vídeo no trobat';
  END IF;

  IF v_video.status <> 'needs_revision' THEN
    RAISE EXCEPTION 'Només es pot corregir un vídeo en revisió';
  END IF;

  IF v_video.uploaded_by_user_id <> (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Només pots corregir els teus propis vídeos';
  END IF;

  UPDATE public.videos
  SET title = p_title,
      description = p_description,
      type = p_type,
      vimeo_url = p_vimeo_url,
      vimeo_id = p_vimeo_id,
      vimeo_hash = p_vimeo_hash,
      thumbnail_url = p_thumbnail_url,
      duration_seconds = p_duration_seconds,
      frames_urls = COALESCE(p_frames_urls, '[]'::jsonb),
      retention_policy = p_retention_policy,
      delete_on = p_delete_on,
      status = 'pending_approval',
      rejection_comment = NULL,
      rejected_at = NULL,
      rejected_by_user_id = NULL
  WHERE id = p_video_id;

  IF v_video.vimeo_id IS NOT NULL
    AND v_video.vimeo_id <> p_vimeo_id
    AND NOT EXISTS (
      SELECT 1
      FROM public.videos
      WHERE vimeo_id = v_video.vimeo_id
    ) THEN
    INSERT INTO public.media_cleanup_jobs (
      video_id,
      resource_type,
      resource_identifier
    )
    VALUES (
      p_video_id,
      'vimeo_video',
      v_video.vimeo_id
    )
    ON CONFLICT (resource_type, resource_identifier) DO NOTHING;
  END IF;

  FOR v_frame_url IN
    SELECT pg_catalog.jsonb_array_elements_text(
      COALESCE(v_video.frames_urls, '[]'::jsonb)
    )
  LOOP
    v_frame_path := substring(
      v_frame_url FROM '/storage/v1/object/public/announcement-frames/(.+)$'
    );

    IF v_frame_path IS NOT NULL AND v_frame_path <> '' THEN
      INSERT INTO public.media_cleanup_jobs (
        video_id,
        resource_type,
        resource_identifier
      )
      VALUES (
        p_video_id,
        'announcement_frame',
        v_frame_path
      )
      ON CONFLICT (resource_type, resource_identifier) DO NOTHING;
    END IF;
  END LOOP;
END;
$$;

GRANT TRUNCATE ON TABLE
  public.audit_logs,
  public.centers,
  public.display_settings,
  public.guest_access_links,
  public.hashtags,
  public.notifications,
  public.playlist_items,
  public.playlists,
  public.rss_center_settings,
  public.rss_feeds,
  public.rss_items,
  public.rss_rotation_order,
  public.schedule_overrides,
  public.tags,
  public.ticker_messages,
  public.users,
  public.video_hashtags,
  public.video_tags,
  public.videos,
  public.zones
TO anon, authenticated;

GRANT TRUNCATE ON TABLE
  public.zoom_materials,
  public.zoom_pending_uploads,
  public.zoom_sequence_tags,
  public.zoom_sequences
TO authenticated;

GRANT DELETE ON TABLE
  public.videos
TO anon, authenticated;

COMMIT;
