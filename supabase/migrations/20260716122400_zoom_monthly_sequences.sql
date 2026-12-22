-- Mòdul ZOOM del mes: seqüències didàctiques mensuals, materials i Storage privat.

BEGIN;

CREATE TABLE public.zoom_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text,
  summary text NOT NULL,
  context_text text NOT NULL,
  objectives_text text NOT NULL,
  activities_text text NOT NULL,
  recommendations_text text NOT NULL,
  duration_text text,
  publication_month date NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  education_level text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  is_featured boolean NOT NULL DEFAULT false,
  cover_storage_path text,
  cover_file_name text,
  cover_mime_type text,
  cover_size_bytes bigint,
  cover_upload_status text NOT NULL DEFAULT 'missing',
  created_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  storage_deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zoom_sequences_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT zoom_sequences_text_not_blank CHECK (
    btrim(summary) <> ''
    AND btrim(context_text) <> ''
    AND btrim(objectives_text) <> ''
    AND btrim(activities_text) <> ''
    AND btrim(recommendations_text) <> ''
  ),
  CONSTRAINT zoom_sequences_month_start CHECK (
    publication_month = date_trunc('month', publication_month)::date
    AND starts_on = publication_month
    AND ends_on = (publication_month + interval '1 month - 1 day')::date
  ),
  CONSTRAINT zoom_sequences_level CHECK (
    education_level IN ('cicle_superior_primaria', 'secundaria', 'ambdos')
  ),
  CONSTRAINT zoom_sequences_status CHECK (
    status IN ('draft', 'published', 'archived')
  ),
  CONSTRAINT zoom_sequences_cover_status CHECK (
    cover_upload_status IN ('missing', 'pending', 'ready')
  ),
  CONSTRAINT zoom_sequences_cover_consistency CHECK (
    (
      cover_upload_status = 'missing'
      AND cover_storage_path IS NULL
      AND cover_file_name IS NULL
      AND cover_mime_type IS NULL
      AND cover_size_bytes IS NULL
    )
    OR
    (
      cover_upload_status IN ('pending', 'ready')
      AND cover_storage_path IS NOT NULL
      AND cover_file_name IS NOT NULL
      AND cover_mime_type IN ('image/png', 'image/jpeg', 'image/webp')
      AND cover_size_bytes BETWEEN 1 AND 5242880
    )
  ),
  CONSTRAINT zoom_sequences_published_at CHECK (
    (status = 'draft' AND published_at IS NULL AND is_featured = false)
    OR
    (status IN ('published', 'archived') AND published_at IS NOT NULL)
  )
);

CREATE TABLE public.zoom_sequence_tags (
  sequence_id uuid NOT NULL REFERENCES public.zoom_sequences(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE RESTRICT,
  PRIMARY KEY (sequence_id, tag_id)
);

CREATE TABLE public.zoom_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_id uuid NOT NULL REFERENCES public.zoom_sequences(id) ON DELETE CASCADE,
  category text NOT NULL,
  source_kind text NOT NULL,
  video_id uuid REFERENCES public.videos(id) ON DELETE RESTRICT,
  external_url text,
  storage_path text,
  original_file_name text,
  mime_type text,
  size_bytes bigint,
  upload_status text NOT NULL DEFAULT 'ready',
  title text NOT NULL,
  description text,
  position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zoom_materials_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT zoom_materials_category CHECK (
    category IN ('video', 'document', 'image', 'activity', 'link')
  ),
  CONSTRAINT zoom_materials_source_kind CHECK (
    source_kind IN ('catalog_video', 'file', 'external_url')
  ),
  CONSTRAINT zoom_materials_upload_status CHECK (
    upload_status IN ('pending', 'ready')
  ),
  CONSTRAINT zoom_materials_position CHECK (position >= 0),
  CONSTRAINT zoom_materials_source_consistency CHECK (
    (
      source_kind = 'catalog_video'
      AND category = 'video'
      AND video_id IS NOT NULL
      AND external_url IS NULL
      AND storage_path IS NULL
      AND original_file_name IS NULL
      AND mime_type IS NULL
      AND size_bytes IS NULL
      AND upload_status = 'ready'
    )
    OR
    (
      source_kind = 'external_url'
      AND category = 'link'
      AND video_id IS NULL
      AND external_url ~* '^https?://'
      AND storage_path IS NULL
      AND original_file_name IS NULL
      AND mime_type IS NULL
      AND size_bytes IS NULL
      AND upload_status = 'ready'
    )
    OR
    (
      source_kind = 'file'
      AND category IN ('document', 'image', 'activity')
      AND video_id IS NULL
      AND external_url IS NULL
      AND storage_path IS NOT NULL
      AND original_file_name IS NOT NULL
      AND mime_type IN (
        'application/pdf',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.oasis.opendocument.text',
        'image/png',
        'image/jpeg',
        'image/webp'
      )
      AND size_bytes BETWEEN 1 AND 20971520
    )
  )
);

