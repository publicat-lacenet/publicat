'use client'

import fontkit from '@pdf-lib/fontkit'
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFString,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib'
import { downloadZip } from 'client-zip'
import {
  ZOOM_LEVEL_LABELS,
  ZOOM_MATERIAL_LABELS,
  zoomSections,
  type ZoomMaterial,
  type ZoomSequence,
} from './types'

type ManifestMaterial = ZoomMaterial & { download_url?: string | null }
type ManifestSequence = Omit<ZoomSequence, 'zoom_materials'> & {
  zoom_materials: ManifestMaterial[]
}

function tagsOf(sequence: ZoomSequence) {
  return (sequence.zoom_sequence_tags || [])
    .flatMap((row) => (Array.isArray(row.tags) ? row.tags : row.tags ? [row.tags] : []))
    .map((tag) => tag.name)
}

function videoOf(material: ZoomMaterial) {
  return Array.isArray(material.videos) ? material.videos[0] : material.videos
}

function safeName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'material'
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number) {
  const lines: string[] = []
  for (const paragraph of text.split(/\r?\n/)) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    const words = paragraph.split(/\s+/)
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate
      } else {
        if (line) lines.push(line)
        line = word
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

function addUriAnnotation(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  url: string
) {
  const context = page.doc.context
  const annotation = context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
  })
  const annotationRef = context.register(annotation)
  const existing = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
  const annotations = existing || context.obj([])
  annotations.push(annotationRef)
  page.node.set(PDFName.of('Annots'), annotations)
}

async function createSequencePdf(sequence: ManifestSequence) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const fontBytes = await fetch('/fonts/inter-latin-400-normal.woff').then((response) => {
    if (!response.ok) throw new Error('No s’ha pogut carregar la tipografia del PDF')
    return response.arrayBuffer()
  })
  const font = await pdf.embedFont(fontBytes, { subset: true })

  const pageSize: [number, number] = [595.28, 841.89]
  const margin = 48
  let page = pdf.addPage(pageSize)
  let y = pageSize[1] - margin

  const ensureSpace = (height: number) => {
    if (y - height < margin) {
      page = pdf.addPage(pageSize)
      y = pageSize[1] - margin
    }
  }

  const drawLines = (
    text: string,
    size: number,
    color = rgb(0.07, 0.1, 0.15),
    indent = 0
  ) => {
    const lineHeight = size * 1.45
    const lines = wrapText(text, font, size, pageSize[0] - margin * 2 - indent)
    for (const line of lines) {
      ensureSpace(lineHeight)
      if (line) page.drawText(line, { x: margin + indent, y, size, font, color })
      y -= lineHeight
    }
  }

  const heading = (text: string, color = rgb(15 / 255, 127 / 255, 123 / 255)) => {
    ensureSpace(34)
    y -= 10
    page.drawText(text, {
      x: margin,
      y,
      size: 15,
      font,
      color,
    })
    y -= 24
  }

  page.drawRectangle({
    x: 0,
    y: pageSize[1] - 150,
    width: pageSize[0],
    height: 150,
    color: rgb(0.996, 0.867, 0.173),
  })
  page.drawText('PUBLI*CAT · OBRE ELS ULLS', {
    x: margin,
    y: pageSize[1] - 54,
    size: 13,
    font,
    color: rgb(0.07, 0.1, 0.15),
  })
  const titleLines = wrapText(sequence.title, font, 25, pageSize[0] - margin * 2)
  titleLines.slice(0, 2).forEach((line, index) => {
    page.drawText(line, {
      x: margin,
      y: pageSize[1] - 88 - index * 31,
      size: 25,
      font,
      color: rgb(0.07, 0.1, 0.15),
    })
  })
  y = pageSize[1] - 182

  if (sequence.subtitle) drawLines(sequence.subtitle, 13, rgb(0.29, 0.33, 0.39))
  drawLines(
    `${sequence.starts_on} - ${sequence.ends_on} · ${ZOOM_LEVEL_LABELS[sequence.education_level]}`,
    10,
    rgb(0.29, 0.33, 0.39)
  )
  drawLines(`Etiquetes: ${tagsOf(sequence).join(', ')}`, 10, rgb(0.29, 0.33, 0.39))

  for (const { title, content } of zoomSections(sequence)) {
    heading(title)
    drawLines(content, 10.5)
  }

  heading('Materials associats', rgb(0.98, 0.07, 0.28))
  for (const material of sequence.zoom_materials) {
    const video = videoOf(material)
    const url =
      material.source_kind === 'external_url'
        ? material.external_url
        : material.source_kind === 'catalog_video'
          ? video?.vimeo_url
          : null
    const label = `${material.position + 1}. ${material.title} · ${ZOOM_MATERIAL_LABELS[material.category]}`
    ensureSpace(34)
    const lineY = y
    drawLines(label, 10.5, rgb(0.06, 0.48, 0.46))
    if (material.description) drawLines(material.description, 9.5, rgb(0.29, 0.33, 0.39), 12)
    if (url) {
      const urlLabel = 'Obrir recurs'
      ensureSpace(20)
      page.drawText(urlLabel, {
        x: margin + 12,
        y,
        size: 9.5,
        font,
        color: rgb(0.06, 0.48, 0.46),
      })
      addUriAnnotation(
        page,
        margin + 12,
        y - 2,
        font.widthOfTextAtSize(urlLabel, 9.5),
        12,
        url
      )
      y -= 18
    } else if (material.source_kind === 'file') {
      page.drawText(`Fitxer inclòs al ZIP: ${material.original_file_name || material.title}`, {
        x: margin + 12,
        y,
        size: 9.5,
        font,
        color: rgb(0.29, 0.33, 0.39),
      })
      y -= 18
    }
    if (lineY === y) y -= 8
  }

  const pages = pdf.getPages()
  pages.forEach((pdfPage, index) => {
    pdfPage.drawText(`${index + 1} / ${pages.length}`, {
      x: pageSize[0] - margin - 30,
      y: 22,
      size: 8,
      font,
      color: rgb(0.42, 0.45, 0.5),
    })
  })
  return pdf.save()
}

