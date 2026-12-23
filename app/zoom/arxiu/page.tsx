'use client'

import { useCallback, useEffect, useState } from 'react'
import AdminLayout from '@/app/components/layout/AdminLayout'
import PageHeader from '@/app/components/ui/PageHeader'
import ZoomCard from '@/app/components/zoom/ZoomCard'
import type { ZoomSequence, ZoomTag } from '@/lib/zoom/types'

export default function ZoomArchivePage() {
  const [sequences, setSequences] = useState<ZoomSequence[]>([])
  const [tags, setTags] = useState<ZoomTag[]>([])
  const [filters, setFilters] = useState({
    search: '',
    year: '',
    month: '',
    tagId: '',
    level: 'all',
    order: 'recent',
  })
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams({ view: 'archive', ...filters })
    const response = await fetch(`/api/zoom?${params}`)
    const data = await response.json()
    setSequences(response.ok ? data.sequences || [] : [])
    setLoading(false)
  }, [filters])

  useEffect(() => {
    fetch('/api/tags').then((response) => response.json()).then((data) => setTags(data.tags || []))
  }, [])
  useEffect(() => {
    const timer = setTimeout(load, 250)
    return () => clearTimeout(timer)
  }, [load])

  return (
    <AdminLayout>
      <PageHeader title="Arxiu d’Obre els ulls" description="Consulta i reutilitza les seqüències didàctiques publicades anteriorment" />
      <div className="mb-6 grid gap-3 rounded-xl bg-white p-4 shadow-sm md:grid-cols-3 xl:grid-cols-6">
        <input
          value={filters.search}
          onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          placeholder="Cerca..."
          className="rounded-lg border px-3 py-2 xl:col-span-2"
        />
        <input
          value={filters.year}
          onChange={(event) => setFilters({ ...filters, year: event.target.value })}
          placeholder="Any"
          inputMode="numeric"
          className="rounded-lg border px-3 py-2"
        />
        <select value={filters.month} onChange={(event) => setFilters({ ...filters, month: event.target.value })} className="rounded-lg border px-3 py-2">
          <option value="">Tots els mesos</option>
          {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0')).map((month) => (
            <option key={month} value={month}>{month}</option>
          ))}
        </select>
        <select value={filters.tagId} onChange={(event) => setFilters({ ...filters, tagId: event.target.value })} className="rounded-lg border px-3 py-2">
          <option value="">Totes les etiquetes</option>
          {tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
        </select>
        <select value={filters.level} onChange={(event) => setFilters({ ...filters, level: event.target.value })} className="rounded-lg border px-3 py-2">
          <option value="all">Tots els nivells</option>
          <option value="cicle_superior_primaria">Cicle superior</option>
          <option value="secundaria">Secundària</option>
          <option value="ambdos">Tots dos</option>
        </select>
        <select value={filters.order} onChange={(event) => setFilters({ ...filters, order: event.target.value })} className="rounded-lg border px-3 py-2">
          <option value="recent">Més recents</option>
          <option value="oldest">Més antigues</option>
        </select>
      </div>
      {loading ? (
        <div className="py-12 text-center">Carregant arxiu...</div>
      ) : sequences.length === 0 ? (
        <div className="rounded-xl bg-white py-12 text-center text-[var(--color-gray)]">No s’han trobat seqüències.</div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {sequences.map((sequence) => <ZoomCard key={sequence.id} sequence={sequence} />)}
        </div>
      )}
    </AdminLayout>
  )
}
