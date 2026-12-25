BEGIN;
SET LOCAL lock_timeout = '5s';

-- El mateix criteri per llegir i per desar, sense filtrar pel centre, l'estat
-- de publicació, el format de la fitxa ni la visibilitat de la categoria.
CREATE FUNCTION public.resource_vimeo_ids(p_item jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT ARRAY(
    SELECT DISTINCT clip FROM (
      -- El camí identifica el vídeo. Un hash privat o un paràmetre pot ser numèric.
      SELECT (regexp_match(btrim(link),
        '^https?://(?:[a-z0-9-]+[.])*vimeo[.]com[.]?(?::[0-9]+)?/' ||
        '(?:video/|manage/videos/|(?:channels|ondemand)/[^/?#]+/|[^/?#]+/review/|' ||
        '(?:groups|album|showcase)/[^/?#]+/videos?/)?0*([1-9][0-9]{0,18})(?:[/?#]|$)',
        'i'))[1] AS clip
      FROM (VALUES (p_item->>'url'), (p_item->>'player')) AS links(link)
    ) AS ids WHERE clip IS NOT NULL ORDER BY clip
  )
$$;
REVOKE ALL ON FUNCTION public.resource_vimeo_ids(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resource_vimeo_ids(jsonb) TO service_role;

-- El servidor ja ha reservat i confirmat 'processing' en una transacció anterior.
-- Serialitzem la darrera lectura amb les altes d'enllaços al mateix identificador.
-- La consulta posterior al bloqueig ha de veure les escriptures acabades d'acceptar.
CREATE FUNCTION public.authorize_vimeo_removal(p_job_id uuid, p_vimeo_id text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_job_id IS NULL OR p_vimeo_id IS NULL OR p_vimeo_id !~ '^[1-9][0-9]{0,18}$' THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('resource-vimeo:' || p_vimeo_id, 0));
  RETURN EXISTS (
    SELECT 1 FROM public.media_cleanup_jobs j JOIN public.vimeo_uploads u
      ON u.vimeo_id = j.resource_identifier AND u.video_id = j.video_id
    WHERE j.id = p_job_id AND j.resource_identifier = p_vimeo_id AND u.retired_in IS NOT NULL
      AND j.resource_type = 'vimeo_video' AND j.status = 'pending' AND j.vimeo_state = 'processing'
  )
  AND NOT EXISTS (SELECT 1 FROM public.videos
    WHERE vimeo_id = p_vimeo_id OR strpos(vimeo_url, p_vimeo_id) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.zoom_materials WHERE strpos(external_url, p_vimeo_id) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.rss_items WHERE strpos(link, p_vimeo_id) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.resources r
    WHERE p_vimeo_id = ANY(public.resource_vimeo_ids(r.item)));
END;
$$;

-- El nom anterior també aplica la protecció. El servidor nou exigeix la nova
-- RPC explícitament perquè, si falta la migració, no autoritzi cap baixa.
CREATE OR REPLACE FUNCTION public.can_remove_vimeo(p_job_id uuid, p_vimeo_id text)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.authorize_vimeo_removal(p_job_id, p_vimeo_id)
$$;
REVOKE ALL ON FUNCTION public.authorize_vimeo_removal(uuid,text), public.can_remove_vimeo(uuid,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_vimeo_removal(uuid,text), public.can_remove_vimeo(uuid,text)
  TO service_role;

-- Si la baixa ha començat, cap recurs pot adquirir l'enllaç durant la
-- petició a Vimeo. Es pot continuar editant o desvinculant un ús anterior.
CREATE FUNCTION private.guard_resource_vimeo_links() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  clip text;
  previous_ids text[] := ARRAY[]::text[];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    previous_ids := public.resource_vimeo_ids(OLD.item);
  END IF;
  FOREACH clip IN ARRAY public.resource_vimeo_ids(NEW.item) LOOP
    CONTINUE WHEN clip = ANY(previous_ids);
    PERFORM pg_advisory_xact_lock(hashtextextended('resource-vimeo:' || clip, 0));
    IF EXISTS (
      SELECT 1 FROM public.vimeo_uploads u JOIN public.media_cleanup_jobs j
        ON j.resource_identifier = u.vimeo_id AND j.video_id = u.video_id
      WHERE u.vimeo_id = clip AND u.retired_in IS NOT NULL
        AND j.resource_type = 'vimeo_video' AND j.vimeo_state IN ('processing', 'accepted')
    ) THEN
      RAISE EXCEPTION 'No es pot vincular aquest vídeo de Vimeo' USING ERRCODE = 'PV001';
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_resource_vimeo_links() FROM PUBLIC, anon, authenticated, service_role;
-- AFTER permet distingir la inserció de l'actualització en un INSERT ... ON CONFLICT.
CREATE TRIGGER guard_resource_vimeo_links
  AFTER INSERT OR UPDATE OF item ON public.resources
  FOR EACH ROW EXECUTE FUNCTION private.guard_resource_vimeo_links();

NOTIFY pgrst, 'reload schema';
COMMIT;
