'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useEffect, useState } from 'react'
import Image from 'next/image'
import {
  ArrowUpRight, Download, FileArchive, FileText, Headphones, ImageIcon, LibraryBig, Link2,
  ListVideo, LockKeyhole, Monitor, Pencil, Play, Plus, Presentation, Search, Sheet, Star, Trash2, Video,
} from 'lucide-react'
import PageHeader from '@/app/components/ui/PageHeader'
import Button from '@/app/components/ui/button'
import { filterResources, formats, mediaUrl, type Resource } from '@/lib/resources/model'
import { formatDuration } from '@/lib/vimeo/utils'
import Dialog from './Dialog'
import ResourceEditor from './ResourceEditor'
import { useLibrary } from './useLibrary'

const icons = { video: Video, audio: Headphones, image: ImageIcon, link: Link2, pdf: FileText,
  sheet: Sheet, presentation: Presentation, document: FileText, zip: FileArchive }
const colors = {
  video: 'bg-teal-100 text-teal-800', audio: 'bg-purple-100 text-purple-700',
  image: 'bg-amber-100 text-amber-800', link: 'bg-sky-100 text-sky-800', pdf: 'bg-rose-100 text-rose-700',
  sheet: 'bg-green-100 text-green-700', presentation: 'bg-orange-100 text-orange-700',
  document: 'bg-indigo-100 text-indigo-700', zip: 'bg-slate-100 text-slate-700',
}

function Cover({ item, eager }: {item: Resource; eager?: boolean}) {
  const tr = useTranslation()
  const [failed, setFailed] = useState('')
  const Icon = icons[item.format]
  const tutorials = {
    contingut: { icon: Video, label: tr("Contingut") },
    llistes: { icon: ListVideo, label: tr("Llistes") },
    visor: { icon: Monitor, label: tr("Visor") },
  }
  const tutorial = item.tutorial && tutorials[item.tutorial]
  const src = item.cover ? mediaUrl(item.id, 'cover') : item.format === 'image' ? mediaUrl(item.id, 'file') : item.thumbnail
  return <div className={'relative flex aspect-video items-center justify-center overflow-hidden ' + colors[item.format]}>
    {src && failed !== src ? <Image unoptimized src={src} fill alt="" loading={eager ? 'eager' : 'lazy'}
      className={item.format === 'pdf' ? 'bg-gray-100 object-contain p-2' : 'object-cover object-top'} onError={() => setFailed(src)}/>
      : tutorial ? <div className="flex h-full w-full items-center justify-center gap-4 bg-[#FEDD2C] text-gray-900">
        <tutorial.icon size={48} strokeWidth={1.6}/><div className="text-left"><span className="text-xs font-bold tracking-widest">PUBLI*CAT</span>
        <div className="text-3xl font-bold">{tutorial.label}</div></div></div>
      : item.format === 'video' && item.filename ? <video muted preload="metadata" className="absolute inset-0 h-full w-full object-cover" src={mediaUrl(item.id,'file') + '#t=0.1'}/>
      : <Icon size={56} strokeWidth={1.5}/>}
    <span className="absolute bottom-3 left-3 rounded-md bg-gray-950/85 px-2 py-1 text-xs font-medium text-white">{tr(formats[item.format])}</span>
    {item.featured && <span className="absolute top-3 left-3 flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-gray-900 shadow-sm">
      <Star size={13} fill="#FEDD2C"/> {tr("Destacat")}</span>}
    {!!item.duration && <span className="absolute right-3 bottom-3 rounded-md bg-gray-950/85 px-2 py-1 text-xs text-white">{formatDuration(item.duration)}</span>}
  </div>
}