async function preflight(url: string) {
  let response = await fetch(url, { method: 'HEAD' })
  if (!response.ok) {
    response = await fetch(url, { headers: { Range: 'bytes=0-0' } })
  }
  if (!response.ok) throw new Error('Un dels materials no està disponible')
}

export async function downloadZoomPackage(sequenceId: string) {
  const manifestResponse = await fetch(`/api/zoom/${sequenceId}/download-manifest`)
  const manifest = await manifestResponse.json()
  if (!manifestResponse.ok) {
    throw new Error(manifest.error || 'No s’ha pogut preparar el paquet')
  }
  const sequence = manifest.sequence as ManifestSequence
  const fileMaterials = sequence.zoom_materials.filter((material) => material.source_kind === 'file')
  if (sequence.cover_storage_path && (!sequence.cover_url || !sequence.cover_file_name)) {
    throw new Error('La portada no està disponible. Torna a provar la descàrrega.')
  }
  if (fileMaterials.some((material) => !material.download_url)) {
    throw new Error('Hi ha fitxers pendents o no disponibles. Torna a provar la descàrrega.')
  }
  const urls = [
    ...(sequence.cover_url ? [sequence.cover_url] : []),
    ...fileMaterials.map((material) => material.download_url!),
  ]
  await Promise.all(urls.map(preflight))

  const pdfBytes = await createSequencePdf(sequence)
  async function* files() {
    yield { name: 'fitxa-obre-els-ulls.pdf', input: pdfBytes }
    if (sequence.cover_url && sequence.cover_file_name) {
      const response = await fetch(sequence.cover_url)
      if (!response.ok) throw new Error('No s’ha pogut descarregar la portada')
      yield { name: `00-portada-${safeName(sequence.cover_file_name)}`, input: response }
    }
    for (const material of fileMaterials) {
      const response = await fetch(material.download_url!)
      if (!response.ok) throw new Error(`No s’ha pogut descarregar ${material.title}`)
      const order = String(material.position + 1).padStart(2, '0')
      yield {
        name: `${order}-${safeName(material.original_file_name || material.title)}`,
        input: response,
      }
    }
  }

  const zipResponse = downloadZip(files(), { buffersAreUTF8: true })
  const fileName = `obre-els-ulls-${safeName(sequence.title)}.zip`
  const windowWithPicker = window as typeof window & {
    showSaveFilePicker?: (options: {
      suggestedName: string
      types: Array<{ description: string; accept: Record<string, string[]> }>
    }) => Promise<{ createWritable: () => Promise<WritableStream> }>
  }

  if (windowWithPicker.showSaveFilePicker && zipResponse.body && navigator.userActivation?.isActive !== false) {
    const handle = await windowWithPicker.showSaveFilePicker({
      suggestedName: fileName,
      types: [{ description: 'Fitxer ZIP', accept: { 'application/zip': ['.zip'] } }],
    })
    const writable = await handle.createWritable()
    await zipResponse.body.pipeTo(writable)
    return
  }

  const blob = await zipResponse.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  // El navegador pot començar a llegir el blob després que acabi el clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
