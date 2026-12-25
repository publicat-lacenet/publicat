-- Només noves pujades acreditades pel servidor. Cap ompliment retrospectiu.
CREATE TABLE public.vimeo_uploads (
  vimeo_id text PRIMARY KEY CHECK (vimeo_id ~ '^[1-9][0-9]{0,18}$'),
  uploader_id uuid NOT NULL,
  center_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  video_id uuid,
  retired_in xid8
);
ALTER TABLE public.vimeo_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vimeo_uploads FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT (vimeo_id, uploader_id, center_id), SELECT ON public.vimeo_uploads TO service_role;

-- NULL exclou permanentment les feines històriques i els simples enllaços.
ALTER TABLE public.media_cleanup_jobs ADD COLUMN vimeo_state text
  CHECK (vimeo_state IS NULL OR (resource_type = 'vimeo_video'
    AND vimeo_state IN ('ready','processing','blocked','accepted')));

CREATE FUNCTION private.track_vimeo_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.vimeo_id IS NOT DISTINCT FROM OLD.vimeo_id THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE public.vimeo_uploads SET retired_in = pg_catalog.pg_current_xact_id()
    WHERE vimeo_id = OLD.vimeo_id AND video_id = OLD.id AND center_id = OLD.center_id
      AND uploader_id = OLD.uploaded_by_user_id AND retired_in IS NULL
      AND OLD.vimeo_url ~ ('^https://(www[.])?vimeo[.]com/' || vimeo_id || '([/?#]|$)');
  END IF;
  IF TG_OP <> 'DELETE' THEN
    UPDATE public.vimeo_uploads SET video_id = NEW.id
    WHERE vimeo_id = NEW.vimeo_id AND video_id IS NULL AND center_id = NEW.center_id
      AND uploader_id = NEW.uploaded_by_user_id AND uploader_id = auth.uid()
      AND created_at >= now() - interval '24 hours'
      AND NEW.vimeo_url ~ ('^https://(www[.])?vimeo[.]com/' || vimeo_id || '([/?#]|$)');
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.track_vimeo_upload() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER track_vimeo_upload AFTER INSERT OR UPDATE OF vimeo_id OR DELETE ON public.videos
  FOR EACH ROW EXECUTE FUNCTION private.track_vimeo_upload();

-- La baixa o substitució i la inserció a la cua han de ser la mateixa transacció.
CREATE FUNCTION private.qualify_vimeo_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.vimeo_state := NULL;
  IF NEW.resource_type = 'vimeo_video' AND EXISTS (
    SELECT 1 FROM public.vimeo_uploads
    WHERE vimeo_id = NEW.resource_identifier AND video_id = NEW.video_id
      AND retired_in = pg_catalog.pg_current_xact_id()
  ) THEN
    NEW.vimeo_state := 'ready';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.qualify_vimeo_job() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER qualify_vimeo_job BEFORE INSERT ON public.media_cleanup_jobs
  FOR EACH ROW EXECUTE FUNCTION private.qualify_vimeo_job();

-- Última comprovació, amb visibilitat de tots els centres i de qualsevol estat.
CREATE FUNCTION public.can_remove_vimeo(p_job_id uuid, p_vimeo_id text)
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
