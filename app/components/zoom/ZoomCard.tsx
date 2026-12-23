'use client'

import { useLanguage } from '@/app/components/layout/LanguageProvider'
import { useTranslation } from '@/app/components/layout/useTranslation'
import Link from 'next/link'
import { ArrowRight, CalendarDays, GraduationCap } from 'lucide-react'
import { ZOOM_LEVEL_LABELS, type ZoomSequence } from '@/lib/zoom/types'
import ZoomCover from './ZoomCover'

function tagsOf(sequence: ZoomSequence) {
  return (sequence.zoom_sequence_tags || []).flatMap((row) =>
    Array.isArray(row.tags) ? row.tags : row.tags ? [row.tags] : []
  )
}

export default function ZoomCard({
  sequence,
  featured = false,
}: {
  sequence: ZoomSequence
  featured?: boolean
}) {
  const language = useLanguage()
  const tr = useTranslation()
  return (
    <Link
      href={`/zoom/${sequence.id}`}
      className={`group overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-sm transition hover:border-[#16AFAA] hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F7F7B] ${
        featured ? 'grid md:grid-cols-[2fr_3fr]' : 'block'
      }`}
    >
      <ZoomCover src={sequence.cover_url} compact={!featured} />
      <div className={`min-w-0 p-5 [overflow-wrap:anywhere] ${featured ? 'self-center md:p-7 lg:px-9' : ''}`}>
        <div className="mb-3 flex flex-wrap gap-2">
          {featured && (
            <span className="rounded-full bg-[#F91248] px-3 py-1 text-xs font-semibold text-white">
              {tr("Proposta destacada")}
            </span>
          )}
          {sequence.status === 'archived' && (
            <span className="rounded-full bg-gray-200 px-3 py-1 text-xs font-semibold text-gray-700">
              {tr("Arxivada")}
            </span>
          )}
          {tagsOf(sequence).map((tag) => (
            <span
              key={tag.id}
              className="rounded-full bg-[#E8F8F7] px-3 py-1 text-xs font-medium text-[#0F7F7B]"
            >
              {tag.name}
            </span>
          ))}
        </div>
        <h2 className={`font-bold text-[var(--color-dark)] ${featured ? 'text-2xl lg:text-3xl' : 'text-xl'}`}>
          {sequence.title}
        </h2>
        {sequence.subtitle && (
          <p className="mt-1 text-sm font-medium text-[var(--color-gray)]">
            {sequence.subtitle}
          </p>
        )}
        <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[var(--color-gray)]">
          {sequence.summary}
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-[var(--color-gray)]">
          <span className="flex items-center gap-1">
            <CalendarDays className="h-4 w-4" />
            {featured ? (
              <span className="first-letter:uppercase">{new Date(sequence.publication_month).toLocaleDateString(language, {
                month: 'long', year: 'numeric', timeZone: 'UTC',
              })}</span>
            ) : `${sequence.starts_on} - ${sequence.ends_on}`}
          </span>
          <span className="flex items-center gap-1">
            <GraduationCap className="h-4 w-4" />
            {tr(ZOOM_LEVEL_LABELS[sequence.education_level])}
          </span>
        </div>
        {featured && (
          <span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#0F7F7B] group-hover:underline">
            {tr("Veure seqüència")} <ArrowRight aria-hidden className="h-4 w-4" />
          </span>
        )}
      </div>
    </Link>
  )
}