CREATE TABLE public.zoom_pending_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_id uuid NOT NULL REFERENCES public.zoom_sequences(id) ON DELETE CASCADE,
  material_id uuid REFERENCES public.zoom_materials(id) ON DELETE CASCADE,
  upload_kind text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  previous_storage_path text,
  original_file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  created_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zoom_pending_uploads_kind CHECK (
    upload_kind IN ('cover', 'material')
  ),
  CONSTRAINT zoom_pending_uploads_target CHECK (
    (upload_kind = 'cover' AND material_id IS NULL)
    OR
    (upload_kind = 'material' AND material_id IS NOT NULL)
  )
);

CREATE INDEX idx_zoom_sequences_archive
  ON public.zoom_sequences (ends_on DESC, publication_month DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_zoom_sequences_status_dates
  ON public.zoom_sequences (status, starts_on, ends_on)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uq_zoom_featured_published
  ON public.zoom_sequences (is_featured)
  WHERE is_featured = true AND status = 'published' AND deleted_at IS NULL;

CREATE INDEX idx_zoom_sequence_tags_tag
  ON public.zoom_sequence_tags (tag_id, sequence_id);

CREATE UNIQUE INDEX uq_zoom_material_position
  ON public.zoom_materials (sequence_id, position);

CREATE INDEX idx_zoom_materials_sequence
  ON public.zoom_materials (sequence_id, position);

CREATE INDEX idx_zoom_pending_uploads_expiry
  ON public.zoom_pending_uploads (expires_at)
  WHERE completed_at IS NULL;

CREATE OR REPLACE FUNCTION private.validate_zoom_sequence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.publication_month := date_trunc('month', NEW.publication_month)::date;
  NEW.starts_on := NEW.publication_month;
  NEW.ends_on := (NEW.publication_month + interval '1 month - 1 day')::date;
  NEW.updated_at := now();

  IF NEW.status = 'published' THEN
    IF NEW.cover_upload_status <> 'ready' THEN
      RAISE EXCEPTION 'Cal una imatge de portada completada abans de publicar';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.zoom_sequence_tags
      WHERE sequence_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Cal seleccionar almenys una etiqueta global';
    END IF;

    NEW.published_at := COALESCE(NEW.published_at, now());
  ELSIF NEW.status = 'archived' THEN
    NEW.is_featured := false;
    NEW.published_at := COALESCE(NEW.published_at, now());
  ELSE
    NEW.is_featured := false;
    NEW.published_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.validate_zoom_sequence()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tr_validate_zoom_sequence
  BEFORE INSERT OR UPDATE
  ON public.zoom_sequences
  FOR EACH ROW
  EXECUTE FUNCTION private.validate_zoom_sequence();

CREATE OR REPLACE FUNCTION private.validate_zoom_material()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_file_count integer;
  v_total_size bigint;
BEGIN
  IF NEW.source_kind = 'catalog_video' AND NOT EXISTS (
    SELECT 1
    FROM public.videos
    WHERE id = NEW.video_id
      AND is_active = true
      AND status = 'published'
      AND is_shared_with_other_centers = true
  ) THEN
    RAISE EXCEPTION 'El vídeo ha d''estar publicat, actiu i compartit';
  END IF;

  SELECT
    count(*) FILTER (WHERE source_kind = 'file'),
    COALESCE(sum(size_bytes) FILTER (WHERE source_kind = 'file'), 0)
  INTO v_file_count, v_total_size
  FROM public.zoom_materials
  WHERE sequence_id = NEW.sequence_id
    AND id <> NEW.id;

  IF NEW.source_kind = 'file' THEN
    v_file_count := v_file_count + 1;
    v_total_size := v_total_size + NEW.size_bytes;
  END IF;

  SELECT v_total_size + COALESCE(cover_size_bytes, 0)
  INTO v_total_size
  FROM public.zoom_sequences
  WHERE id = NEW.sequence_id;

  IF v_file_count > 20 THEN
    RAISE EXCEPTION 'Una seqüència no pot tenir més de 20 fitxers';
  END IF;

  IF v_total_size > 209715200 THEN
    RAISE EXCEPTION 'Els fitxers de la seqüència no poden superar els 200 MB';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.validate_zoom_material()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tr_validate_zoom_material
  BEFORE INSERT OR UPDATE
  ON public.zoom_materials
  FOR EACH ROW
  EXECUTE FUNCTION private.validate_zoom_material();

CREATE OR REPLACE FUNCTION public.set_zoom_featured(p_sequence_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = (SELECT auth.uid())
      AND role = 'admin_global'
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'No tens permisos per destacar aquesta seqüència';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.zoom_sequences
    WHERE id = p_sequence_id
      AND status = 'published'
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'La seqüència ha d''estar publicada';
  END IF;

  UPDATE public.zoom_sequences
  SET is_featured = false
  WHERE is_featured = true;

  UPDATE public.zoom_sequences
  SET is_featured = true
  WHERE id = p_sequence_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_zoom_featured(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_zoom_featured(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.archive_expired_zoom_sequences()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_today date := (now() AT TIME ZONE 'Europe/Madrid')::date;
BEGIN
  UPDATE public.zoom_sequences
  SET status = 'archived',
      is_featured = false,
      updated_at = now()
  WHERE status = 'published'
    AND deleted_at IS NULL
    AND ends_on < v_today;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_expired_zoom_sequences()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_expired_zoom_sequences()
  TO service_role;

ALTER TABLE public.zoom_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zoom_sequence_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zoom_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zoom_pending_uploads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Zoom published content is readable by non-display users"
ON public.zoom_sequences
FOR SELECT
TO authenticated
USING (
  private.current_user_role() IN (
    'admin_global'::public.user_role,
    'editor_profe'::public.user_role,
    'editor_alumne'::public.user_role
  )
  AND deleted_at IS NULL
  AND (
    status IN ('published', 'archived')
    OR private.current_user_role() = 'admin_global'::public.user_role
  )
);

CREATE POLICY "Zoom sequences are manageable by admin_global"
ON public.zoom_sequences
FOR ALL
TO authenticated
USING (private.current_user_role() = 'admin_global'::public.user_role)
WITH CHECK (private.current_user_role() = 'admin_global'::public.user_role);

CREATE POLICY "Zoom tags are readable with their sequence"
ON public.zoom_sequence_tags
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.zoom_sequences
    WHERE id = zoom_sequence_tags.sequence_id
  )
);

CREATE POLICY "Zoom tags are manageable by admin_global"
ON public.zoom_sequence_tags
FOR ALL
TO authenticated
USING (private.current_user_role() = 'admin_global'::public.user_role)
WITH CHECK (private.current_user_role() = 'admin_global'::public.user_role);

CREATE POLICY "Zoom materials are readable with their sequence"
ON public.zoom_materials
FOR SELECT
TO authenticated
USING (
  upload_status = 'ready'
  AND
  EXISTS (
    SELECT 1
    FROM public.zoom_sequences
    WHERE id = zoom_materials.sequence_id
  )
);

CREATE POLICY "Zoom materials are manageable by admin_global"
ON public.zoom_materials
FOR ALL
TO authenticated
USING (private.current_user_role() = 'admin_global'::public.user_role)
WITH CHECK (private.current_user_role() = 'admin_global'::public.user_role);

CREATE POLICY "Zoom pending uploads are manageable by admin_global"
ON public.zoom_pending_uploads
FOR ALL
TO authenticated
USING (private.current_user_role() = 'admin_global'::public.user_role)
WITH CHECK (private.current_user_role() = 'admin_global'::public.user_role);

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.zoom_sequences, public.zoom_sequence_tags, public.zoom_materials,
     public.zoom_pending_uploads
  TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.zoom_sequences, public.zoom_sequence_tags, public.zoom_materials,
     public.zoom_pending_uploads
  TO service_role;

REVOKE ALL
  ON public.zoom_sequences, public.zoom_sequence_tags, public.zoom_materials,
     public.zoom_pending_uploads
  FROM anon;

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'zoom-materials',
  'zoom-materials',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

COMMENT ON TABLE public.zoom_sequences IS
  'Seqüències didàctiques mensuals del mòdul ZOOM.';
COMMENT ON TABLE public.zoom_materials IS
  'Materials ordenats: vídeos compartits, fitxers privats o enllaços externs.';
COMMENT ON TABLE public.zoom_pending_uploads IS
  'Pujades signades pendents de completar o netejar després de 24 hores.';

COMMIT;
