import { useRef, useState } from 'react'
import { FileUp, Link2, Video } from 'lucide-react'
import Button from '@/app/components/ui/button'
import { fileAccept, maxBytes, type Category, type Resource } from '@/lib/resources/model'
import Dialog from './Dialog'

const field = 'mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal focus:outline-teal-600'
const modes = [
  { id: 'file', label: 'Puja un fitxer', Icon: FileUp },
  { id: 'video', label: 'Vimeo o YouTube', Icon: Video },
  { id: 'link', label: 'Enllaç extern', Icon: Link2 },
]

export default function ResourceEditor({ item, categories, busy, error, close, submit }: {
  item?: Resource; categories: Category[]; busy: boolean; error: string
  close: () => void; submit: (form: FormData) => Promise<void>
}) {
  const [mode, setMode] = useState(item?.player ? 'video' : item?.url ? 'link' : 'file')
  const [file, setFile] = useState<File>()
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const tooLarge = file && file.size > maxBytes
  return <Dialog title={item ? 'Edita el recurs' : 'Nou recurs'} close={close} busy={busy}>
    <form className="space-y-4 p-6 text-sm" onSubmit={async e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      if (mode === 'file' && file) form.set('file', file)
      await submit(form)
    }}>
      <input type="hidden" name="mode" value={mode}/>
      {item?.tutorial ? <p className="rounded-lg bg-teal-50 p-3">Videotutorial de PUBLI*CAT · Accés reservat al professorat i a l’administració.</p> : <>
        <div className="flex flex-wrap gap-2">{modes.map(({id,label,Icon}) =>
          <Button type="button" key={id} variant={mode === id ? 'primary' : 'outline'} aria-pressed={mode === id} onClick={() => setMode(id)}>
            <Icon size={16}/>{label}
          </Button>)}</div>
        {mode === 'file' ? <div>
          <input type="file" ref={input} hidden accept={fileAccept} onChange={e => setFile(e.target.files?.[0])}/>
          <button type="button" onClick={() => input.current?.click()} onDragOver={e => {e.preventDefault(); setOver(true)}}
            onDragLeave={() => setOver(false)} onDrop={e => {e.preventDefault(); setOver(false); setFile(e.dataTransfer.files[0])}}
            className={'flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed p-5 text-center ' + (over ? 'border-teal-600 bg-teal-50' : 'border-gray-300 bg-gray-50')}>
            <FileUp className="text-teal-700" />
            <span className="font-semibold break-all">{file?.name || item?.filename || 'Arrossega un fitxer aquí o fes clic per triar-lo'}</span>
            <span className="text-xs text-gray-600">PDF, ofimàtica, imatge, àudio, vídeo o ZIP · Màxim 50 MB</span>
          </button>
          {tooLarge && <p role="alert" className="text-red-700">El fitxer supera els 50 MB.</p>}
        </div> : <label className="block font-medium">Adreça del {mode === 'video' ? 'vídeo' : 'recurs'} *
          <input name="url" type="url" required maxLength={2048} className={field} defaultValue={item?.url} placeholder="https://"/>
        </label>}
      </>}
      <label className="block font-medium">Títol *
        <input className={field} name="title" defaultValue={item?.title} required maxLength={140}/>
      </label>
      <label className="block font-medium">Descripció *
        <textarea className={field} rows={3} name="description" defaultValue={item?.description} required maxLength={3000}/>
      </label>
      <label className="block font-medium">Categoria *
        <select name="category" required defaultValue={item?.category || ''} className={field}>
          <option value="" disabled>Tria una categoria</option>
          {categories.filter(c => c.active || item?.category === c.id).map(c =>
            <option key={c.id} value={c.id}>{c.name}{!c.active && ' (inactiva)'}</option>)}
        </select>
      </label>
      <label className="block font-medium">Portada opcional · JPG, PNG o WebP
        <input name="cover" type="file" accept="image/jpeg,image/png,image/webp" className={field + ' file:mr-3 file:font-semibold file:text-teal-700'}/>
      </label>
      {item?.cover && <label className="block"><input type="checkbox" name="removeCover"/> Treu la portada actual</label>}
      <div className="flex flex-wrap gap-5 rounded-lg bg-gray-50 p-4 accent-teal-700">
        {!item?.tutorial && <label><input name="teachers" type="checkbox" defaultChecked={item?.teachers}/> Només professorat</label>}
        <label><input name="featured" type="checkbox" defaultChecked={item?.featured}/> Destacat</label>
        <label><input name="published" type="checkbox" defaultChecked={item?.published ?? true}/> Publicat</label>
      </div>
      {!categories.some(c => c.active) && <p role="alert" className="text-amber-900">Activa una categoria a Administració → Recursos.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancel·la</Button>
        <Button type="submit" loading={busy} disabled={mode === 'file' && (!!tooLarge || (!item?.tutorial && !item?.filename && !file))}>Desa el recurs</Button>
      </div>
    </form>
  </Dialog>
}
