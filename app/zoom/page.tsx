'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { apiFetch } from '@/utils/supabase/center-mode'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Archive, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import AdminLayout from '@/app/components/layout/AdminLayout'
import PageHeader from '@/app/components/ui/PageHeader'
import EyeWithRays from '@/app/components/zoom/EyeWithRays'
import ZoomCard from '@/app/components/zoom/ZoomCard'
import { useAuth } from '@/utils/supabase/useAuth'
import type { ZoomSequence } from '@/lib/zoom/types'

export default function ZoomPage() {
  const tr = useTranslation()
  const { role, loading: authLoading } = useAuth()
  const [active, setActive] = useState<ZoomSequence[]>([])
  const [managed, setManaged] = useState<ZoomSequence[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [activeResponse, manageResponse] = await Promise.all([
        fetch('/api/zoom?view=active'),
        role === 'admin_global' ? fetch('/api/zoom?view=manage') : null,
      ])
      const activeData = await activeResponse.json()
      setActive(activeResponse.ok ? activeData.sequences || [] : [])
      if (manageResponse) {
        const manageData = await manageResponse.json()
        setManaged(manageResponse.ok ? manageData.sequences || [] : [])
      }
    } finally {
      setLoading(false)
    }
  }, [role])

  useEffect(() => {
    if (authLoading || !role) return
    const initialLoad = setTimeout(load, 0)
    return () => clearTimeout(initialLoad)
  }, [authLoading, role, load])

  const featured = useMemo(
    () =>
      active.find((sequence) => sequence.is_featured)
      || [...active].sort((a, b) => b.publication_month.localeCompare(a.publication_month))[0],
    [active]
  )
  const others = active.filter((sequence) => sequence.id !== featured?.id)

  const action = async (id: string, actionName: 'feature' | 'publish' | 'archive') => {
    const response = await apiFetch(`/api/zoom/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: actionName }),
    })
    const data = await response.json()
    if (!response.ok) alert(data.error || 'No s’ha pogut completar l’acció')
    else load()
  }

  const remove = async (sequence: ZoomSequence) => {
    if (!confirm(tr("Vols eliminar “{name}”?", { name: sequence.title }))) return
    const response = await apiFetch(`/api/zoom/${sequence.id}`, { method: 'DELETE' })
    const data = await response.json()
    if (!response.ok) alert(data.error || 'No s’ha pogut eliminar')
    else load()
  }

  return (
    <AdminLayout>
      <PageHeader
        title={tr("Obre els ulls")}
        description={tr("Seqüències didàctiques mensuals per treballar temes d’actualitat, efemèrides i cultura")}
        action={
          role === 'admin_global' ? (
            <Link
              href="/zoom/nova"
              className="inline-flex items-center gap-2 rounded-lg bg-[#F91248] px-4 py-2 font-medium text-white hover:bg-[#16AFAA]"
            >
              <Plus className="h-4 w-4" />
              {tr("Nova seqüència")}
            </Link>
          ) : undefined
        }
      />

      {loading ? (
        <div className="py-16 text-center text-[var(--color-gray)]">{tr("Carregant propostes...")}</div>
      ) : featured ? (
        <>
          <section className="mb-10">
            <ZoomCard sequence={featured} featured />
          </section>
          {others.length > 0 && (
            <section className="mb-10">
              <h2 className="mb-4 font-[family-name:var(--font-montserrat)] text-2xl font-bold">
                {tr("Altres propostes vigents")}
              </h2>
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {others.map((sequence) => <ZoomCard key={sequence.id} sequence={sequence} />)}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-[#16AFAA] bg-white px-6 py-16 text-center">
          <EyeWithRays className="mx-auto mb-4 h-12 w-12 text-[#16AFAA]" />
          <h2 className="text-xl font-bold">{tr("No hi ha cap proposta vigent")}</h2>
          <p className="mt-2 text-[var(--color-gray)]">
            {tr("Pots consultar i reutilitzar les seqüències dels mesos anteriors.")}
          </p>
        </div>
      )}

      <div className="mb-10 mt-6">
        <Link
          href="/zoom/arxiu"
          className="inline-flex items-center gap-2 font-semibold text-[#0F7F7B] hover:underline"
        >
          <Archive className="h-4 w-4" />
          {tr("Consultar l’arxiu de seqüències")}
        </Link>
      </div>

      {role === 'admin_global' && (
        <section className="rounded-2xl border border-[var(--color-border)] bg-white p-6">
          <h2 className="mb-4 font-[family-name:var(--font-montserrat)] text-2xl font-bold">
            {tr("Gestió d’Obre els ulls")}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-[var(--color-gray)]">
                  <th className="py-3">{tr("Títol")}</th>
                  <th>{tr("Mes")}</th>
                  <th>{tr("Estat")}</th>
                  <th className="text-right">{tr("Accions")}</th>
                </tr>
              </thead>
              <tbody>
                {managed.map((sequence) => (
                  <tr key={sequence.id} className="border-b last:border-0">
                    <td className="py-3 font-medium">{sequence.title}</td>
                    <td>{sequence.publication_month.slice(0, 7)}</td>
                    <td>{tr(sequence.status === 'draft' ? 'Esborrany' : sequence.status === 'published' ? 'Publicada' : 'Arxivada')}{sequence.is_featured ? " " + tr("· destacada") : ''}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <Link href={`/zoom/${sequence.id}/editar`} className="rounded p-2 hover:bg-gray-100" title={tr("Editar")}>
                          <Pencil className="h-4 w-4" />
                        </Link>
                        {sequence.status === 'draft' && (
                          <button onClick={() => action(sequence.id, 'publish')} className="rounded p-2 hover:bg-gray-100" title={tr("Publicar")}>
                            <Sparkles className="h-4 w-4 text-[#16AFAA]" />
                          </button>
                        )}
                        {sequence.status === 'published' && !sequence.is_featured && (
                          <button onClick={() => action(sequence.id, 'feature')} className="rounded p-2 hover:bg-gray-100" title={tr("Destacar")}>
                            <EyeWithRays className="h-4 w-4 text-[#F91248]" />
                          </button>
                        )}
                        {sequence.status === 'published' && (
                          <button onClick={() => action(sequence.id, 'archive')} className="rounded p-2 hover:bg-gray-100" title={tr("Arxivar")}>
                            <Archive className="h-4 w-4" />
                          </button>
                        )}
                        <button onClick={() => remove(sequence)} className="rounded p-2 hover:bg-red-50" title={tr("Eliminar")}>
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AdminLayout>
  )
}
