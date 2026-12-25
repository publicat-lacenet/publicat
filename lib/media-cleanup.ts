import { createClient as createAdminClient } from '@supabase/supabase-js';
import { VimeoFailure, verifyDeletionAccount, vimeoDeletionEnabled } from '@/lib/vimeo/deletion';

type MediaCleanupJob = {
  id: string;
  video_id: string;
  resource_type: 'announcement_frame';
  resource_identifier: string;
  attempts: number;
};

export type MediaCleanupResult = {
  vimeoAccepted?: boolean;
  processed: number;
  completed: number;
  pending: number;
  errors: string[];
};

type ProcessOptions = {
  limit?: number;
  videoId?: string;
  vimeoId?: string | null;
  vimeoOnly?: boolean;
};

function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error('La configuració de Supabase del servidor no està disponible');
  }

  return createAdminClient(url, key);
}

function nextAttemptAt(days = 1) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

// Es pot haver reutilitzat el recurs des que es va posar a la cua.
// Consultem tots els centres, inclosos vídeos inactius o en moderació.
async function assertUnused(admin: ReturnType<typeof getAdminClient>, job: MediaCleanupJob) {
  const resource = job.resource_identifier;
  const videos = admin.from('videos').select('id');
  if (job.resource_type !== 'announcement_frame' || !resource.startsWith(job.video_id + '/') ||
      !/^[a-zA-Z0-9_-]+\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.jpe?g$/i.test(resource)) {
    throw new Error('Ruta de captura no vàlida per a aquest vídeo');
  }
  const link = admin.storage.from('announcement-frames').getPublicUrl(resource);
  const { data, error } = await videos.contains('frames_urls', JSON.stringify([link.data.publicUrl])).limit(1);
  if (error || !Array.isArray(data)) throw new Error('No s’ha pogut verificar l’ús del recurs');
  if (data.length) throw new Error('El recurs encara està en ús');
}

/** Processa treballs pendents de forma idempotent. */
export async function processMediaCleanupJobs(
  options: ProcessOptions = {}
): Promise<MediaCleanupResult> {
  const admin = getAdminClient();
  const result: MediaCleanupResult = { processed: 0, completed: 0, pending: 0, errors: [] };
  if (vimeoDeletionEnabled() && options.vimeoId !== null) await processVimeo(admin, options, result);
  if (options.vimeoOnly) return result;
  const limit = options.limit ?? 20;
  let query = admin
    .from('media_cleanup_jobs')
    .select('id, video_id, resource_type, resource_identifier, attempts')
    .eq('resource_type', 'announcement_frame')
    .eq('status', 'pending')
    .lte('next_attempt_at', new Date().toISOString())
    .order('created_at', { ascending: true })
    .limit(limit);

  if (options.videoId) {
    query = query.eq('video_id', options.videoId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`No s'han pogut obtenir les neteges pendents: ${error.message}`);
  }

  for (const job of (data || []) as MediaCleanupJob[]) {
    if (job.resource_type !== 'announcement_frame') continue;
    result.processed++;

    try {
      await assertUnused(admin, job);
      const { error: storageError } = await admin.storage
        .from('announcement-frames')
        .remove([job.resource_identifier]);

      if (storageError) throw new Error('No s’ha pogut eliminar el fotograma');

      const { error: completeError } = await admin
        .from('media_cleanup_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          last_error: null,
        })
        .eq('id', job.id);

      if (completeError) {
        throw new Error(`No s'ha pogut confirmar la neteja: ${completeError.message}`);
      }

      result.completed++;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconegut';
      result.errors.push(message);

      const { error: retryError } = await admin
        .from('media_cleanup_jobs')
        .update({
          attempts: job.attempts + 1,
          last_error: message,
          next_attempt_at: nextAttemptAt(),
        })
        .eq('id', job.id);

      if (retryError) {
        console.error('[media-cleanup] No s\'ha pogut programar el reintent:', retryError.message);
      }
    }
  }

  let remainingQuery = admin
    .from('media_cleanup_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('resource_type', 'announcement_frame')
    .eq('status', 'pending');

  if (options.videoId) {
    remainingQuery = remainingQuery.eq('video_id', options.videoId);
  }

  const { count, error: remainingError } = await remainingQuery;
  if (remainingError) {
    throw new Error(`No s'ha pogut comprovar la neteja pendent: ${remainingError.message}`);
  }

  result.pending += count || 0;
  return result;
}

