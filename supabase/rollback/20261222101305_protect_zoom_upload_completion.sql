BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.zoom_pending_uploads WHERE cleanup_started_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Cal revisar les pujades reservades abans de revertir la migració';
  END IF;
END;
$$;
DROP FUNCTION public.claim_zoom_upload_cleanup(uuid,text,uuid);
DROP FUNCTION public.finalize_zoom_upload(uuid,uuid,jsonb);
ALTER TABLE public.zoom_pending_uploads DROP COLUMN cleanup_started_at;
COMMIT;
