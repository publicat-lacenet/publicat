import { apiFetch } from '@/utils/supabase/center-mode'
import { createClient } from '@/utils/supabase/client'

export async function uploadAttachments(form: FormData) {
  for (const kind of ['file','cover']) {
    const file = form.get(kind)
    if (!(file instanceof File)) continue
    form.delete(kind)
    if (!file.name && !file.size) continue
    const details = new FormData()
    details.set('kind', kind)
    details.set('name', file.name)
    details.set('bytes', String(file.size))
    const response = await apiFetch('/api/recursos/uploads', { method:'POST', body:details })
    const ticket = await response.json()
    if (!response.ok) return ticket.error || 'No s’ha pogut preparar la pujada.'
    const { error } = await createClient().storage.from('resources').uploadToSignedUrl(
      ticket.path, ticket.token, file.slice(0,file.size,ticket.mime), { upsert:false, cacheControl:'0' })
    if (error) return 'No s’ha pogut pujar el fitxer. Comprova la connexió i torna-ho a provar.'
    form.set(kind + 'Path',ticket.path)
  }
}
