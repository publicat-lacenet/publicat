'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { apiFetch } from '@/utils/supabase/center-mode'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, FileUp, Link as LinkIcon, Trash2, Video } from 'lucide-react'
import AdminLayout from '@/app/components/layout/AdminLayout'
import PageHeader from '@/app/components/ui/PageHeader'
import TagSelector from '@/app/components/videos/TagSelector'
import { useAuth } from '@/utils/supabase/useAuth'
import { uploadZoomFile, validateCoverFile } from '@/lib/zoom/upload-client'
import { ZOOM_COVER_LONG_SIDE, ZOOM_COVER_SHORT_SIDE } from '@/lib/zoom/validation'
import {
  ZOOM_LEVEL_LABELS,
  ZOOM_OPTIONAL_SECTIONS,
  type ZoomEducationLevel,
  type ZoomMaterial,
  type ZoomSequence,
} from '@/lib/zoom/types'

interface SharedVideo {
  id: string
  title: string
  centers: { id: string; name: string } | Array<{ id: string; name: string }> | null
}

const currentMonth = new Date().toISOString().slice(0, 7)

const emptyForm = {
  title: '',
  subtitle: '',
  summary: '',
  objectives_text: '',
  activities_text: '',
  recommendations_text: '',
  publication_month: currentMonth,
  education_level: 'ambdos' as ZoomEducationLevel,
}

function tagsOf(sequence: ZoomSequence) {
  return (sequence.zoom_sequence_tags || [])
    .flatMap((row) => (Array.isArray(row.tags) ? row.tags : row.tags ? [row.tags] : []))
    .map((tag) => tag.id)
}

