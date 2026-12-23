import { createClient as sessionClient } from '@/utils/supabase/server'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { fileTypes, maxBytes } from './model'
import { ResourceError, type Actor, type Catalog, type Entry } from './storage'

const bucket = 'resources'
const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }

function admin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new ResourceError('El servei de recursos no està configurat.', 503)
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function readShared(actor: Actor): Promise<Catalog> {
  const { data, error } = actor.mode
    ? await (await sessionClient()).rpc('center_resources')
    : await admin().rpc('resource_library_read', { p_actor: actor.id })
  if (error || !data) throw new ResourceError('No s’ha pogut consultar la biblioteca.', 503)
  return data
}

export async function signUpload(actor: Actor, form: FormData) {
  const name = String(form.get('name') || '')
  const kind = form.get('kind')
  const bytes = Number(form.get('bytes'))
  const ext = name.split('.').pop()?.toLowerCase() || ''
  const type = Object.hasOwn(fileTypes, ext) && fileTypes[ext]
  if (!type || !name.includes('.') || name.length > 255 || /[\\/\r\n]/.test(name) ||
      (kind !== 'file' && kind !== 'cover') || (kind === 'cover' && type[0] !== 'image')) {
    throw new ResourceError('El nom o el tipus de fitxer no és vàlid.')
  }
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > maxBytes) throw new ResourceError('El fitxer és buit o supera els 50 MB.')
  const client = admin()
  const path = randomUUID() + '.' + ext
  const mime = type[1]
  const ticket = await client.from('resource_uploads').insert({path, owner_id: actor.id, name, mime, bytes, kind})
  if (ticket.error) throw new ResourceError('No s’ha pogut reservar la pujada.', 503)
  const { data, error } = await client.storage.from(bucket).createSignedUploadUrl(path, {upsert:false})
  if (error || !data) throw new ResourceError('No s’ha pogut autoritzar la pujada.', 503)
  return NextResponse.json({ path, token: data.token, mime }, { headers })
}

export async function verifyUpload(actor: Actor, form: FormData, kind: 'file' | 'cover',
  matches: (data: Buffer, ext: string) => boolean) {
  const path = form.get(kind + 'Path')
  if (!path) return
  if (typeof path !== 'string' || !/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(path)) throw new ResourceError('Pujada no vàlida.')
  const client = admin()
  const {data: ticket} = await client.from('resource_uploads').select('name,mime,bytes')
    .eq('path',path).eq('owner_id',actor.id).eq('kind',kind).eq('state','pending')
    .gt('expires_at',new Date().toISOString()).maybeSingle()
  if (!ticket) throw new ResourceError('La pujada ha caducat o ja ha estat utilitzada.')
  const { data } = await client.storage.from(bucket).createSignedUrl(path,60)
  if (!data) throw new ResourceError('No s’ha pogut validar la pujada.')
  const response = await fetch(data.signedUrl, {
    headers: {Range:'bytes=0-63'}, cache:'no-store', redirect:'error', signal:AbortSignal.timeout(12000),
  })
  const size = response.status === 206 ? response.headers.get('content-range')?.split('/')[1] : response.headers.get('content-length')
  const mime = response.headers.get('content-type')?.split(';')[0]
  const ext = path.split('.')[1]
  if (!response.ok || Number(size) !== ticket.bytes || mime !== ticket.mime ||
      !matches(Buffer.from(await response.arrayBuffer()),ext)) {
    throw new ResourceError('El contingut, el format o la mida del fitxer no coincideixen amb la pujada.')
  }
  return { asset: { key: path, bytes: ticket.bytes as number, mime: ticket.mime as string },
    format: fileTypes[ext][0], name: ticket.name as string }
}

export async function serveShared(item: Entry, request: Request) {
  const part = new URL(request.url).searchParams.get('part')
  const asset = part === 'cover' ? item.poster : item.file
  if (!asset) throw new ResourceError('Fitxer no disponible',404)
  const inline = part === 'cover' || (part === 'file' && ['image','video','audio','pdf'].includes(item.format))
  const { data, error } = await admin().storage.from(bucket).createSignedUrl(asset.key,300,
    inline ? {} : {download:item.filename || true})
  if (error || !data) throw new ResourceError('No s’ha pogut obrir el fitxer.',503)
  return NextResponse.redirect(data.signedUrl, { status:307, headers })
}

export async function commitShared(db: Catalog, actor: Actor, id?: string) {
  const client = admin()
  const { data, error } = await client.rpc('resource_library_write', {
    p_actor:actor.id, p_revision:db.revision, p_categories:id ? null : db.categories,
    p_id:id ?? null, p_item:db.resources.find(r => r.id === id) ?? null,
  })
  if (error) throw new ResourceError('No s’ha pogut desar el canvi. Actualitza la pàgina i torna-ho a provar.',409)
  if (data === null) throw new ResourceError('La biblioteca ha canviat. Actualitza la pàgina i torna-ho a provar.',409)
  db.revision = data
  // Només es retiren objectes sense cap referència. Una reserva caducada no es pot adjuntar.
  try {
    const cutoff = new Date(Date.now() - 24 * 3600000).toISOString()
    const { data: expired } = await client.from('resource_uploads').select('path').in('state',['retired','pending'])
      .lt('expires_at',cutoff).limit(10)
    if (!expired?.length) return
    const paths = expired.map(row => row.path)
    const result = await client.storage.from(bucket).remove(paths)
    if (!result.error) await client.from('resource_uploads').delete().in('path',paths).in('state',['retired','pending'])
  } catch { console.warn('La neteja de Recursos es reprendrà al proper canvi.') }
}
