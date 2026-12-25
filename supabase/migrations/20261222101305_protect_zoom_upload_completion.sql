BEGIN;

-- Reservar una pujada caducada o rebutjada exclou la confirmació posterior.
ALTER TABLE public.zoom_pending_uploads ADD COLUMN cleanup_started_at timestamptz;

CREATE FUNCTION public.finalize_zoom_upload(p_id uuid, p_actor uuid, p_expected jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  item public.zoom_pending_uploads%ROWTYPE;
  previous text;
BEGIN
  IF NOT EXISTS (SELECT FROM public.users WHERE id = p_actor AND is_active AND role = 'admin_global')
    THEN RETURN false;
  END IF;
  SELECT * INTO item FROM public.zoom_pending_uploads WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR item.created_by_user_id <> p_actor OR item.completed_at IS NOT NULL
    OR item.cleanup_started_at IS NOT NULL OR item.expires_at <= clock_timestamp()
    OR p_expected IS DISTINCT FROM jsonb_build_object(
      'sequence_id', item.sequence_id, 'material_id', item.material_id,
      'upload_kind', item.upload_kind, 'storage_path', item.storage_path,
      'previous_storage_path', item.previous_storage_path, 'mime_type', item.mime_type,
      'size_bytes', item.size_bytes, 'original_file_name', item.original_file_name
    ) THEN RETURN false;
  END IF;

  SELECT cover_storage_path INTO previous FROM public.zoom_sequences
    WHERE id = item.sequence_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR item.expires_at <= clock_timestamp() THEN RETURN false; END IF;
  IF item.upload_kind = 'material' THEN
    UPDATE public.zoom_materials SET upload_status = 'ready'
      WHERE id = item.material_id AND sequence_id = item.sequence_id AND source_kind = 'file'
        AND storage_path = item.storage_path AND upload_status = 'pending'
        AND mime_type = item.mime_type AND size_bytes = item.size_bytes;
  ELSE
    IF previous IS DISTINCT FROM item.previous_storage_path THEN RETURN false; END IF;
    UPDATE public.zoom_sequences SET cover_storage_path = item.storage_path,
      cover_file_name = item.original_file_name, cover_mime_type = item.mime_type,
      cover_size_bytes = item.size_bytes, cover_upload_status = 'ready'
      WHERE id = item.sequence_id AND deleted_at IS NULL;
  END IF;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.zoom_pending_uploads SET completed_at = clock_timestamp()
    WHERE id = item.id AND completed_at IS NULL AND cleanup_started_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'No s’ha pogut confirmar la pujada'; END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION public.claim_zoom_upload_cleanup(p_id uuid, p_path text, p_actor uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  item public.zoom_pending_uploads%ROWTYPE;
BEGIN
  SELECT * INTO item FROM public.zoom_pending_uploads WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR item.completed_at IS NOT NULL OR item.storage_path IS DISTINCT FROM p_path
    OR NOT starts_with(item.storage_path, item.sequence_id::text || '/' || item.upload_kind || '/')
    THEN RETURN false;
  END IF;
  IF p_actor IS NULL THEN
    IF item.expires_at > clock_timestamp() THEN RETURN false; END IF;
  ELSIF item.created_by_user_id <> p_actor OR NOT EXISTS (
    SELECT FROM public.users WHERE id = p_actor AND is_active AND role = 'admin_global'
  ) THEN RETURN false;
  END IF;
  IF EXISTS (SELECT FROM public.zoom_sequences WHERE cover_storage_path = p_path)
    OR EXISTS (SELECT FROM public.zoom_materials WHERE storage_path = p_path AND
      (id IS DISTINCT FROM item.material_id OR sequence_id <> item.sequence_id OR upload_status <> 'pending'))
    OR (item.material_id IS NOT NULL AND NOT EXISTS (
      SELECT FROM public.zoom_materials WHERE id = item.material_id AND sequence_id = item.sequence_id
        AND storage_path = p_path AND upload_status = 'pending' AND source_kind = 'file'
    )) THEN RETURN false;
  END IF;
  UPDATE public.zoom_pending_uploads
    SET cleanup_started_at = clock_timestamp(), expires_at = least(expires_at, clock_timestamp())
    WHERE id = item.id AND (cleanup_started_at IS NULL OR cleanup_started_at < clock_timestamp() - interval '15 minutes');
  RETURN FOUND;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.finalize_zoom_upload(uuid,uuid,jsonb),
  public.claim_zoom_upload_cleanup(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_zoom_upload(uuid,uuid,jsonb),
  public.claim_zoom_upload_cleanup(uuid,text,uuid) TO service_role;

COMMIT;