// Les captures tenen un lot propi. Cap consulta de Vimeo selecciona treballs sense marca.
async function processVimeo(
  admin: ReturnType<typeof getAdminClient>, options: ProcessOptions, result: MediaCleanupResult
) {
  const now = new Date().toISOString();
  let query = admin.from('media_cleanup_jobs')
    .select('id, video_id, resource_type, resource_identifier, attempts, vimeo_state')
    .eq('resource_type', 'vimeo_video').eq('vimeo_state', 'ready').eq('status', 'pending')
    .lte('next_attempt_at', now).order('created_at').limit(Math.min(options.limit ?? 5, 5));
  if (options.videoId) query = query.eq('video_id', options.videoId);
  if (options.vimeoId !== undefined) query = query.eq('resource_identifier', options.vimeoId);
  const { data, error } = await query;
  if (error || !data) throw new Error('No s’ha pogut consultar la cua nova de Vimeo');

  let remove: Awaited<ReturnType<typeof verifyDeletionAccount>> | undefined;
  for (const job of data) {
    if (job.vimeo_state !== 'ready' || job.resource_type !== 'vimeo_video') continue;
    const attempts = job.attempts + 1;
    const claim = await admin.from('media_cleanup_jobs').update({ vimeo_state: 'processing', attempts })
      .eq('id', job.id).eq('status', 'pending').eq('vimeo_state', 'ready')
      .eq('resource_type', 'vimeo_video').eq('resource_identifier', job.resource_identifier)
      .eq('attempts', job.attempts).lte('next_attempt_at', now).select('id').maybeSingle();
    if (claim.error) throw new Error('No s’ha pogut reservar la feina de Vimeo');
    if (!claim.data) continue;
    result.processed++;

    let outcome;
    let stop = false;
    try {
      remove ??= await verifyDeletionAccount();
      await remove(job.resource_identifier, async () => {
        // Sense la migració de Recursos la RPC falla i la baixa queda bloquejada.
        const check = await admin.rpc('authorize_vimeo_removal', {
          p_job_id: job.id, p_vimeo_id: job.resource_identifier,
        });
        return !check.error && check.data === true;
      });
      outcome = { status: 'completed', vimeo_state: 'accepted', last_error: null,
        completed_at: new Date().toISOString() };
    } catch (error) {
      const known = error instanceof VimeoFailure;
      const message = known ? error.message : 'Vimeo no ha confirmat l’operació';
      result.errors.push(message);
      const retry = known && error.retryable && attempts < 3;
      stop = !remove || !known || error.retryable || error.stopBatch;
      outcome = { vimeo_state: retry ? 'ready' : 'blocked', last_error: message,
        next_attempt_at: nextAttemptAt(attempts) };
    }
    const saved = await admin.from('media_cleanup_jobs').update(outcome).eq('id', job.id)
      .eq('status', 'pending').eq('vimeo_state', 'processing').eq('attempts', attempts)
      .select('id').maybeSingle();
    if (saved.error || !saved.data) throw new Error('Resultat de Vimeo pendent de revisió');
    if (outcome.vimeo_state === 'accepted') {
      result.completed++;
      if (options.videoId === job.video_id && options.vimeoId === job.resource_identifier) {
        result.vimeoAccepted = true;
      }
    }
    if (stop) break;
  }

  let pending = admin.from('media_cleanup_jobs').select('id', { count: 'exact', head: true })
    .eq('resource_type', 'vimeo_video').eq('status', 'pending')
    .in('vimeo_state', ['ready', 'processing', 'blocked']);
  if (options.videoId) pending = pending.eq('video_id', options.videoId);
  if (options.vimeoId !== undefined) pending = pending.eq('resource_identifier', options.vimeoId);
  const remaining = await pending;
  if (remaining.error) throw new Error('No s’ha pogut verificar el resultat de Vimeo');
  result.pending += remaining.count ?? 0;
}
