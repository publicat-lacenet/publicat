BEGIN;

-- Les actualitzacions de rotació o d'estat no han d'invalidar canals antics.
-- El servidor comprova també el destí real abans de cada connexió.
CREATE FUNCTION private.require_https_feed_url() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.url IS NOT DISTINCT FROM OLD.url THEN
    RETURN NEW;
  END IF;
  IF NEW.url IS NULL OR NEW.url !~* '^https://[^[:space:]]+$' THEN
    RAISE EXCEPTION 'Cal una adreça HTTPS per al canal RSS' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.require_https_feed_url() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER require_https_feed_url BEFORE INSERT OR UPDATE OF url ON public.rss_feeds
FOR EACH ROW EXECUTE FUNCTION private.require_https_feed_url();

COMMIT;