function Preview({ item }: { item: Resource }) {
  const tr = useTranslation()
  const [player, setPlayer] = useState(item.player)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!item.tutorial) return
    const controller = new AbortController()
    fetch('/api/tutorials/' + item.tutorial + '?player=1', { signal: controller.signal }).then(async r => {
      if (!r.ok) throw new Error()
      setPlayer((await r.json()).player)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [item.tutorial])
  const src = mediaUrl(item.id, 'file')
  if (failed) return <p role="alert">{tr("No s’ha pogut obrir el contingut. Prova l’enllaç o la descàrrega.")}</p>
  if (player) return <iframe className="aspect-video w-full rounded-xl" src={player} allowFullScreen allow="fullscreen; picture-in-picture" title={item.title}/>
  if (item.tutorial) return <p>{tr("Carregant el tutorial…")}</p>
  if (item.format === 'video') return <video className="max-h-[55vh] w-full rounded-xl bg-black" src={src} controls onError={() => setFailed(true)}/>
  if (item.format === 'audio') return <audio controls className="w-full" src={src} onError={() => setFailed(true)}/>
  if (item.format === 'image') return <Image unoptimized width={900} height={600} alt={item.title} src={src} className="max-h-[55vh] w-full object-contain"/>
  if (item.format === 'pdf') return <iframe src={src} title={item.title} className="h-[55vh] w-full rounded-lg"/>
  return item.cover ? <Cover item={item}/> : null
}

function DownloadLink({item}: {item: Resource}) {
  const tr = useTranslation()
  return <a className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline" href={mediaUrl(item.id,'download')} download>
    <Download size={16}/> {tr("Descarrega")}</a>
}

const control = 'rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm focus:outline-teal-600'

