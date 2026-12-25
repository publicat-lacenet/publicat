BEGIN;
SET LOCAL lock_timeout = '5s';

-- La visibilitat no depèn de l'hora d'execució del cron. No cal donar
-- permís a anon per llegir la columna delete_on.
CREATE POLICY "Only show videos within retention" ON public.videos
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (delete_on IS NULL OR delete_on >= (SELECT (pg_catalog.now() AT TIME ZONE 'Europe/Madrid')::date));

-- No accepta cap data ni identificador del client. El bloqueig del vídeo
-- precedeix la comprovació de la FK RESTRICT de ZOOM.
CREATE FUNCTION public.expire_due_videos()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_vimeo_id text;
  v_today date := (pg_catalog.now() AT TIME ZONE 'Europe/Madrid')::date;
  v_deleted integer := 0;
  v_protected integer := 0;
  v_review integer := 0;
BEGIN
  FOR v_id, v_vimeo_id IN
    SELECT id, vimeo_id FROM public.videos
    WHERE delete_on < v_today AND retention_policy IN ('custom_date', 'end_of_school_year')
    ORDER BY delete_on, created_at, id
    FOR UPDATE SKIP LOCKED
  LOOP
    IF EXISTS (SELECT 1 FROM public.zoom_materials WHERE video_id = v_id) THEN
      v_protected := v_protected + 1;
      CONTINUE;
    END IF;

    PERFORM private.delete_video_and_queue_cleanup_internal(v_id, 'expiration');
    v_deleted := v_deleted + 1;
    -- Comptar només les baixes d'aquesta execució. No reclassificar mai
    -- feines antigues ni confondre una retirada del catàleg amb una de Vimeo.
    IF v_vimeo_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.media_cleanup_jobs
      WHERE resource_type = 'vimeo_video' AND resource_identifier = v_vimeo_id
        AND video_id = v_id AND vimeo_state = 'ready' AND status = 'pending'
    ) THEN
      v_review := v_review + 1;
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('deleted', v_deleted, 'protected_zoom', v_protected,
    'vimeo_review', v_review);
END;
$$;
REVOKE ALL ON FUNCTION public.expire_due_videos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_due_videos() TO service_role;

-- Compatibilitat amb la signatura anterior, sense un segon camí de baixa.
CREATE OR REPLACE FUNCTION public.delete_expired_videos()
RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$
  SELECT (public.expire_due_videos() ->> 'deleted')::integer;
$$;
REVOKE ALL ON FUNCTION public.delete_expired_videos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_expired_videos() TO service_role;

COMMIT;
