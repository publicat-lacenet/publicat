import { createClient as createAdminClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { readPublicFeed, FeedError } from '@/lib/rss/read-public-feed';
import { extractImage } from '@/lib/rss/extract-image';
import { processMediaCleanupJobs } from '@/lib/media-cleanup';
import { vimeoDeletionEnabled } from '@/lib/vimeo/deletion';
import { processZoomLifecycle } from '@/lib/zoom/cleanup';
import { videoExpirationEnabled } from '@/lib/video-expiration';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Error desconegut';
}

// Next pot delegar HEAD a GET. Una comprovació de disponibilitat no ha de fer baixes.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: 'GET' } });
}

// GET /api/cron/fetch-rss - Cron job per actualitzar feeds RSS
export async function GET(request: NextRequest) {
  // Verificar autorització del cron job
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Servei no configurat' }, { status: 503 });
  }
  if (authHeader !== 'Bearer ' + cronSecret) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  }

  // Crear client admin amb service role per bypassing RLS
  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // El reintent de baixes acreditades és independent de les caducitats i altres purgues.
  const allowCleanup = process.env.NODE_ENV !== 'production';
  const enabled = {
    vimeo: vimeoDeletionEnabled(),
    videoExpiration: videoExpirationEnabled(),
    mediaCleanup: allowCleanup && process.env.CRON_MEDIA_CLEANUP_ENABLED === 'true',
    zoomCleanup: allowCleanup && process.env.CRON_ZOOM_CLEANUP_ENABLED === 'true',
  };
  const results = {
    enabled,
    expired_videos: {
      deleted: 0,
      protected_zoom: 0,
      vimeo_review: 0,
      error: null as string | null,
    },
    processed: 0,
    success: 0,
    errors: 0,
    disabled: 0,
    // Nota: 'skipped' eliminat - amb Vercel Hobby el cron només s'executa 1x/dia
    details: [] as Array<{ feed_id: string; name: string; status: string; items?: number; error?: string }>,
    media_cleanup: {
      processed: 0,
      completed: 0,
      pending: 0,
      errors: [] as string[],
    },
    zoom: {
      archived: 0,
      abandoned_uploads: 0,
      deleted_sequences: 0,
      errors: [] as string[],
    },
  };

  try {
    if (enabled.videoExpiration) {
      try {
        const { data, error } = await supabaseAdmin.rpc('expire_due_videos');
        if (error || !Number.isSafeInteger(data?.deleted) || data.deleted < 0 ||
            !Number.isSafeInteger(data?.protected_zoom) || data.protected_zoom < 0 ||
            !Number.isSafeInteger(data?.vimeo_review) || data.vimeo_review < 0 || data.vimeo_review > data.deleted) {
          throw new Error('Resposta de caducitat no vàlida');
        }
        results.expired_videos.deleted = data.deleted;
        results.expired_videos.protected_zoom = data.protected_zoom;
        results.expired_videos.vimeo_review = data.vimeo_review;
        if (data.vimeo_review > 0) {
          console.warn('Retirades del catàleg sense baixa automàtica a Vimeo:', data.vimeo_review);
        }
        if (data.protected_zoom > 0) {
          console.warn('Vídeos caducats vinculats a ZOOM pendents de revisió:', data.protected_zoom);
        }
      } catch {
        // No provar la funció antiga si falta la migració. RSS continua independentment.
        results.expired_videos.error = 'No s’ha pogut confirmar la retirada dels vídeos caducats';
        console.error(results.expired_videos.error);
      }
    }

    if (enabled.mediaCleanup || enabled.vimeo) {
      try {
        results.media_cleanup = await processMediaCleanupJobs(
          enabled.mediaCleanup ? { limit: 20 } : { limit: 5, vimeoOnly: true }
        );
      } catch (cleanupError) {
        const message = getErrorMessage(cleanupError);
        results.media_cleanup.errors.push(message);
        console.error('Error processant la neteja de recursos externs:', message);
      }
    }

    try {
      results.zoom = await processZoomLifecycle(supabaseAdmin, enabled.zoomCleanup);
    } catch (zoomError) {
      const message = getErrorMessage(zoomError);
      results.zoom.errors.push(message);
      console.error('Error processant el cicle de vida de ZOOM:', message);
    }

    // Obtenir tots els feeds actius amb error_count < 5
    const { data: feeds, error: feedsError } = await supabaseAdmin
      .from('rss_feeds')
      .select('id, name, url, center_id, error_count')
      .eq('is_active', true)
      .lt('error_count', 5);

    if (feedsError) {
      console.error('Error fetching feeds:', feedsError);
      return NextResponse.json({ error: feedsError.message }, { status: 500 });
    }

    if (!feeds || feeds.length === 0) {
      return NextResponse.json({
        message: 'No hi ha feeds actius per processar',
        results,
      }, { status: results.expired_videos.error ? 500 : 200 });
    }

    // Processar tots els feeds
    // Nota: Amb Vercel Hobby, el cron només s'executa 1x/dia (mitjanit UTC)
    // Per tant, processem TOTS els feeds sense comprovar refresh_minutes
    for (const feed of feeds) {
      results.processed++;

      try {
        // Fetch i parse del feed
        const parsedFeed = await readPublicFeed(feed.url, { stored: true });

        if (!parsedFeed.items || parsedFeed.items.length === 0) {
          throw new Error('Feed buit');
        }

        // Processar ítems - UPSERT per guid
        const itemsToUpsert = parsedFeed.items.slice(0, 50).map(item => ({
          feed_id: feed.id,
          guid: item.guid || item.link || item.title || `${Date.now()}-${Math.random()}`,
          title: item.title || 'Sense títol',
          description:
            item.contentSnippet?.substring(0, 1000) ||
            item.content?.substring(0, 1000) ||
            null,
          link: item.link || '',
          pub_date: item.pubDate ? new Date(item.pubDate).toISOString() : null,
          image_url: extractImage(item),
          fetched_at: new Date().toISOString(),
        }));

        // Inserir o actualitzar ítems
        for (const item of itemsToUpsert) {
          await supabaseAdmin
            .from('rss_items')
            .upsert(item, { onConflict: 'feed_id,guid' });
        }

        // Eliminar ítems de més de 30 dies
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        await supabaseAdmin
          .from('rss_items')
          .delete()
          .eq('feed_id', feed.id)
          .lt('fetched_at', thirtyDaysAgo.toISOString());

        // Actualitzar feed - reset errors
        await supabaseAdmin
          .from('rss_feeds')
          .update({
            error_count: 0,
            last_error: null,
            last_fetched_at: new Date().toISOString(),
          })
          .eq('id', feed.id);

        results.success++;
        results.details.push({
          feed_id: feed.id,
          name: feed.name,
          status: 'success',
          items: itemsToUpsert.length,
        });
      } catch (error: unknown) {
        const errorMessage = error instanceof FeedError ? error.message : 'No s’ha pogut actualitzar el canal.';

        const newErrorCount = (feed.error_count || 0) + 1;
        const shouldDisable = newErrorCount >= 5;

        // Actualitzar feed amb error
        await supabaseAdmin
          .from('rss_feeds')
          .update({
            error_count: newErrorCount,
            last_error: errorMessage,
            is_active: !shouldDisable,
          })
          .eq('id', feed.id);

        if (shouldDisable) {
          results.disabled++;
        }
        results.errors++;

        results.details.push({
          feed_id: feed.id,
          name: feed.name,
          status: shouldDisable ? 'disabled' : 'error',
          error: errorMessage,
        });
      }
    }

    return NextResponse.json({
      message: results.expired_videos.error ?? 'Cron job completat',
      results,
    }, { status: results.expired_videos.error ? 500 : 200 });
  } catch (error: unknown) {
    console.error('Error in cron job:', error);
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Error inesperat' },
      { status: 500 }
    );
  }
}
