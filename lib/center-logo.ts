import { readImageDimensions } from './image-dimensions'

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024
const MIN_LOGO_DIMENSION = 256

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

export async function validateCenterLogo(file: File) {
  if (!(file.type in MIME_TO_EXTENSION)) {
    throw new Error('El logo ha de ser un fitxer PNG, JPG/JPEG o WebP')
  }
  if (file.size === 0 || file.size > MAX_LOGO_SIZE_BYTES) {
    throw new Error('El logo ha de pesar com a màxim 2 MB')
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const dimensions = readImageDimensions(bytes, file.type)

  if (!dimensions || dimensions.width < MIN_LOGO_DIMENSION || dimensions.height < MIN_LOGO_DIMENSION) {
    throw new Error('El logo ha de tenir com a mínim 256 × 256 píxels')
  }

  if (dimensions.width > 8192 || dimensions.height > 8192) {
    throw new Error('El logo no pot superar els 8192 píxels per costat')
  }

  return { extension: MIME_TO_EXTENSION[file.type], dimensions }
}

export const centerLogoConstraints = {
  maxSizeBytes: MAX_LOGO_SIZE_BYTES,
  minDimension: MIN_LOGO_DIMENSION,
  acceptedTypes: Object.keys(MIME_TO_EXTENSION),
}
