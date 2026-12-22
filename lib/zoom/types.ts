export type ZoomEducationLevel =
  | 'cicle_superior_primaria'
  | 'secundaria'
  | 'ambdos'

export type ZoomStatus = 'draft' | 'published' | 'archived'
export type ZoomMaterialCategory =
  | 'video'
  | 'document'
  | 'image'
  | 'activity'
  | 'link'
export type ZoomMaterialSource = 'catalog_video' | 'file' | 'external_url'

export interface ZoomTag {
  id: string
  name: string
}

export interface ZoomVideoReference {
  id: string
  title: string
  vimeo_url: string
  thumbnail_url: string | null
  duration_seconds: number | null
}

export interface ZoomMaterial {
  id: string
  sequence_id: string
  category: ZoomMaterialCategory
  source_kind: ZoomMaterialSource
  video_id: string | null
  external_url: string | null
  storage_path: string | null
  original_file_name: string | null
  mime_type: string | null
  size_bytes: number | null
  upload_status: 'pending' | 'ready'
  title: string
  description: string | null
  position: number
  videos?: ZoomVideoReference | ZoomVideoReference[] | null
}

export interface ZoomSequence {
  id: string
  title: string
  subtitle: string | null
  summary: string
  objectives_text: string | null
  activities_text: string | null
  recommendations_text: string | null
  publication_month: string
  starts_on: string
  ends_on: string
  education_level: ZoomEducationLevel
  status: ZoomStatus
  published_at: string | null
  is_featured: boolean
  cover_storage_path: string | null
  cover_file_name: string | null
  cover_mime_type: string | null
  cover_size_bytes: number | null
  cover_upload_status: 'missing' | 'pending' | 'ready'
  created_at: string
  updated_at: string
  zoom_sequence_tags?: Array<{ tags: ZoomTag | ZoomTag[] | null }>
  zoom_materials?: ZoomMaterial[]
  cover_url?: string | null
}

export const ZOOM_OPTIONAL_SECTIONS = [
  ['objectives_text', 'Objectius pedagògics'],
  ['activities_text', 'Desenvolupament i activitats'],
  ['recommendations_text', 'Recomanacions d’ús'],
] as const

// La vista de detall i el PDF han de mostrar exactament els mateixos apartats.
export function zoomSections(sequence: ZoomSequence) {
  const sections = [{ title: 'Resum', content: sequence.summary }]
  for (const [key, title] of ZOOM_OPTIONAL_SECTIONS) {
    const content = sequence[key]?.trim()
    if (content) sections.push({ title, content })
  }
  return sections
}

export const ZOOM_LEVEL_LABELS: Record<ZoomEducationLevel, string> = {
  cicle_superior_primaria: 'Cicle superior de primària',
  secundaria: 'Secundària',
  ambdos: 'Cicle superior i secundària',
}

export const ZOOM_MATERIAL_LABELS: Record<ZoomMaterialCategory, string> = {
  video: 'Vídeos',
  document: 'Documents',
  image: 'Imatges',
  activity: 'Activitats',
  link: 'Enllaços',
}