export default function ResourceLibrary() {
  const tr = useTranslation()
  const { data, busy, save, error, clearError } = useLibrary()
  const [search, setSearch] = useState('')
  const [format, setFormat] = useState('')
  const [category, setCategory] = useState('')
  const [order, setOrder] = useState('recent')
  const [selected, setSelected] = useState<Resource>()
  const [editing, setEditing] = useState(false)
  const items = filterResources(data?.resources || [], search, category, format, order)
  function close() { setSelected(undefined); setEditing(false); clearError() }
  function reset() { setSearch(''); setFormat(''); setCategory(''); setOrder('recent') }

  return <>
    <PageHeader title={tr("Recursos")} description={tr("Materials, tutorials i eines de suport")} stackActions
      action={data?.admin && <Button onClick={() => {close(); setEditing(true)}}><Plus size={18}/> {tr("Nou recurs")}</Button>}/>
    {error && !editing && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}
    {!data && !error && <p>{tr("Carregant la biblioteca…")}</p>}
    {data && <>
      <section aria-label={tr("Cerca i filtres")} className="mb-6 space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-3">
          <label className="relative min-w-0 flex-auto">
            <Search size={18} className="absolute top-3 left-3 text-gray-500"/>
            <input type="search" aria-label={tr("Cerca per títol o descripció")} placeholder={tr("Cerca per títol o descripció")} className={control + ' w-full pl-10'}
              value={search} onChange={e => setSearch(e.target.value)}/>
          </label>
          <select aria-label={tr("Format")} value={format} onChange={e => setFormat(e.target.value)} className={control}>
            <option value="">{tr("Tots els formats")}</option>
            {Object.entries(formats).map(([id,name]) => <option key={id} value={id}>{tr(name)}</option>)}
          </select>
          <select aria-label={tr("Ordenació")} className={control} value={order} onChange={e => setOrder(e.target.value)}>
            <option value="recent">{tr("Més recents")}</option><option value="old">{tr("Més antics")}</option><option value="alpha">{tr("Títol (A–Z)")}</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          {[{id:'',name:tr('Totes')}, ...data.categories].map(c => <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}
            className={'rounded-full px-3 py-1.5 text-sm font-medium transition-colors ' + (category === c.id ? 'bg-[#FEDD2C] text-gray-950' : 'bg-gray-100 text-gray-700 hover:bg-teal-50 hover:text-teal-800')}>
            {c.name}{'active' in c && !c.active && " " + tr("· Inactiva")}</button>)}
        </div>
      </section>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-gray-600">
        <span aria-live="polite">{items.length} {items.length === 1 ? tr("recurs") : tr("recursos")}</span>
        {(search || format || category) && <button className="font-medium text-teal-800 hover:underline" onClick={reset}>{tr("Neteja els filtres")}</button>}
        <span className="ml-auto">{data.shared ? tr("Biblioteca de Lacenet") : tr("Biblioteca local")}</span>
      </div>
      {!items.length && <div className="rounded-xl border border-dashed border-gray-300 p-10 text-center text-gray-600">
        <LibraryBig className="mx-auto mb-3 text-teal-700" size={36}/>
        {search || category || format ? tr("No hi ha recursos que coincideixin amb la cerca.") : tr("Encara no hi ha recursos disponibles.")}
      </div>}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {items.map((item, index) => {
          const group = data.categories.find(c => c.id === item.category)
          return <article key={item.id} className="flex flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-shadow hover:shadow-md">
            <button className="flex flex-1 flex-col items-stretch text-left" onClick={() => setSelected(item)}>
              <Cover key={data.revision} item={item} eager={index < 4}/>
              <div className="space-y-2 px-4 pt-4">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-teal-800">
                  {group?.name}
                  {item.teachers && <span className="inline-flex items-center gap-1 text-gray-600"><LockKeyhole size={12}/> {tr("Professorat")}</span>}
                  {(!item.published || !group?.active) && <span className="text-amber-800">{tr("Ocult")}</span>}
                </div>
                <h2 className="line-clamp-2 text-lg leading-tight font-bold break-words">{item.title}</h2>
                <p className="line-clamp-2 text-sm break-words text-gray-600">{item.description}</p>
              </div>
            </button>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <button onClick={() => setSelected(item)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline">
                {['video','audio'].includes(item.format) ? <><Play size={16}/> {tr("Reprodueix")}</> : tr("Veure fitxa")}
              </button>
              {item.filename && <DownloadLink item={item}/>}
              {data.admin && <div className="ml-auto flex">
                <Button variant="ghost" size="icon" title={tr("Edita")} onClick={() => {clearError(); setSelected(item); setEditing(true)}}><Pencil size={16}/></Button>
                <Button variant="ghost" size="icon" title={tr("Elimina")} disabled={busy} onClick={async () => {
                  if (confirm(tr('Vols eliminar «{name}» de la biblioteca?', { name: item.title }))) await save(new FormData(), 'DELETE', '/' + item.id)
                }}><Trash2 size={16}/></Button>
              </div>}
            </div>
          </article>
        })}
      </div>
    </>}
    {editing && data ? <ResourceEditor item={selected} categories={data.categories} close={close} busy={busy} error={error}
      submit={async form => {
        if (await save(form, selected ? 'PATCH' : 'POST', selected ? '/' + selected.id : '')) { close(); reset() }
      }}/> : selected && <Dialog title={selected.title} close={close}>
      <div className="space-y-4 p-6">
        <Preview item={selected}/>
        <p className="text-sm font-semibold text-teal-800">{data?.categories.find(c => c.id === selected.category)?.name} · {tr(formats[selected.format])}
          {selected.teachers && " " + tr("· Només professorat")}</p>
        <p className="break-words whitespace-pre-wrap">{selected.description}</p>
        <p className="text-sm break-all text-gray-500">{new Date(selected.created).toLocaleDateString('ca-ES')}
          {selected.filename && ' · ' + selected.filename + ' · ' + Math.ceil((selected.size || 0)/1024).toLocaleString('ca-ES') + ' KB'}</p>
        {selected.filename && <DownloadLink item={selected}/>}
        {(selected.url || selected.tutorial) && <a className="inline-flex items-center gap-2 font-semibold text-teal-800 hover:underline"
          href={selected.url || '/api/tutorials/' + selected.tutorial} target="_blank" rel="noopener noreferrer">{tr("Obre en una pestanya nova")} <ArrowUpRight size={17}/></a>}
      </div>
    </Dialog>}
  </>
}
