import type {
  ZoomEducationLevel,
  ZoomMaterialCategory,
} from './types'

export const ZOOM_BUCKET = 'zoom-materials'
export const ZOOM_MAX_FILE_BYTES = 20 * 1024 * 1024
export const ZOOM_MAX_COVER_BYTES = 5 * 1024 * 1024
export const ZOOM_COVER_LONG_SIDE = 800
export const ZOOM_COVER_SHORT_SIDE = 450
export const ZOOM_MAX_TOTAL_BYTES = 200 * 1024 * 1024
export const ZOOM_MAX_FILES = 20

export const ZOOM_FILE_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'image/png',
  'image/jpeg',
  'image/webp',
])

export const ZOOM_COVER_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
])

const LEVELS = new Set<ZoomEducationLevel>([
  'cicle_superior_primaria',
  'secundaria',
  'ambdos',
])

const FILE_CATEGORIES = new Set<ZoomMaterialCategory>([
  'document',
  'image',
  'activity',
])

const MIME_EXTENSIONS: Record<string, Set<string>> = {
  'application/pdf': new Set(['pdf']),
  'application/vnd.ms-powerpoint': new Set(['ppt']),
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': new Set(['pptx']),
  'application/vnd.oasis.opendocument.text': new Set(['odt']),
  'image/png': new Set(['png']),
  'image/jpeg': new Set(['jpg', 'jpeg']),
  'image/webp': new Set(['webp']),
}

const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
])

export class ZoomValidationError extends Error {}

export function validateCoverDimensions(size: { width: number; height: number } | null) {
  if (!size) throw new ZoomValidationError('No s’ha pogut llegir la imatge. Tria una altra portada.')
  const { width, height } = size
  if (
    Math.max(width, height) < ZOOM_COVER_LONG_SIDE ||
    Math.min(width, height) < ZOOM_COVER_SHORT_SIDE
  ) {
    throw new ZoomValidationError(
      `La imatge fa ${width} × ${height} píxels. Calen almenys ${ZOOM_COVER_LONG_SIDE} píxels al costat llarg i ${ZOOM_COVER_SHORT_SIDE} al curt. Tria una imatge de més resolució.`
    )
  }
}

export function assertHttpUrl(value: string) {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ZoomValidationError('L’enllaç no és una URL vàlida')
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new ZoomValidationError('L’enllaç ha de començar per http o https')
  }
}

export function normalizeMonth(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) {
    throw new ZoomValidationError('Cal indicar un mes de publicació vàlid')
  }
  return `${value}-01`
}

function optionalText(value: unknown) {
  if (value == null) return null
  if (typeof value !== 'string') throw new ZoomValidationError('El contingut ha de ser text')
  return value.trim() || null
}

export function validateSequencePayload(body: Record<string, unknown>) {
  for (const field of ['title', 'summary']) {
    if (typeof body[field] !== 'string' || !body[field].trim()) {
      throw new ZoomValidationError('Cal omplir tots els camps obligatoris')
    }
  }

  if (
    typeof body.education_level !== 'string'
    || !LEVELS.has(body.education_level as ZoomEducationLevel)
  ) {
    throw new ZoomValidationError('El nivell educatiu no és vàlid')
  }

  const tagIds = Array.isArray(body.tag_ids)
    ? body.tag_ids.filter((id): id is string => typeof id === 'string' && !!id)
    : []

  if (tagIds.length === 0) {
    throw new ZoomValidationError('Cal seleccionar almenys una etiqueta global')
  }

  const publicationMonth = normalizeMonth(body.publication_month)

  return {
    title: (body.title as string).trim(),
    subtitle: optionalText(body.subtitle),
    summary: (body.summary as string).trim(),
    objectives_text: optionalText(body.objectives_text),
    activities_text: optionalText(body.activities_text),
    recommendations_text: optionalText(body.recommendations_text),
    publication_month: publicationMonth,
    starts_on: publicationMonth,
    ends_on: publicationMonth,
    education_level: body.education_level as ZoomEducationLevel,
    tag_ids: [...new Set(tagIds)],
  }
}

export function validateUpload(
  kind: 'cover' | 'material',
  input: {
    fileName: unknown
    mimeType: unknown
    sizeBytes: unknown
    category?: unknown
  }
) {
  if (
    typeof input.fileName !== 'string'
    || !input.fileName.trim()
    || typeof input.mimeType !== 'string'
    || typeof input.sizeBytes !== 'number'
    || !Number.isSafeInteger(input.sizeBytes)
    || input.sizeBytes <= 0
  ) {
    throw new ZoomValidationError('Les dades del fitxer no són vàlides')
  }

  if (kind === 'cover') {
    if (!ZOOM_COVER_MIME_TYPES.has(input.mimeType)) {
      throw new ZoomValidationError('La portada ha de ser PNG, JPG o WebP')
    }
    if (input.sizeBytes > ZOOM_MAX_COVER_BYTES) {
      throw new ZoomValidationError('La portada no pot superar els 5 MB')
    }
  } else {
    if (!ZOOM_FILE_MIME_TYPES.has(input.mimeType)) {
      throw new ZoomValidationError('Aquest format de fitxer no està admès')
    }
    if (input.sizeBytes > ZOOM_MAX_FILE_BYTES) {
      throw new ZoomValidationError('Cada material pot ocupar com a màxim 20 MB')
    }
    if (
      typeof input.category !== 'string'
      || !FILE_CATEGORIES.has(input.category as ZoomMaterialCategory)
    ) {
      throw new ZoomValidationError('La categoria del material no és vàlida')
    }
    if (input.category === 'image' && !IMAGE_MIME_TYPES.has(input.mimeType)) {
      throw new ZoomValidationError('La categoria imatge només admet PNG, JPG o WebP')
    }
    if (input.category === 'document' && !DOCUMENT_MIME_TYPES.has(input.mimeType)) {
      throw new ZoomValidationError('La categoria document només admet PDF, PPT/PPTX o ODT')
    }
  }

  const extension = input.fileName.includes('.')
    ? input.fileName.split('.').pop()!.toLowerCase()
    : ''
  if (!extension || !MIME_EXTENSIONS[input.mimeType]?.has(extension)) {
    throw new ZoomValidationError('L’extensió del fitxer no coincideix amb el format declarat')
  }

  return {
    fileName: input.fileName.trim(),
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    category: input.category as ZoomMaterialCategory | undefined,
  }
}

export function safeStorageFileName(fileName: string) {
  const extension = fileName.includes('.')
    ? `.${fileName.split('.').pop()!.toLowerCase()}`
    : ''
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return `${base || 'fitxer'}${extension}`
}
