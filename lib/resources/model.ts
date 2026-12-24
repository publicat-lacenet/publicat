export const formats = {
  video: 'Vídeo', pdf: 'PDF', document: 'Document', presentation: 'Presentació',
  sheet: 'Full de càlcul', image: 'Imatge', audio: 'Àudio', link: 'Enllaç', zip: 'ZIP',
} as const

export type Format = keyof typeof formats
export type Category = { id: string; name: string; active: boolean }
export type Resource = {
  id: string
  title: string
  description: string
  category: string
  teachers: boolean
  featured: boolean
  published: boolean
  format: Format
  created: string
  url?: string
  player?: string
  thumbnail?: string
  duration?: number
  tutorial?: 'llistes' | 'visor' | 'contingut'
  filename?: string
  size?: number
  cover: boolean
}
export type Library = { categories: Category[]; resources: Resource[]; admin: boolean; revision: number; shared?: boolean }

export const maxBytes = 50 * 1024 * 1024
export const fileTypes: Record<string, [Format, string]> = {
  pdf: ['pdf', 'application/pdf'],
  doc: ['document', 'application/msword'],
  docx: ['document', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  odt: ['document', 'application/vnd.oasis.opendocument.text'],
  ppt: ['presentation', 'application/vnd.ms-powerpoint'],
  pptx: ['presentation', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  odp: ['presentation', 'application/vnd.oasis.opendocument.presentation'],
  xls: ['sheet', 'application/vnd.ms-excel'],
  xlsx: ['sheet', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ods: ['sheet', 'application/vnd.oasis.opendocument.spreadsheet'],
  png: ['image', 'image/png'], jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'],
  webp: ['image', 'image/webp'], mp3: ['audio', 'audio/mpeg'], wav: ['audio', 'audio/wav'],
  ogg: ['audio', 'audio/ogg'], mp4: ['video', 'video/mp4'], webm: ['video', 'video/webm'],
  mov: ['video', 'video/quicktime'], zip: ['zip', 'application/zip'],
}

export const fileAccept = Object.keys(fileTypes).map(ext => '.' + ext).join(',')
export const mediaUrl = (id: string, part: 'cover' | 'file' | 'download') =>
  '/api/recursos/' + encodeURIComponent(id) + '?part=' + part

export function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

export function filterResources(items: Resource[], search: string, category: string, format: string, order: string) {
  const term = normalize(search)
  return items.filter(item => (!category || category === item.category) && (!format || format === item.format)
    && normalize(item.title + ' ' + item.description).includes(term))
    .sort((a,b) => Number(b.featured) - Number(a.featured) || (order === 'alpha'
      ? a.title.localeCompare(b.title, 'ca')
      : (order === 'old' ? 1 : -1) * a.created.localeCompare(b.created)))
}
