'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  CalendarDays,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Link as LinkIcon,
  Pencil,
  PlayCircle,
} from 'lucide-react'
import AdminLayout from '@/app/components/layout/AdminLayout'
import ZoomCover from '@/app/components/zoom/ZoomCover'
import ZoomDownloadButton from '@/app/components/zoom/ZoomDownloadButton'
import { useAuth } from '@/utils/supabase/useAuth'
import {
  ZOOM_LEVEL_LABELS,
  ZOOM_MATERIAL_LABELS,
  zoomSections,
  type ZoomMaterial,
  type ZoomMaterialCategory,
  type ZoomSequence,
} from '@/lib/zoom/types'

const categoryIcons = {
  video: PlayCircle,
  document: FileText,
  image: ImageIcon,
  activity: FileText,
  link: LinkIcon,
}

function tagsOf(sequence: ZoomSequence) {
  return (sequence.zoom_sequence_tags || []).flatMap((row) =>
    Array.isArray(row.tags) ? row.tags : row.tags ? [row.tags] : []
  )
}

export default function ZoomDetailPage() {
  const tr = useTranslation()
  const { id } = useParams<{ id: string }>()
  const { role } = useAuth()
  const [sequence, setSequence] = useState<ZoomSequence | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch(`/api/zoom/${id}`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error)
        setSequence(data.sequence)
      })
      .catch((error) => alert(error.message || 'No s’ha pogut carregar la seqüència'))
      .finally(() => setLoading(false))
  }, [id])

  const groups = useMemo(() => {
    const result = new Map<ZoomMaterialCategory, ZoomMaterial[]>()
    for (const material of sequence?.zoom_materials || []) {
      const values = result.get(material.category) || []
      values.push(material)
      result.set(material.category, values)
    }
    return result
  }, [sequence])

  const openMaterial = async (material: ZoomMaterial) => {
    const response = await fetch(`/api/zoom/materials/${material.id}/download`)
    const data = await response.json()
    if (!response.ok) {
      alert(data.error || 'No s’ha pogut obrir el material')
      return
    }
    window.open(data.url, '_blank', 'noopener,noreferrer')
  }

  if (loading || !sequence) {
    return (
      <AdminLayout>
        <div className="py-16 text-center">{loading ? tr("Carregant seqüència...") : tr("Seqüència no trobada")}</div>
      </AdminLayout>
    )
  }

  const today = new Date()
  const end = new Date(`${sequence.ends_on}T23:59:59`)
  const daysRemaining = Math.max(0, Math.ceil((end.getTime() - today.getTime()) / 86400000))

  return (
    <AdminLayout>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <Link href="/zoom" className="text-sm font-medium text-[#0F7F7B] hover:underline">
          {tr("← Tornar a Obre els ulls")}
        </Link>
        <div className="flex flex-wrap gap-2">
          {['admin_global', 'editor_profe'].includes(role || '') && (
            <ZoomDownloadButton sequenceId={sequence.id} />
          )}
          {role === 'admin_global' && (
            <Link
              href={`/zoom/${sequence.id}/editar`}
              className="inline-flex items-center gap-2 rounded-lg border border-[#F91248] px-4 py-2 font-medium text-[#F91248] hover:bg-red-50"
            >
              <Pencil className="h-4 w-4" />
              {tr("Editar")}
            </Link>
          )}
        </div>
      </div>

      <article className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-sm">
        <header className={sequence.cover_url ? 'grid md:grid-cols-[2fr_3fr]' : undefined}>
          {sequence.cover_url && <ZoomCover src={sequence.cover_url} />}
          <div className="min-w-0 self-center p-6 [overflow-wrap:anywhere] md:p-8 lg:px-10">
            <div className="mb-4 flex flex-wrap gap-2">
              {sequence.status === 'archived' && (
                <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-bold text-gray-700">{tr("ARXIVADA")}</span>
              )}
              {tagsOf(sequence).map((tag) => (
                <span key={tag.id} className="rounded-full bg-[#E8F8F7] px-3 py-1 text-xs font-medium text-[#0F7F7B]">
                  {tag.name}
                </span>
              ))}
            </div>
            <h1 className="font-[family-name:var(--font-montserrat)] text-3xl font-bold lg:text-4xl">
              {sequence.title}
            </h1>
            {sequence.subtitle && <p className="mt-3 text-xl text-[var(--color-gray)]">{sequence.subtitle}</p>}
            <div className="mt-5 flex flex-wrap gap-5 text-sm text-[var(--color-gray)]">
              <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4" />{sequence.starts_on} - {sequence.ends_on}</span>
              <span className="flex items-center gap-2"><GraduationCap className="h-4 w-4" />{tr(ZOOM_LEVEL_LABELS[sequence.education_level])}</span>
              {sequence.status === 'published' && daysRemaining > 0 && (
                <span className="font-semibold text-[#F91248]">{daysRemaining} {tr("dies restants")}</span>
              )}
            </div>
          </div>
        </header>
        <div className="grid gap-8 border-t border-[var(--color-border)] p-6 md:p-8 lg:px-10">
          {zoomSections(sequence).map(({ title, content }) => (
            <section key={title}>
              <h2 className="mb-3 font-[family-name:var(--font-montserrat)] text-2xl font-bold text-[#0F7F7B]">{tr(title)}</h2>
              <p className="whitespace-pre-wrap leading-7 text-gray-700">{content}</p>
            </section>
          ))}
        </div>
      </article>

      <section className="mt-8">
        <h2 className="mb-5 font-[family-name:var(--font-montserrat)] text-3xl font-bold">{tr("Materials")}</h2>
        {groups.size === 0 ? (
          <div className="rounded-xl bg-white py-10 text-center text-[var(--color-gray)]">{tr("Aquesta seqüència no té materials associats.")}</div>
        ) : (
          <div className="space-y-6">
            {Array.from(groups.entries()).map(([category, materials]) => {
              const Icon = categoryIcons[category]
              return (
                <div key={category} className="rounded-xl bg-white p-5 shadow-sm">
                  <h3 className="mb-4 flex items-center gap-2 text-xl font-bold">
                    <Icon className="h-5 w-5 text-[#16AFAA]" />
                    {tr(ZOOM_MATERIAL_LABELS[category])}
                  </h3>
                  <div className="divide-y">
                    {materials.map((material) => (
                      <div key={material.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 md:flex-row md:items-center">
                        <div className="flex-1">
                          <p className="font-semibold">{material.title}</p>
                          {material.description && <p className="mt-1 text-sm text-[var(--color-gray)]">{material.description}</p>}
                        </div>
                        <button
                          onClick={() => openMaterial(material)}
                          className="inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-gray-50"
                        >
                          {material.source_kind === 'file' ? <Download className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
                          {material.source_kind === 'file' ? tr("Descarregar") : tr("Obrir")}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </AdminLayout>
  )
}
