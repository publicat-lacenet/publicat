BEGIN;
DROP TRIGGER require_https_feed_url ON public.rss_feeds;
DROP FUNCTION private.require_https_feed_url();
COMMIT;
