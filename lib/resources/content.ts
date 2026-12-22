import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { isTutorialVideo } from '@/lib/tutorials'
import { verifyUpload } from './cloud'
import { fileTypes, maxBytes, type Resource } from './model'
import { type Actor, type Asset, type Entry, ResourceError, saveAsset } from './storage'

function matches(data: Buffer, ext: string) {
  const starts = (hex: string) => data.subarray(0, hex.length / 2).equals(Buffer.from(hex, 'hex'))
  const code = (i: number, length = 4) => data.toString('latin1', i, i + length)
  switch (ext) {
    case 'pdf': return code(0,5) === '%PDF-'
    case 'jpg': case 'jpeg': return starts('ffd8ff')
    case 'png': return starts('89504e470d0a1a0a')
    case 'webp': return code(0) === 'RIFF' && code(8) === 'WEBP'
    case 'wav': return code(0) === 'RIFF' && code(8) === 'WAVE'
    case 'mp3': return code(0,3) === 'ID3' || (data[0] === 255 && (data[1] & 224) === 224)
    case 'ogg': return code(0) === 'OggS'
    case 'mp4': case 'mov': return ['ftyp','moov','mdat','wide'].includes(code(4))
    case 'webm': return starts('1a45dfa3')
    case 'doc': case 'ppt': case 'xls': return starts('d0cf11e0a1b11ae1')
    default: return starts('504b0304') || starts('504b0506')
  }
}

async function validate(file: File, cover = false) {
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  const type = Object.hasOwn(fileTypes, ext) && fileTypes[ext]
  if (!type || (cover && type[0] !== 'image')) throw new ResourceError('El format del fitxer no és compatible.')
  if (!file.size || file.size > maxBytes) throw new ResourceError('El fitxer és buit o supera els 50 MB.')
  const data = Buffer.from(await file.arrayBuffer())
  if (!matches(data, ext)) throw new ResourceError('El contingut del fitxer no coincideix amb l’extensió.')
  return { data, format: type[0], mime: type[1] }
}

// Poppler és opcional. Si falta o el PDF està protegit, la targeta utilitza la icona.
function pdfCover(data: Buffer) {
  return new Promise<Buffer | null>(resolve => {
    const child = spawn('pdftoppm', ['-singlefile', '-scale-to', '640', '-jpeg', '-'], {
      timeout: 5000, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    })
    const chunks: Buffer[] = []
    child.on('error', () => resolve(null))
    child.stdin.on('error', () => resolve(null))
    child.stdout.on('data', chunk => chunks.push(chunk))
    child.on('close', code => resolve(code === 0 && chunks.length ? Buffer.concat(chunks) : null))
    child.stdin.end(data)
  })
}

export async function remoteSource(value: string, video: boolean): Promise<Partial<Resource>> {
  let url: URL
  try { url = new URL(value) } catch { throw new ResourceError('Escriu un enllaç complet amb https://') }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || value.length > 2048) {
    throw new ResourceError('L’enllaç ha de ser HTTP o HTTPS i no pot contenir credencials.')
  }
  const host = url.hostname.replace(/^(www|m)\./, '')
  const vimeo = ['vimeo.com','player.vimeo.com'].includes(host) && url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?\/?$/)
  if (vimeo && isTutorialVideo(vimeo[1])) throw new ResourceError('Aquest videotutorial ja té un accés específic per rol.')
  if (!video) return { url: url.href, format: 'link' }
  if (vimeo) {
    const hash = vimeo[2] || url.searchParams.get('h')
    if (hash && !/^[a-zA-Z0-9]+$/.test(hash)) throw new ResourceError('L’enllaç de Vimeo és incorrecte.')
    const link = 'https://vimeo.com/' + vimeo[1] + (hash ? '/' + hash : '')
    const player = 'https://player.vimeo.com/video/' + vimeo[1] + (hash ? '?h=' + hash : '')
    const result: Partial<Resource> = { format: 'video', url: link, player }
    try {
      const response = await fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(link), {
        signal: AbortSignal.timeout(4500), redirect: 'error', cache: 'no-store',
      })
      if (response.ok) {
        const info = await response.json()
        if (typeof info.thumbnail_url === 'string' && info.thumbnail_url.startsWith('https://i.vimeocdn.com/')) result.thumbnail = info.thumbnail_url
        if (Number.isFinite(info.duration)) result.duration = info.duration
      }
    } catch { /* La miniatura és opcional. */ }
    return result
  }
  const youtube = host === 'youtu.be' ? url.pathname.slice(1) :
    ['youtube.com','youtube-nocookie.com'].includes(host) &&
    (url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1])
  if (!youtube || !/^[\w-]{11}$/.test(youtube)) throw new ResourceError('Introdueix un vídeo de Vimeo o de YouTube.')
  return {
    format: 'video', url: 'https://youtu.be/' + youtube, player: 'https://www.youtube-nocookie.com/embed/' + youtube,
    thumbnail: 'https://i.ytimg.com/vi/' + youtube + '/hqdefault.jpg',
  }
}

