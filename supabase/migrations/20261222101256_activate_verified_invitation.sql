BEGIN;

-- No rep identificadors ni metadades del client. No reconcilia comptes en bloc.
CREATE FUNCTION private.activate_own_invitation() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR private.current_user_role() IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM public.users WHERE id = actor AND is_active AND onboarding_status = 'active')
    THEN RETURN true;
  END IF;
  UPDATE public.users u
     SET onboarding_status = 'active', activated_at = coalesce(u.activated_at, now())
   WHERE u.id = actor AND u.is_active AND u.onboarding_status = 'invited'
     AND EXISTS (
       SELECT FROM auth.users a WHERE a.id = actor AND lower(a.email) = lower(u.email)
         AND a.email_confirmed_at IS NOT NULL AND a.last_sign_in_at IS NOT NULL
         AND nullif(a.encrypted_password, '') IS NOT NULL
     );
  RETURN FOUND OR EXISTS (
    SELECT FROM public.users WHERE id = actor AND is_active AND onboarding_status = 'active'
  );
END;
$$;

CREATE FUNCTION public.activate_own_invitation() RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT private.activate_own_invitation() $$;

REVOKE EXECUTE ON FUNCTION private.activate_own_invitation(), public.activate_own_invitation()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.activate_own_invitation(), public.activate_own_invitation()
  TO authenticated;

-- Comprovació independent de la paginació d'Auth i de si el perfil ja existeix.
CREATE FUNCTION public.invitation_email_available(p_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT nullif(btrim(p_email), '') IS NOT NULL
     AND NOT EXISTS (SELECT FROM auth.users WHERE lower(email) = lower(btrim(p_email)))
     AND NOT EXISTS (SELECT FROM public.users WHERE lower(email) = lower(btrim(p_email)))
$$;
REVOKE EXECUTE ON FUNCTION public.invitation_email_available(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invitation_email_available(text) TO service_role;

COMMIT;
