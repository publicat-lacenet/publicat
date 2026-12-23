'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import Button from '@/app/components/ui/button'
import { useLibrary } from '@/app/recursos/useLibrary'
import type { Category } from '@/lib/resources/model'

export default function CategoriesTab() {
  const tr = useTranslation()
  const { data, busy, error, save, clearError } = useLibrary()
  const [editing, setEditing] = useState<Category>()
  const categories = data?.categories || []

  async function change(category: Category, direction?: string) {
    if (!direction && !confirm(tr('Vols eliminar la categoria «{name}»?', { name: category.name }))) return
    const form = new FormData()
    form.set('id', category.id)
    if (direction) form.set('direction', direction)
    if (await save(form, direction ? 'PATCH' : 'DELETE', '/categories')) setEditing(undefined)
  }

  return <section className="max-w-4xl rounded-xl bg-white p-6 shadow-sm">
    <h2 className="text-xl font-bold">{tr("Categories de Recursos")}</h2>
    <p className="my-2 text-sm text-gray-600">{tr("L’ordre determina com apareixen a la biblioteca. Si desactives una categoria, només l’administració veurà els seus recursos.")}</p>
    {error && <p role="alert" className="my-3 text-red-700">{error}</p>}
    {data?.admin && <>
      <form key={editing?.id || 'new'} className="my-5 flex flex-wrap items-center gap-3" onSubmit={async event => {
        event.preventDefault()
        const form = event.currentTarget
        if (await save(new FormData(form), editing ? 'PATCH' : 'POST', '/categories')) {
          form.reset()
          setEditing(undefined)
        }
      }}>
        <input type="hidden" name="id" value={editing?.id || ''} />
        <input className="min-w-0 flex-1 rounded-lg border border-gray-300 p-2" name="name" required maxLength={60}
          defaultValue={editing?.name} placeholder={tr("Nova categoria")} aria-label={tr("Nom de la categoria")} />
        {editing && <label><input type="checkbox" name="active" defaultChecked={editing.active} /> {tr("Activa")}</label>}
        {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(undefined); clearError() }}>{tr("Cancel·la")}</Button>}
        <Button type="submit" disabled={busy}>{editing ? tr("Desa") : <><Plus size={16}/> {tr("Afegeix")}</>}</Button>
      </form>
      {categories.map((category, i) => <div key={category.id} className="flex flex-wrap items-center gap-2 border-t border-gray-200 py-3">
        <span className="flex-1 font-medium">{category.name} {!category.active && " " + tr("· Inactiva")}</span>
        <span className="text-sm text-gray-500">{data.resources.filter(r => r.category === category.id).length} {tr("recursos")}</span>
        <Button size="icon" variant="ghost" title={tr("Puja")} disabled={busy || !i} onClick={() => change(category,'up')}><ArrowUp size={17}/></Button>
        <Button size="icon" variant="ghost" title={tr("Baixa")} disabled={busy || i === categories.length - 1} onClick={() => change(category,'down')}><ArrowDown size={17}/></Button>
        <Button size="icon" variant="ghost" title={tr("Edita")} disabled={busy} onClick={() => { setEditing(category); clearError() }}><Pencil size={17}/></Button>
        <Button size="icon" variant="ghost" title={tr("Elimina")} disabled={busy} onClick={() => change(category)}><Trash2 size={17}/></Button>
      </div>)}
    </>}
  </section>
}