export async function buildEntry(form: FormData, actor: Actor, staged: Asset[], old?: Entry, shared = false): Promise<Entry> {
  const title = String(form.get('title') || '').trim()
  const description = String(form.get('description') || '').trim()
  if (!title || !description || title.length > 140 || description.length > 3000) {
    throw new ResourceError('Cal un títol de fins a 140 caràcters i una descripció de fins a 3.000.')
  }
  const item: Entry = {
    id: old?.id ?? randomUUID(), title, description, category: String(form.get('category')),
    teachers: !!old?.tutorial || form.has('teachers'), published: form.has('published'), featured: form.has('featured'),
    created: old?.created ?? new Date().toISOString(), author: old?.author ?? actor.id, center: old ? old.center : actor.center,
    format: 'link', cover: false,
  }
  const mode = form.get('mode')
  const file = form.get('file')
  const cover = form.get('cover')
  const uploaded = shared && mode === 'file' && !old?.tutorial && await verifyUpload(actor,form,'file',matches)
  const poster = shared && await verifyUpload(actor,form,'cover',matches)
  const keep = old && (old.tutorial || (mode === 'file' && old.file && !uploaded && !(file instanceof File && file.size)))
  if (keep) {
    Object.assign(item, { tutorial: old.tutorial, format: old.format, file: old.file,
      size: old.size, filename: old.filename, duration: old.duration })
  } else if (uploaded) {
    item.format = uploaded.format
    item.file = uploaded.asset
    item.filename = uploaded.name
    item.size = uploaded.asset.bytes
  } else if (mode === 'file') {
    if (shared) throw new ResourceError('Selecciona un fitxer per pujar.')
    if (!(file instanceof File) || !file.size) throw new ResourceError('Selecciona un fitxer.')
    const { data, format, mime } = await validate(file)
    item.format = format
    item.file = await saveAsset(data, mime, staged)
    item.filename = file.name
    item.size = data.length
    if (format === 'pdf' && !(cover instanceof File && cover.size) && (!old?.poster || form.has('removeCover') || old.autoCover)) {
      const jpg = await pdfCover(data)
      if (jpg) {
        item.poster = await saveAsset(jpg, 'image/jpeg', staged)
        item.autoCover = true
      }
    }
  } else if (mode === 'video' || mode === 'link') {
    Object.assign(item, await remoteSource(String(form.get('url') || ''), mode === 'video'))
  } else throw new ResourceError('Selecciona un tipus de contingut.')
  if (poster) {
    item.poster = poster.asset
  } else if (!shared && cover instanceof File && cover.size) {
    const { data, mime } = await validate(cover, true)
    item.poster = await saveAsset(data, mime, staged)
  } else if (old?.poster && !form.has('removeCover') && (keep || !old.autoCover)) {
    item.poster = old.poster
    item.autoCover = old.autoCover
  }
  item.cover = !!item.poster
  return item
}
