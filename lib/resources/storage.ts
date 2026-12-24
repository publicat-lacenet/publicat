import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync, createReadStream } from 'node:fs'
import { unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { type Category, type Resource, type Library, normalize } from './model'

export class ResourceError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}
export type Asset = { key: string; mime: string; bytes: number }
export type Entry = Resource & { file?: Asset; poster?: Asset; autoCover?: boolean; author: string; center: string | null }
export type Catalog = { categories: Category[]; resources: Entry[]; revision: number }
export type Actor = { mode?: boolean; role: 'admin_global' | 'editor_profe' | 'editor_alumne'; id: string; center: string | null }

// Fora del projecte sincronitzat i de public/. Només per al servidor local de desenvolupament.
const root = join(process.env.LOCALAPPDATA || homedir(), 'Publicat-Lacenet', 'Recursos-local')
const index = join(root, 'catalog.json')

function initialCatalog(): Catalog {
  return {
    revision: 0,
    categories: ['Tutorials de PUBLI*CAT', 'Maleta pedagògica', 'Producció audiovisual',
      'Suport lingüístic', 'Materials didàctics', 'Eines i aplicacions', 'Altres']
      .map((name, i) => ({ id: 'cat-' + i, name, active: true })),
    resources: [{
      id: 'tutorial-llistes', tutorial: 'llistes', title: 'Com gestionar les llistes de reproducció',
      description: 'Aprèn a crear, editar i organitzar les llistes de reproducció del teu centre.',
      category: 'cat-0', teachers: true, featured: true, published: true, format: 'video',
      created: '2026-12-22T00:00:00Z', duration: 316, cover: false, author: 'Lacenet', center: null,
    }, {
      id: 'tutorial-visor', tutorial: 'visor', title: 'Com configurar el visor',
      description: 'Aprèn a configurar el logotip, la capçalera, el rellotge, els anuncis i la franja de missatges. Comprova el resultat a la pantalla de la biblioteca.',
      category: 'cat-0', teachers: true, featured: true, published: true, format: 'video',
      created: '2026-12-23T00:00:00Z', duration: 266, cover: false, author: 'Lacenet', center: null,
    }, {
      id: 'tutorial-contingut', tutorial: 'contingut', title: 'Com gestionar el contingut',
      description: 'Aprèn a cercar, publicar i compartir vídeos. Revisa les propostes de l’alumnat i demana correccions abans d’aprovar-les.',
      category: 'cat-0', teachers: true, featured: true, published: true, format: 'video',
      created: '2026-12-24T00:00:00Z', duration: 222, cover: false, author: 'Lacenet', center: null,
    }],
  }
}

export function readCatalog(): Catalog {
  try {
    return JSON.parse(readFileSync(index, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return initialCatalog()
    throw error
  }
}

export function visible(db: Catalog, actor: Actor, item: Entry) {
  return actor.role === 'admin_global' || (item.published &&
    db.categories.some(c => c.active && c.id === item.category) &&
    (actor.role === 'editor_profe' || (!item.teachers && !item.tutorial)))
}

export function library(db: Catalog, actor: Actor): Library {
  const admin = actor.role === 'admin_global'
  return {
    revision: db.revision, admin,
    categories: db.categories.filter(c => admin || c.active),
    resources: db.resources.filter(item => visible(db, actor, item)).map(entry => {
      const { id, title, description, category, teachers, featured, published, format, created,
        url, player, thumbnail, duration, tutorial, filename, size, cover } = entry
      return { id, title, description, category, teachers, featured, published, format, created,
        url, player, thumbnail, duration, tutorial, filename, size, cover }
    }),
  }
}

// Comprovació i canvi de nom sense await per serialitzar les escriptures del procés local.
export function commit(db: Catalog, revision: string | null) {
  if (revision !== String(db.revision) || db.revision !== readCatalog().revision) {
    throw new ResourceError('La biblioteca ha canviat. Actualitza la pàgina i torna-ho a provar.', 409)
  }
  mkdirSync(root, { recursive: true })
  const temp = join(root, randomUUID() + '.tmp')
  db.revision++
  writeFileSync(temp, JSON.stringify(db), { flag: 'wx' })
  renameSync(temp, index)
}

export function changeCategory(db: Catalog, form: FormData, method: string) {
  const list = db.categories
  const i = list.findIndex(c => c.id === form.get('id'))
  if (method !== 'POST' && i < 0) throw new ResourceError('Categoria inexistent', 404)
  if (method === 'DELETE') {
    if (db.resources.some(item => item.category === list[i].id)) {
      throw new ResourceError('Canvia de categoria els recursos associats abans d’eliminar-la.', 409)
    }
    list.splice(i, 1)
    return
  }
  const direction = form.get('direction')
  if (method === 'PATCH' && (direction === 'up' || direction === 'down')) {
    const target = i + (direction === 'up' ? -1 : 1)
    if (list[target]) [list[i], list[target]] = [list[target], list[i]]
    return
  }
  const name = String(form.get('name') || '').trim()
  if (!name || name.length > 60) throw new ResourceError('Indica un nom de fins a 60 caràcters.')
  if (list.some((c,j) => (method === 'POST' || i !== j) && normalize(c.name) === normalize(name))) {
    throw new ResourceError('Aquesta categoria ja existeix.')
  }
  if (method === 'POST') list.push({ name, id: randomUUID(), active: true })
  else list[i] = { ...list[i], name, active: form.has('active') }
}

export async function saveAsset(data: Buffer, mime: string, staged: Asset[]) {
  mkdirSync(root, { recursive: true })
  const asset = { key: randomUUID(), mime, bytes: data.length }
  await writeFile(join(root, asset.key), data, { flag: 'wx' })
  staged.push(asset)
  return asset
}

export async function discard(assets: (Asset | undefined)[]) {
  for (const asset of assets) {
    if (asset) await unlink(join(root, asset.key)).catch(() => console.warn('Ha quedat un fitxer local pendent de neteja.'))
  }
}

export function serveAsset(item: Entry, request: Request) {
  const part = new URL(request.url).searchParams.get('part')
  const asset = part === 'cover' ? item.poster : item.file
  if (!asset) throw new ResourceError('Fitxer no disponible', 404)
  const size = asset.bytes
  const range = request.headers.get('range')
  const match = range?.match(/^bytes=(\d*)-(\d*)$/)
  const start = match && !match[1] ? Math.max(0, size - Number(match[2])) : Number(match?.[1] || 0)
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  if (range && (!match || start > end)) return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}})
  const inline = part === 'cover' || (part === 'file' && ['image','video','audio','pdf'].includes(item.format))
  const headers = new Headers({
    'Cache-Control': 'private, no-store', 'Content-Type': asset.mime, 'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1),
    'Content-Disposition': inline ? 'inline' : "attachment; filename*=UTF-8''" + encodeURIComponent(item.filename || 'recurs').replaceAll("'", '%27'),
  })
  if (range) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  const stream = createReadStream(join(root, asset.key), { start, end })
  return new Response(Readable.toWeb(stream) as ReadableStream, { headers, status: range ? 206 : 200 })
}
