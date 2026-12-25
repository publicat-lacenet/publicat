import type { SupabaseClient } from '@supabase/supabase-js'
import { ZOOM_BUCKET } from './validation'

type Upload = {
  id: string
  sequence_id: string
  storage_path: string
  material_id: string | null
  upload_kind: 'cover' | 'material'
}

export function belongsToSequence(path: string, sequenceId: string, kind: 'cover' | 'material') {
  const prefix = sequenceId + '/' + kind + '/'
  return /^[a-f0-9-]{36}$/i.test(sequenceId) && path.startsWith(prefix)
    && /^[a-f0-9-]{36}-[a-z0-9_-]+(?:\.[a-z0-9]+)?$/i.test(path.slice(prefix.length))
}

// Comprovar totes les referències, també les que no veu l'usuari que ha pujat el fitxer.
export async function unreferenced(admin: SupabaseClient, path: string, deletedSequence?: string) {
  let covers = admin.from('zoom_sequences').select('id').eq('cover_storage_path', path)
  let files = admin.from('zoom_materials').select('id').eq('storage_path', path)
  if (deletedSequence) {
    covers = covers.neq('id', deletedSequence)
    files = files.neq('sequence_id', deletedSequence)
  }
  const checks = await Promise.all([
    covers.limit(1), files.limit(1),
    admin.from('zoom_pending_uploads').select('id').eq('storage_path', path).is('completed_at', null).limit(1),
  ])
  return checks.every(check => !check.error && check.data?.length === 0)
}

export async function discardUpload(admin: SupabaseClient, item: Upload, actor: string | null) {
  if (!belongsToSequence(item.storage_path, item.sequence_id, item.upload_kind)) return false
  // La mateixa fila es bloqueja en confirmar i en reservar per a la neteja.
  const claim = await admin.rpc('claim_zoom_upload_cleanup', {
    p_id: item.id, p_path: item.storage_path, p_actor: actor,
  })
  if (claim.error || claim.data !== true) return false
  const removed = await admin.storage.from(ZOOM_BUCKET).remove([item.storage_path])
  if (removed.error) return false

  // La FK elimina el tiquet en cascada quan s’elimina el material pendent.
  const result = item.material_id
    ? await admin.from('zoom_materials').delete().eq('id', item.material_id)
        .eq('sequence_id', item.sequence_id).eq('storage_path', item.storage_path)
        .eq('source_kind', 'file').eq('upload_status', 'pending').select('id').maybeSingle()
    : await admin.from('zoom_pending_uploads').delete().eq('id', item.id)
        .eq('storage_path', item.storage_path).is('completed_at', null)
        .not('cleanup_started_at', 'is', null).select('id').maybeSingle()
  return !result.error && !!result.data
}

export async function processZoomLifecycle(admin: SupabaseClient, allowCleanup = false) {
  const result = {
    archived: 0,
    abandoned_uploads: 0,
    deleted_sequences: 0,
    errors: [] as string[],
  }

  const archived = await admin.rpc('archive_expired_zoom_sequences')
  if (archived.error) result.errors.push('No s’ha pogut completar l’arxivament d’Obre els ulls.')
  else result.archived = typeof archived.data === 'number' ? archived.data : 0
  if (!allowCleanup || archived.error) return result

  const pending = await admin.from('zoom_pending_uploads')
    .select('id,sequence_id,upload_kind,storage_path,material_id')
    .is('completed_at', null).lt('expires_at', new Date().toISOString())
  if (pending.error || !pending.data) {
    result.errors.push('No s’han pogut verificar les pujades pendents.')
    return result
  }
  for (const upload of pending.data) {
    if (await discardUpload(admin, upload, null)) result.abandoned_uploads++
    else result.errors.push('Pujada conservada fins a poder verificar-ne la neteja.')
  }

  const completed = await admin.from('zoom_pending_uploads').delete()
    .not('completed_at', 'is', null)
    .lt('completed_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
  if (completed.error) result.errors.push('No s’han pogut retirar els tiquets completats.')

  const deleted = await admin.from('zoom_sequences')
    .select('id,deleted_at,cover_storage_path,zoom_materials(storage_path)')
    .not('deleted_at', 'is', null).is('storage_deleted_at', null)
  if (deleted.error || !deleted.data) {
    result.errors.push('No s’han pogut verificar les seqüències eliminades.')
    return result
  }
  for (const sequence of deleted.data) {
    const paths: string[] = []
    let safe = !!sequence.deleted_at && Array.isArray(sequence.zoom_materials)
    if (sequence.cover_storage_path) {
      safe = safe && belongsToSequence(sequence.cover_storage_path, sequence.id, 'cover')
      paths.push(sequence.cover_storage_path)
    }
    for (const material of sequence.zoom_materials ?? []) {
      if (!material.storage_path) continue
      safe = safe && belongsToSequence(material.storage_path, sequence.id, 'material')
      paths.push(material.storage_path)
    }
    for (const path of paths) {
      if (!safe || !(await unreferenced(admin, path, sequence.id))) { safe = false; break }
    }
    const current = await admin.from('zoom_sequences').select('id')
      .eq('id', sequence.id).eq('deleted_at', sequence.deleted_at)
      .is('storage_deleted_at', null).maybeSingle()
    if (!safe || current.error || !current.data) {
      result.errors.push('Seqüència conservada perquè no s’ha pogut confirmar la baixa o les referències.')
      continue
    }
    if (paths.length && (await admin.storage.from(ZOOM_BUCKET).remove(paths)).error) {
      result.errors.push('No s’han pogut retirar els fitxers de la seqüència.')
      continue
    }
    const marked = await admin.from('zoom_sequences')
      .update({ storage_deleted_at: new Date().toISOString() })
      .eq('id', sequence.id).eq('deleted_at', sequence.deleted_at)
      .is('storage_deleted_at', null).select('id').maybeSingle()
    if (marked.error || !marked.data) result.errors.push('No s’ha pogut registrar la neteja de la seqüència.')
    else result.deleted_sequences++
  }
  return result
}
