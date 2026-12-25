-- Només amb les baixes de Vimeo desactivades. No es modifica cap feina.
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER guard_resource_vimeo_links ON public.resources;
DROP FUNCTION private.guard_resource_vimeo_links();

CREATE OR REPLACE FUNCTION public.can_remove_vimeo(p_job_id uuid, p_vimeo_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.media_cleanup_jobs j JOIN public.vimeo_uploads u
      ON u.vimeo_id = j.resource_identifier AND u.video_id = j.video_id
    WHERE j.id = p_job_id AND j.resource_identifier = p_vimeo_id AND u.retired_in IS NOT NULL
      AND j.resource_type = 'vimeo_video' AND j.status = 'pending' AND j.vimeo_state = 'processing'
  )
  AND NOT EXISTS (SELECT 1 FROM public.videos
    WHERE vimeo_id = p_vimeo_id OR strpos(vimeo_url, p_vimeo_id) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.zoom_materials WHERE strpos(external_url, p_vimeo_id) > 0)
  AND NOT EXISTS (SELECT 1 FROM public.rss_items WHERE strpos(link, p_vimeo_id) > 0);
$$;
REVOKE ALL ON FUNCTION public.can_remove_vimeo(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_remove_vimeo(uuid,text) TO service_role;

DROP FUNCTION public.authorize_vimeo_removal(uuid,text);
DROP FUNCTION public.resource_vimeo_ids(jsonb);
NOTIFY pgrst, 'reload schema';
COMMIT;
