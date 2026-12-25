BEGIN;
DROP FUNCTION public.invitation_email_available(text);
DROP FUNCTION public.activate_own_invitation();
DROP FUNCTION private.activate_own_invitation();
-- Els estats activats legítimament es conserven.
COMMIT;