export default function ZoomEditor({ sequenceId }: { sequenceId?: string }) {
  const tr = useTranslation()
  const router = useRouter()
  const { role, loading: authLoading } = useAuth()
  const [form, setForm] = useState(emptyForm)
  const [tagIds, setTagIds] = useState<string[]>([])
  const [sequence, setSequence] = useState<ZoomSequence | null>(null)
  const [videos, setVideos] = useState<SharedVideo[]>([])
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState<string | null>(null)
  const [coverError, setCoverError] = useState('')
  const [progress, setProgress] = useState(0)
  const [linkForm, setLinkForm] = useState({ title: '', url: '', description: '' })
  const [videoForm, setVideoForm] = useState({ videoId: '', description: '' })
  const [fileCategory, setFileCategory] = useState<'document' | 'image' | 'activity'>('document')

  const loadSequence = useCallback(async () => {
    if (!sequenceId) return
    const response = await fetch(`/api/zoom/${sequenceId}`)
    const data = await response.json()
    if (!response.ok) {
      alert(data.error || 'No s’ha pogut carregar la seqüència')
      return
    }
    const loaded = data.sequence as ZoomSequence
    setSequence(loaded)
    setForm({
      title: loaded.title,
      subtitle: loaded.subtitle || '',
      summary: loaded.summary,
      objectives_text: loaded.objectives_text ?? '',
      activities_text: loaded.activities_text ?? '',
      recommendations_text: loaded.recommendations_text ?? '',
      publication_month: loaded.publication_month.slice(0, 7),
      education_level: loaded.education_level,
    })
    setTagIds(tagsOf(loaded))
  }, [sequenceId])

  useEffect(() => {
    const initialLoad = setTimeout(loadSequence, 0)
    fetch('/api/zoom/videos')
      .then((response) => response.json())
      .then((data) => setVideos(data.videos || []))
    return () => clearTimeout(initialLoad)
  }, [loadSequence])

  if (authLoading) {
    return <AdminLayout><div className="py-16 text-center">{tr("Carregant...")}</div></AdminLayout>
  }
  if (role !== 'admin_global') {
    return <AdminLayout><div className="py-16 text-center">{tr("No tens permisos per gestionar Obre els ulls.")}</div></AdminLayout>
  }

  const save = async () => {
    setSaving(true)
    try {
      const response = await apiFetch(sequenceId ? `/api/zoom/${sequenceId}` : '/api/zoom', {
        method: sequenceId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, tag_ids: tagIds }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No s’ha pogut guardar')
      if (!sequenceId) router.replace(`/zoom/${data.sequence.id}/editar`)
      else {
        await loadSequence()
        alert('Seqüència guardada')
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : 'No s’ha pogut guardar')
    } finally {
      setSaving(false)
    }
  }

  const upload = async (
    file: File,
    kind: 'cover' | 'material',
    category?: 'document' | 'image' | 'activity'
  ) => {
    if (!sequenceId) {
      alert('Primer has de guardar la seqüència')
      return
    }
    setUploading(kind)
    setProgress(0)
    try {
      if (kind === 'cover') {
        setCoverError('')
        await validateCoverFile(file)
      }
      const ticketResponse = await apiFetch('/api/zoom/uploads/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sequence_id: sequenceId,
          kind,
          category,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
          title: file.name.replace(/\.[^.]+$/, ''),
        }),
      })
      const ticket = await ticketResponse.json()
      if (!ticketResponse.ok) throw new Error(ticket.error || 'No s’ha pogut preparar la pujada')
      await uploadZoomFile(file, ticket, setProgress)
      const completeResponse = await apiFetch(`/api/zoom/uploads/${ticket.upload_id}/complete`, {
        method: 'POST',
      })
      const complete = await completeResponse.json()
      if (!completeResponse.ok) throw new Error(complete.error || 'No s’ha pogut completar la pujada')
      await loadSequence()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No s’ha pogut pujar el fitxer'
      if (kind === 'cover') setCoverError(message)
      else alert(message)
    } finally {
      setUploading(null)
      setProgress(0)
    }
  }

  const addLink = async () => {
    if (!sequenceId) return
    const response = await apiFetch(`/api/zoom/${sequenceId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_kind: 'external_url',
        title: linkForm.title,
        external_url: linkForm.url,
        description: linkForm.description,
      }),
    })
    const data = await response.json()
    if (!response.ok) alert(data.error || 'No s’ha pogut afegir l’enllaç')
    else {
      setLinkForm({ title: '', url: '', description: '' })
      loadSequence()
    }
  }

  const addVideo = async () => {
    if (!sequenceId || !videoForm.videoId) return
    const video = videos.find((item) => item.id === videoForm.videoId)
    const response = await apiFetch(`/api/zoom/${sequenceId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source_kind: 'catalog_video',
        title: video?.title || 'Vídeo',
        video_id: videoForm.videoId,
        description: videoForm.description,
      }),
    })
    const data = await response.json()
    if (!response.ok) alert(data.error || 'No s’ha pogut afegir el vídeo')
    else {
      setVideoForm({ videoId: '', description: '' })
      loadSequence()
    }
  }

  const removeMaterial = async (material: ZoomMaterial) => {
    if (!confirm(tr("Vols eliminar “{name}”?", { name: material.title }))) return
    const response = await apiFetch(`/api/zoom/materials/${material.id}`, { method: 'DELETE' })
    const data = await response.json()
    if (!response.ok) alert(data.error || 'No s’ha pogut eliminar')
    else loadSequence()
  }

  const moveMaterial = async (index: number, direction: -1 | 1) => {
    if (!sequenceId || !sequence?.zoom_materials) return
    const items = [...sequence.zoom_materials]
    const target = index + direction
    if (target < 0 || target >= items.length) return
    ;[items[index], items[target]] = [items[target], items[index]]
    const response = await apiFetch(`/api/zoom/${sequenceId}/materials/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ material_ids: items.map((item) => item.id) }),
    })
    if (!response.ok) {
      const data = await response.json()
      alert(data.error || 'No s’ha pogut reordenar')
    } else loadSequence()
  }

  const field = (
    key: keyof typeof emptyForm,
    label: string,
    multiline = false,
    required = true
  ) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{tr(label)}{required ? ' *' : ''}</span>
      {multiline ? (
        <textarea
          value={form[key]}
          onChange={(event) => setForm({ ...form, [key]: event.target.value })}
          rows={5}
          className="w-full rounded-lg border px-3 py-2"
        />
      ) : (
        <input
          value={form[key]}
          onChange={(event) => setForm({ ...form, [key]: event.target.value })}
          className="w-full rounded-lg border px-3 py-2"
        />
      )}
    </label>
  )

  return (
    <AdminLayout>
      <PageHeader
        title={sequenceId ? tr("Editar seqüència · Obre els ulls") : tr("Nova seqüència · Obre els ulls")}
        description={tr("Prepara la proposta didàctica, la portada i els materials del mes")}
      />

      <div className="space-y-8">
        <section className="rounded-xl bg-white p-6 shadow-sm">
          <h2 className="mb-5 text-xl font-bold">{tr("Fitxa didàctica")}</h2>
          <div className="grid gap-5 md:grid-cols-2">
            {field('title', 'Títol')}
            {field('subtitle', 'Subtítol', false, false)}
            <label>
              <span className="mb-1 block text-sm font-medium">{tr("Mes de publicació *")}</span>
              <input type="month" value={form.publication_month} onChange={(event) => setForm({ ...form, publication_month: event.target.value })} className="w-full rounded-lg border px-3 py-2" />
            </label>
            <label>
              <span className="mb-1 block text-sm font-medium">{tr("Nivell educatiu *")}</span>
              <select value={form.education_level} onChange={(event) => setForm({ ...form, education_level: event.target.value as ZoomEducationLevel })} className="w-full rounded-lg border px-3 py-2">
                {Object.entries(ZOOM_LEVEL_LABELS).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
              </select>
            </label>
            <div className="md:col-span-2">{field('summary', 'Resum', true)}</div>
            {ZOOM_OPTIONAL_SECTIONS.map(([key, label]) => (
              <div key={key} className="md:col-span-2">{field(key, label, true, false)}</div>
            ))}
            <div className="md:col-span-2"><TagSelector selectedTagIds={tagIds} onChange={setTagIds} /></div>
          </div>
          <div className="mt-6 flex justify-end">
            <button onClick={save} disabled={saving} className="rounded-lg bg-[#F91248] px-5 py-2 font-medium text-white hover:bg-[#16AFAA] disabled:opacity-60">
              {saving ? tr("Guardant...") : sequenceId ? tr("Guardar canvis") : tr("Crear esborrany")}
            </button>
          </div>
        </section>

        {sequenceId && (
          <>
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold">{tr("Portada obligatòria")}</h2>
              {sequence?.cover_url && (
                // URL privada signada i temporal; no convé passar-la per l'optimitzador de Next.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sequence.cover_url} alt={tr("Portada actual")} className="mb-4 max-h-64 max-w-full rounded-lg object-contain" />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label={tr("Imatge de portada")}
                aria-describedby="zoom-cover-help"
                className="max-w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:bg-[#0F7F7B] file:px-4 file:py-2 file:font-medium file:text-white"
                disabled={uploading !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) upload(file, 'cover')
                  event.currentTarget.value = ''
                }}
              />
              <p id="zoom-cover-help" className="mt-3 text-sm leading-relaxed text-[var(--color-gray)]">
                {tr("Recomanem 1280 × 720 píxels en horitzontal (16:9). JPG, PNG o WebP de fins a 5 MB.")}
                <br />
                {tr("Mínim de")} {ZOOM_COVER_LONG_SIDE} × {ZOOM_COVER_SHORT_SIDE} {tr("píxels en horitzontal,")} {ZOOM_COVER_SHORT_SIDE} × {ZOOM_COVER_LONG_SIDE} {tr("en vertical o")} {ZOOM_COVER_LONG_SIDE} × {ZOOM_COVER_LONG_SIDE} {tr("en format quadrat.")}
              </p>
              {coverError && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{coverError}</p>}
              {uploading === 'cover' && <p className="mt-2 text-sm text-[#0F7F7B]">{tr("Pujant portada:")} {progress}%</p>}
            </section>

            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="mb-5 text-xl font-bold">{tr("Afegir materials")}</h2>
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="rounded-lg border p-4">
                  <h3 className="mb-3 flex items-center gap-2 font-semibold"><FileUp className="h-4 w-4" />{tr("Fitxer")}</h3>
                  <select value={fileCategory} onChange={(event) => setFileCategory(event.target.value as typeof fileCategory)} className="mb-3 w-full rounded-lg border px-3 py-2">
                    <option value="document">{tr("Document")}</option>
                    <option value="activity">{tr("Activitat")}</option>
                    <option value="image">{tr("Imatge")}</option>
                  </select>
                  <input
                    type="file"
                    accept=".pdf,.ppt,.pptx,.odt,image/png,image/jpeg,image/webp"
                    disabled={uploading !== null}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) upload(file, 'material', fileCategory)
                      event.currentTarget.value = ''
                    }}
                  />
                  {uploading === 'material' && <p className="mt-2 text-sm text-[#0F7F7B]">{tr("Pujant material:")} {progress}%</p>}
                  <p className="mt-2 text-xs text-[var(--color-gray)]">{tr("Màxim 20 MB per fitxer · PDF, PPT/PPTX, ODT o imatge.")}</p>
                </div>

                <div className="rounded-lg border p-4">
                  <h3 className="mb-3 flex items-center gap-2 font-semibold"><LinkIcon className="h-4 w-4" />{tr("Enllaç extern")}</h3>
                  <input placeholder={tr("Títol")} value={linkForm.title} onChange={(event) => setLinkForm({ ...linkForm, title: event.target.value })} className="mb-2 w-full rounded-lg border px-3 py-2" />
                  <input placeholder="https://..." value={linkForm.url} onChange={(event) => setLinkForm({ ...linkForm, url: event.target.value })} className="mb-2 w-full rounded-lg border px-3 py-2" />
                  <textarea placeholder={tr("Descripció opcional")} value={linkForm.description} onChange={(event) => setLinkForm({ ...linkForm, description: event.target.value })} className="mb-2 w-full rounded-lg border px-3 py-2" />
                  <button onClick={addLink} className="rounded-lg bg-[#16AFAA] px-3 py-2 text-sm font-medium text-white">{tr("Afegir enllaç")}</button>
                </div>

                <div className="rounded-lg border p-4">
                  <h3 className="mb-3 flex items-center gap-2 font-semibold"><Video className="h-4 w-4" />{tr("Vídeo compartit")}</h3>
                  <select value={videoForm.videoId} onChange={(event) => setVideoForm({ ...videoForm, videoId: event.target.value })} className="mb-2 w-full rounded-lg border px-3 py-2">
                    <option value="">{tr("Selecciona un vídeo")}</option>
                    {videos.map((video) => <option key={video.id} value={video.id}>{video.title}</option>)}
                  </select>
                  <textarea placeholder={tr("Descripció opcional")} value={videoForm.description} onChange={(event) => setVideoForm({ ...videoForm, description: event.target.value })} className="mb-2 w-full rounded-lg border px-3 py-2" />
                  <button onClick={addVideo} className="rounded-lg bg-[#16AFAA] px-3 py-2 text-sm font-medium text-white">{tr("Afegir vídeo")}</button>
                </div>
              </div>
            </section>

            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold">{tr("Materials associats")}</h2>
              {!sequence?.zoom_materials?.length ? (
                <p className="text-[var(--color-gray)]">{tr("Encara no hi ha materials.")}</p>
              ) : (
                <div className="divide-y">
                  {sequence.zoom_materials.map((material, index) => (
                    <div key={material.id} className="flex items-center gap-3 py-3">
                      <div className="flex-1">
                        <p className="font-medium">{material.title}</p>
                        <p className="text-xs text-[var(--color-gray)]">{material.category} · {material.source_kind}{material.upload_status === 'pending' ? " " + tr("· pendent") : ''}</p>
                      </div>
                      <button onClick={() => moveMaterial(index, -1)} disabled={index === 0} className="rounded p-2 hover:bg-gray-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                      <button onClick={() => moveMaterial(index, 1)} disabled={index === sequence.zoom_materials!.length - 1} className="rounded p-2 hover:bg-gray-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      <button onClick={() => removeMaterial(material)} className="rounded p-2 hover:bg-red-50"><Trash2 className="h-4 w-4 text-red-600" /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  )
}
