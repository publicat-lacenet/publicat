-- Només DDL. Les notificacions es generen en futures transicions, sense avisos retroactius.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

-- La revisió sense substitució de Vimeo fa UPDATE directe en lloc de passar per la RPC.
CREATE POLICY "Students can only revise active videos" ON public.videos
AS RESTRICTIVE FOR UPDATE TO authenticated
USING ((SELECT private.current_user_role()) <> 'editor_alumne' OR is_active IS TRUE)
WITH CHECK ((SELECT private.current_user_role()) <> 'editor_alumne' OR is_active IS TRUE);

CREATE OR REPLACE FUNCTION public.notify_pending_video()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'pending_approval' AND NEW.is_active IS TRUE THEN
    INSERT INTO public.notifications (user_id, type, title, message, video_id)
    SELECT recipient.id, 'video_pending', 'Nou vídeo pendent d''aprovació',
           pg_catalog.format('%s ha pujat el vídeo "%s"', COALESCE(author.full_name, 'Alumne'), NEW.title), NEW.id
    FROM public.users AS recipient
    JOIN public.users AS author ON author.id = NEW.uploaded_by_user_id
      AND author.center_id = NEW.center_id AND author.is_active IS TRUE
    WHERE recipient.role = 'editor_profe' AND recipient.onboarding_status = 'active'
      AND recipient.center_id = NEW.center_id AND recipient.is_active IS TRUE;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Una incidència d'avisos no ha de bloquejar la moderació ni registrar dades personals.
  RAISE WARNING 'notify_pending_video (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_video_resubmitted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'needs_revision' AND NEW.status = 'pending_approval' AND NEW.is_active IS TRUE THEN
    INSERT INTO public.notifications (user_id, type, title, message, video_id)
    SELECT recipient.id, 'video_pending', 'Vídeo revisat pendent d''aprovació',
           pg_catalog.format('%s ha corregit el vídeo "%s" i l''ha tornat a enviar', COALESCE(author.full_name, 'Alumne'), NEW.title), NEW.id
    FROM public.users AS recipient
    JOIN public.users AS author ON author.id = NEW.uploaded_by_user_id
      AND author.center_id = NEW.center_id AND author.is_active IS TRUE
    WHERE recipient.role = 'editor_profe' AND recipient.onboarding_status = 'active'
      AND recipient.center_id = NEW.center_id AND recipient.is_active IS TRUE;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Una incidència d'avisos no ha de bloquejar la moderació ni registrar dades personals.
  RAISE WARNING 'notify_video_resubmitted (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_video_needs_revision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'pending_approval' AND NEW.status = 'needs_revision' AND NEW.is_active IS TRUE THEN
    INSERT INTO public.notifications (user_id, type, title, message, video_id)
    SELECT recipient.id, 'video_needs_revision', 'El teu vídeo necessita revisió',
           pg_catalog.format('El professor ha demanat canvis al vídeo "%s".', NEW.title), NEW.id
    FROM public.users AS recipient
    WHERE recipient.id = NEW.uploaded_by_user_id
      AND recipient.center_id = NEW.center_id AND recipient.is_active IS TRUE;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Una incidència d'avisos no ha de bloquejar la moderació ni registrar dades personals.
  RAISE WARNING 'notify_video_needs_revision (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_video_approved()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'pending_approval' AND NEW.status = 'published' AND NEW.is_active IS TRUE THEN
    INSERT INTO public.notifications (user_id, type, title, message, video_id)
    SELECT recipient.id, 'video_approved', 'Vídeo aprovat',
           pg_catalog.format('El teu vídeo "%s" ha estat aprovat', NEW.title), NEW.id
    FROM public.users AS recipient
    WHERE recipient.id = NEW.uploaded_by_user_id
      AND recipient.center_id = NEW.center_id AND recipient.is_active IS TRUE;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Una incidència d'avisos no ha de bloquejar la moderació ni registrar dades personals.
  RAISE WARNING 'notify_video_approved (%)', SQLSTATE;
  RETURN NEW;
END;
$$;

COMMIT;
