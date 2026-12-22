'use client'

import * as tus from 'tus-js-client'
import { validateCoverDimensions, validateUpload } from './validation'

export async function validateCoverFile(file: File) {
  validateUpload('cover', { fileName: file.name, sizeBytes: file.size, mimeType: file.type })
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
  } catch {
    throw new Error('No s’ha pogut llegir la imatge. Tria una altra portada.')
  } finally {
    URL.revokeObjectURL(url)
  }
  validateCoverDimensions({ width: image.naturalWidth, height: image.naturalHeight })
}

interface ZoomUploadTicket {
  upload_id: string
  storage_path: string
  token: string
  endpoint: string
  bucket: string
}

export function uploadZoomFile(
  file: File,
  ticket: ZoomUploadTicket,
  onProgress?: (percentage: number) => void
) {
  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: ticket.endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
        'x-signature': ticket.token,
        'x-upsert': 'false',
      },
      uploadDataDuringCreation: true,
      chunkSize: 6 * 1024 * 1024,
      removeFingerprintOnSuccess: true,
      metadata: {
        bucketName: ticket.bucket,
        objectName: ticket.storage_path,
        contentType: file.type,
        cacheControl: '3600',
      },
      onError: reject,
      onProgress: (uploaded, total) => {
        onProgress?.(total > 0 ? Math.round((uploaded / total) * 100) : 0)
      },
      onSuccess: () => resolve(),
    })

    upload.start()
  })
}
