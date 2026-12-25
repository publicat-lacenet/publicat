-- Reversió manual exclusiva de 20261221164418. Restaura també les limitacions anteriors.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DROP POLICY "Students can only revise active videos" ON public.videos;

CREATE OR REPLACE FUNCTION public.notify_pending_video()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  author_name TEXT;
  video_title TEXT;
  profe_record RECORD;
BEGIN
  -- Només notificar si el vídeo està pendent d'aprovació
  IF NEW.status != 'pending_approval' THEN
    RETURN NEW;
  END IF;

  -- Obtenir nom de l'autor
  BEGIN
    SELECT full_name INTO author_name
    FROM users
    WHERE id = NEW.uploaded_by_user_id;

    IF author_name IS NULL THEN
      author_name := 'Usuari desconegut';
    END IF;
  EXCEPTION
    WHEN OTHERS THEN
      author_name := 'Usuari desconegut';
      RAISE NOTICE 'Error obtenint nom autor: %', SQLERRM;
  END;

  video_title := NEW.title;

  -- Crear notificació per cada Editor-profe del mateix centre
  BEGIN
    FOR profe_record IN
      SELECT id
      FROM users
      WHERE center_id = NEW.center_id
        AND role = 'editor_profe'
        AND onboarding_status = 'active'
    LOOP
      INSERT INTO notifications (
        user_id,
        type,
        title,
        message,
        video_id,
        created_at
      ) VALUES (
        profe_record.id,
        'video_pending',
        'Nou vídeo pendent d''aprovació',
        format('%s ha pujat el vídeo "%s"', author_name, video_title),
        NEW.id,
        now()
      );
    END LOOP;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE NOTICE 'Error creant notificacions: %', SQLERRM;
  END;

  RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_video_resubmitted()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  DECLARE
    profe_record RECORD;
    author_name TEXT;
  BEGIN
    IF OLD.status = 'needs_revision' AND NEW.status = 'pending_approval' THEN
      SELECT COALESCE(full_name, email) INTO author_name
      FROM users WHERE id = NEW.uploaded_by_user_id;
      author_name := COALESCE(author_name, 'L''alumne');
      BEGIN
        FOR profe_record IN
          SELECT id FROM users
          WHERE center_id = NEW.center_id
            AND role = 'editor_profe'
            AND onboarding_status = 'active'
        LOOP
          INSERT INTO notifications (
            user_id, type, title, message, video_id, actor_user_id, created_at
          ) VALUES (
            profe_record.id,
            'video_pending',
            'Vídeo revisat pendent d''aprovació',
            format('%s ha corregit el vídeo "%s" i l''ha tornat a enviar', author_name, NEW.title),
            NEW.id,
            NEW.uploaded_by_user_id,
            now()
          );
        END LOOP;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE NOTICE 'Error creant notificacions resubmit: %', SQLERRM;
      END;
    END IF;
    RETURN NEW;
  END;
  $function$
;

CREATE OR REPLACE FUNCTION public.notify_video_needs_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  DECLARE
    video_title TEXT;
  BEGIN
    IF OLD.status = 'pending_approval' AND NEW.status = 'needs_revision' THEN
      video_title := NEW.title;
      BEGIN
        INSERT INTO notifications (
          user_id, type, title, message, video_id, actor_user_id, created_at
        ) VALUES (
          NEW.uploaded_by_user_id,
          'video_needs_revision',
          'El teu vídeo necessita revisió',
          format('El professor ha demanat canvis al vídeo "%s".', video_title),
          NEW.id,
          NEW.rejected_by_user_id,
          now()
        );
      EXCEPTION
        WHEN OTHERS THEN
          RAISE NOTICE 'Error creant notificació needs_revision: %', SQLERRM;
      END;
    END IF;
    RETURN NEW;
  END;
  $function$
;

CREATE OR REPLACE FUNCTION public.notify_video_approved()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  video_title TEXT;
BEGIN
  -- Només notificar si passa de pending a published
  IF OLD.status = 'pending_approval' AND NEW.status = 'published' THEN

    video_title := NEW.title;

    BEGIN
      -- Crear notificació per l'autor del vídeo
      INSERT INTO notifications (
        user_id,
        type,
        title,
        message,
        video_id,
        created_at
      ) VALUES (
        NEW.uploaded_by_user_id,
        'video_approved',
        'Vídeo aprovat',
        format('El teu vídeo "%s" ha estat aprovat', video_title),
        NEW.id,
        now()
      );
    EXCEPTION
      WHEN OTHERS THEN
        RAISE NOTICE 'Error creant notificació aprovació: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$function$
;

COMMIT;
