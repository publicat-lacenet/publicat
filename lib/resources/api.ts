import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getActiveProfile } from '@/utils/supabase/active-profile'
import { buildEntry } from './content'
import { maxBytes } from './model'
import { commitShared, readShared, serveShared, signUpload } from './cloud'
import {
  changeCategory, commit, discard, library, readCatalog, ResourceError, serveAsset, visible,
  type Actor, type Asset,
} from './storage'

const headers = { 'Cache-Control': 'private, no-store' }

async function authenticate(request: Request): Promise<Actor> {
  const supabase = await createClient(['GET','HEAD'].includes(request.method) ? undefined : request)
  const { data: { user }, error } = await supabase.auth.getUser()
  if (!user || error) throw new ResourceError('Cal iniciar sessió.', 401)
  const profile = await getActiveProfile(supabase, user.id)
  if (!profile || profile.role === 'display') throw new ResourceError('No tens accés als recursos.', 403)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin')
    if (profile.role !== 'admin_global' || !origin || new URL(origin).host !== request.headers.get('host')) {
      throw new ResourceError('No tens permís per modificar la biblioteca.', 403)
    }
  }
  return { role: profile.role, id: user.id, center: profile.center_id, mode: !!profile.mode }
}

export async function handle(request: Request, id?: string, categories = false, upload = false) {
  const staged: Asset[] = []
  try {
    const shared = process.env.NODE_ENV === 'production'
    if (shared && process.env.VERCEL_ENV !== 'production') throw new ResourceError('Biblioteca no disponible',404)
    const actor = await authenticate(request)
    const db = shared ? await readShared(actor) : readCatalog()
    let changed = id
    const old = db.resources.find(r => r.id === id)
    if (id && (!old || !visible(db, actor, old))) throw new ResourceError('Recurs no disponible.', 404)
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (old) return shared ? await serveShared(old,request) : serveAsset(old, request)
      return NextResponse.json({ ...library(db, actor), shared }, { headers })
    }
    const length = Number(request.headers.get('content-length'))
    if ((!shared && !length) || length > (shared ? 65536 : maxBytes * 2 + 65536)) throw new ResourceError('Mida de la petició incorrecta.', 413)
    const form = await request.formData().catch(() => { throw new ResourceError('No s’ha pogut llegir el formulari.') })
    if (upload) {
      if (!shared || request.method !== 'POST') throw new ResourceError('Pujada no disponible.',404)
      return await signUpload(actor, form)
    }
    if (request.headers.get('x-library-revision') !== String(db.revision)) {
      throw new ResourceError('La biblioteca ha canviat. Actualitza la pàgina i torna-ho a provar.',409)
    }
    if (categories) {
      changeCategory(db, form, request.method)
    } else if (old && request.method === 'DELETE') {
      db.resources = db.resources.filter(item => item !== old)
    } else {
      if (!db.categories.some(c => c.id === form.get('category') && (c.active || c.id === old?.category))) {
        throw new ResourceError('Selecciona una categoria activa.')
      }
      const entry = await buildEntry(form, actor, staged, old, shared)
      changed = entry.id
      if (old) db.resources[db.resources.indexOf(old)] = entry
      else db.resources.push(entry)
    }
    if (shared) await commitShared(db,actor,changed)
    else commit(db, request.headers.get('x-library-revision'))
    staged.length = 0
    if (old && !shared) {
      const current = db.resources.find(r => r.id === old.id)
      await discard([old.file, old.poster].filter(asset => asset && asset !== current?.file && asset !== current?.poster))
    }
    return NextResponse.json({ ...library(db, actor), shared }, { headers })
  } catch (error) {
    await discard(staged)
    const known = error instanceof ResourceError
    return NextResponse.json({ error: known ? error.message : 'No s’ha pogut accedir a la biblioteca.' },
      { status: known ? error.status : 500, headers })
  }
}
