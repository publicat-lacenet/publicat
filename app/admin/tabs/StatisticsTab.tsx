'use client'

import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronRight, Monitor, Play, Video } from 'lucide-react'
import { displayDate, months, statistics, sum, type Metric, type Period, type Report, type Snapshot, type VimeoLibrary } from '@/lib/statistics'
import s from './statistics.module.css'

const metrics = [
  { id: 'videos', label: 'Vídeos publicats', icon: Video, color: '#16AFAA' },
  { id: 'weeks', label: 'Setmanes actives', icon: CalendarDays, color: '#5273c7' },
  { id: 'vimeo', label: 'Visualitzacions', icon: Play, color: '#F91248' },
] as const
const fmt = (n: number) => n.toLocaleString('ca-ES')
const width = (n: number, max: number) => (100*n / Math.max(1,max)) + '%'

export default function StatisticsTab({ showVimeo = true }: { showVimeo?: boolean }) {
  const [data, setData] = useState<Snapshot>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/admin/statistics', { signal: controller.signal, cache: 'no-store' })
      .then(response => {
        if (!response.ok) throw Error()
        return response.json()
      })
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt])
  if (failed) return <div role="alert">No s’han pogut carregar les estadístiques. <button
    className="underline cursor-pointer" onClick={() => { setFailed(false); retry(n => n+1) }}>Torna-ho a provar</button></div>
  if (!data) return <p role="status">Carregant les estadístiques…</p>
  if (!data.centers.length) return <p>Encara no hi ha centres actius.</p>
  return <div className={s.root}>
    <Dashboard data={data} />
    {showVimeo && <details className={s.card} open={data.vimeo.review > 0}>
      <summary>Baixes noves de Vimeo · {data.vimeo.review} per revisar</summary>
      <p>En espera · {data.vimeo.ready} &nbsp; Revisió manual · {data.vimeo.review}</p>
    </details>}
  </div>
}

function Dashboard({ data }: { data: Snapshot }) {
  const [period, setPeriod] = useState<Period>(12)
  const [metric, setMetric] = useState<Metric>('videos')
  const [selected, select] = useState('')
  const [expanded, expand] = useState(false)
  const detail = useRef<HTMLElement>(null)
  const report = statistics(data,period,metric)
  const { ranked, weeks, bins, active, year } = report
  const total = ranked.length
  const leader = ranked[0]
  const current = ranked.find(row => row.id === selected) ?? leader
  const isVimeo = metric === 'vimeo'
  const showViews = isVimeo || metric === 'manual'
  const color = metrics.find(m => m.id === (showViews ? 'vimeo' : metric))!.color
  const library = data.library
  const change = (next: Metric) => { setMetric(next); select(''); expand(false) }
  const percent = Math.round(active*100/total)
  const series = metric === 'manual' ? current.views : current.weekly
  const max = Math.max(...series,1)
  const weekly = metric === 'manual' ? 'Visualitzacions' : 'Vídeos publicats'
  const range = displayDate(bins[0]) + ' – ' + displayDate(data.today)
  const noViews = metric === 'manual' && !report.manual
  return <>
    <div className={s.head}>
      <h2>Activitat dels centres</h2>
      {isVimeo ? <span>{library && 'Última sincronització · '+new Date(library.syncedAt).toLocaleString('ca-ES',{
        dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Madrid',
      })}</span> : <div className={s.head}><span>{range}</span>
        <select aria-label="Període del rànquing i les zones" value={period}
          onChange={e => { setPeriod(e.target.value === 'course' ? 'course' : Number(e.target.value) as Period); select('') }}>
          <option value="4">4 setmanes</option><option value="12">12 setmanes</option>
          <option value="course">Curs actual</option>
        </select>
      </div>}
    </div>
    <div className={s.grid}>
      <section className={s.card}>
        <div className={s.head}><h3>Rànquing de centres</h3><span>{total} centres</span></div>
        <div className={s.modes} role="group" aria-label="Criteri del rànquing">
          {metrics.map(m => <button key={m.id} aria-pressed={m.id==='vimeo' ? showViews : metric===m.id}
            onClick={() => change(m.id)}>
            <m.icon size={16} color={metric===m.id || (m.id==='vimeo' && showViews) ? color : undefined} />{m.label}
          </button>)}
        </div>
        {showViews && <div role="group" aria-label="Origen de les visualitzacions" className={s.sources}>
          <button aria-pressed={isVimeo} onClick={() => change('vimeo')}>Històric Vimeo</button>
          <button aria-pressed={!isVimeo} onClick={() => change('manual')}>Activitat PUBLI*CAT</button>
        </div>}
        {isVimeo && !library ? <p role="status">{data.libraryError
          ? 'No s’ha pogut obtenir l’històric de Vimeo.' : 'Pendent de la primera sincronització de Vimeo.'}</p> : <>
        {isVimeo && <p className="mb-2">Reproduccions acumulades · Només vídeos del compte del projecte</p>}
        {noViews && <p role="status">Encara no hi ha visualitzacions manuals registrades en aquest període.</p>}
        {ranked.slice(0,expanded ? total : 8).map(row => <button key={row.id}
          className={s.row} aria-pressed={row.id===current.id}
          onClick={() => {
            select(row.id)
            const panel = detail.current
            if (panel && panel.getBoundingClientRect().top >= window.innerHeight - 80) {
              panel.scrollIntoView({ block: 'center' })
            }
          }}>
          <span className={row.rank===1 ? s.first : s.pos}>{row.rank ?? '–'}</span>
          <span>{row.name}</span>
          <span className={s.rail}><i style={{ background: color, width: width(row[metric],metric==='weeks' ? weeks : leader[metric]) }} /></span>
          <b>{isVimeo && !row.matched ? '—' : fmt(row[metric])}</b><ChevronRight size={14} />
        </button>)}
        <div className={s.footer}>
          <span>{isVimeo ? fmt(report.vimeo)+' reproduccions a Vimeo' : metric === 'weeks' ? 'Setmanes amb alguna publicació' :
            metric === 'manual' ? fmt(report.manual)+' visualitzacions manuals' : fmt(report.total)+' vídeos sense anuncis'}</span>
          {total>8 && <button onClick={() => { expand(!expanded); select('') }} aria-expanded={expanded}>
            {expanded ? 'Mostra els 8 primers' : 'Mostra els '+total+' centres'}</button>}
        </div>
        </>}
      </section>
      {isVimeo ? <div className={s.side}>
        {library && <>
          <section className={s.card}>
            <small>Històric Vimeo · Tots els centres</small>
            <h3 className="mt-1">{fmt(report.vimeo)} reproduccions</h3>
            <Viewed videos={report.matched} viewed={report.viewed} />
          </section>
          <section className={s.card} ref={detail} aria-live="polite">
            <small>Detall del centre</small><h3>{current.name}</h3>
            {current.matched ? <>
              <p>{fmt(current.vimeo)} reproduccions a Vimeo</p>
              <Viewed videos={current.matched} viewed={current.viewed} />
            </> : <p>Sense vídeos propis sincronitzats.</p>}
          </section>
        </>}
        <section className={s.card}>
          <h3>Com es compten?</h3>
          <p>Vimeo acumula reproduccions de diferents orígens. No permet distingir els passis automàtics de les reproduccions manuals. Els comptadors de PUBLI*CAT es mostren per separat.</p>
          {library && Date.parse(data.today)-Date.parse(library.day)>86400000 &&
            <p role="status">La sincronització diària està endarrerida. Es mostra l’última lectura disponible.</p>}
        </section>
      </div> : <div className={s.side}>
        <section className={s.card}>
          <h3>Participació dels centres</h3>
          <div className={s.join}>
            <div className={s.ring} style={{ background: 'conic-gradient(#16afaa '+width(active,total)+', #cbd5e1 0)' }}>
              <b>{percent} %</b>
            </div>
            <div><p><i className={s.dot} /><b>{active}</b> amb vídeos nous</p>
              <p><i className={s.dot} style={{ background:'#cbd5e1' }} /><b>{total-active}</b> sense vídeos nous</p></div>
          </div>
        </section>
        <section className={s.card} aria-live="polite" ref={detail}>
          <small>Detall del centre</small><h3>{current.name}</h3>
          <div className={s.numbers}>
            <span><b>{fmt(current.videos)}</b>Vídeos nous</span>
            <span><b>{fmt(current.manual)}</b>Manuals</span>
            <span><b>{current.weeks} / {weeks}</b>Setm. actives</span>
          </div>
          <strong>{weekly} per setmana</strong>
          <div className={s.weekly}>
            {series.map((value,i) => {
              const missing = metric === 'manual' && i+1 < weeks && bins[i+1] <= data.trackingSince
              const tip = displayDate(bins[i])+' · '+(missing ? 'Sense dades' : value)
              return <div key={bins[i]} title={tip} aria-label={tip} role="img">
                {weeks<=12 && <span>{missing ? '–' : fmt(value)}</span>}
                <i style={{ height: (value/max*74)+'%', background:color }} />
              </div>
            })}
          </div>
          <div className={s.head}><span>{displayDate(bins[0])}</span><span>{displayDate(data.today)}</span></div>
          <div className={s.footer}><span className="flex items-center gap-2"><Monitor size={15}/>Passis en pantalles</span><b>{fmt(current.screen)}</b></div>
        </section>
      </div>}
    </div>
    {isVimeo ? library && <VimeoCharts library={library} report={report} /> : <>
    <div className={s.notes}>
      <p>Visualitzacions manuals a Contingut i passis automàtics de pantalla des del {displayDate(data.trackingSince)}, atribuïts al centre que publica el vídeo. S’exclouen la portada i el Visor de prova.</p>
      {report.estimated && <p>Quan falta la data de publicació històrica, s’utilitza la de creació del vídeo.</p>}
    </div>
    <div className={s.pair}>
      <section className={s.card}>
        <h3>Participació per zones</h3><p>Centres amb vídeos nous · {range}</p>
        {report.zones.map(z => <div key={z.name} className={s.item}>
          <div className={s.head}><b>{z.name}</b><span>{z.active} de {z.count} centres · {fmt(z.videos)} vídeos</span></div>
          <div className={s.rail}><i style={{width:width(z.active,z.count)}} /></div>
        </div>)}
      </section>
      <section className={s.card}>
        <h3>Col·laboració entre centres</h3>
        <p>Catàleg actual · Vídeos compartits en llistes actives d’altres centres</p>
        <Collaboration rows={report.collaboration} />
      </section>
    </div>
    <div className={s.head}><h2>Evolució del projecte</h2><span>Curs {year}–{year+1}</span></div>
    <section className={s.card}>
      <div className={s.head}><h3>Vídeos publicats cada mes</h3><span>{fmt(sum(report.monthly))} durant el curs</span></div>
      <Trend values={report.monthly} />
    </section>
    <Heatmap report={report} />
    </>}
  </>
}

function Viewed({ videos, viewed }: { videos: number; viewed: number }) {
  if (!videos) return <p>Sense vídeos propis sincronitzats.</p>
  return <div className={s.join}>
    <div className={s.ring} style={{background:'conic-gradient(#16afaa '+width(viewed,videos)+', #cbd5e1 0)'}}>
      <b>{Math.round(100*viewed/videos)} %</b>
    </div>
    <div><p><i className={s.dot}/><b>{fmt(viewed)}</b> vídeos vistos</p>
      <p><i className={s.dot} style={{background:'#cbd5e1'}}/><b>{fmt(videos-viewed)}</b> sense reproduccions</p>
      <p>{fmt(videos)} vídeos en total</p></div>
  </div>
}

function VimeoCharts({ library, report }: { library: VimeoLibrary; report: Report }) {
  const { top, history } = library
  const names = new Map(report.ranked.map(r => [r.id, r.name]))
  const coverage = report.ranked.filter(r => r.matched)
    .sort((a,b) => b.viewed/b.matched - a.viewed/a.matched)
  const dates = history.map(d => d.day.slice(8)+'/'+d.day.slice(5,7))
  return <>
    <div className={s.pair}>
      <section className={s.card}>
        <h3>Els 10 vídeos més vistos a Vimeo</h3>
        <p>Reproduccions acumulades del catàleg actual</p>
        {!top.length && <p>Encara no hi ha reproduccions.</p>}
        {top.map((video,i) => <div key={video.id} className={s.item}>
          <div className={s.head}><b>{i+1}. {video.title}</b><strong>{fmt(video.plays)}</strong></div>
          <small>{names.get(video.center)}</small>
          <div className={s.rail}><i style={{width:width(video.plays,top[0].plays),background:'#F91248'}} /></div>
        </div>)}
      </section>
      <section className={s.card}>
        <h3>Percentatge de vídeos vistos</h3>
        <p>Vídeos amb almenys una reproducció a Vimeo sobre el total sincronitzat de cada centre.</p>
        {coverage.map(r => <div key={r.id} className={s.item}>
          <div className={s.head}><b>{r.name}</b>
            <span>{fmt(r.viewed)} de {fmt(r.matched)} · <b>{Math.round(100*r.viewed/r.matched)} %</b></span>
          </div>
          <div className={s.rail}><i style={{width:width(r.viewed,r.matched)}} /></div>
        </div>)}
      </section>
    </div>
    <section className={s.card}>
      <div className={s.head}><h3>Evolució de les reproduccions de Vimeo</h3><span>Últims 30 dies</span></div>
      <p>Acumulat del catàleg en cada sincronització diària. Les altes i les baixes de vídeos també poden modificar el total.</p>
      {history.length===1 && <p>Primera lectura del {displayDate(history[0].day)}. La línia apareixerà amb la pròxima sincronització.</p>}
      <Trend values={history.map(d => d.plays)} labels={dates} />
    </section>
  </>
}

function Collaboration({ rows }: { rows: Report['collaboration'] }) {
  const [all, setAll] = useState(false)
  const max = Math.max(...rows.map(r => r.shared))
  if (!rows.length) return <p>Encara no hi ha vídeos compartits.</p>
  return <>
    <div className="flex gap-4 flex-wrap mt-3 text-xs">
      <span><i className={s.dot}/>Reutilitzats</span><span><i className={s.dot} style={{background:'#cbd5e1'}}/>Altres compartits</span>
    </div>
    {rows.slice(0,all ? rows.length : 5).map(r => <div key={r.id} className={s.item}>
      <div className={s.head}><b>{r.name}</b><span>{r.reused} de {r.shared}</span></div>
      <div className={s.rail}><div style={{width:width(r.shared,max),background:'#cbd5e1'}}>
        <i style={{width:width(r.reused,r.shared)}} /></div></div>
    </div>)}
    {rows.length>5 && <div className={s.footer}><button aria-expanded={all} onClick={() => setAll(!all)}>
      {all?'Mostra’n menys':'Mostra tots els centres que comparteixen'}</button></div>}
  </>
}

function Trend({ values, labels }: { values: number[]; labels?: string[] }) {
  const min = !labels || values.length < 2 ? 0 : Math.min(...values)
  const span = Math.max(Math.max(...values)-min,1)
  const x = (i: number) => (i+.5)*100/values.length
  const y = (v: number) => 92-70*(v-min)/span
  return <div className={s.scroll}>
    <div className={s.trend} style={{minWidth: values.length*60}}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline fill="none" stroke="#07938f" strokeWidth="3" vectorEffect="non-scaling-stroke"
          points={values.map((v,i)=>x(i)+','+y(v)).join(' ')} />
      </svg>
      {values.map((v,i) => <div key={i} style={{left:x(i)+'%'}}>
        <span>{(labels ?? months)[i]}</span><b style={{top:y(v)+'%'}}>{fmt(v)}</b>
      </div>)}
    </div>
  </div>
}

function Heatmap({ report }: { report: Report }) {
  const { continuity, elapsed } = report
  const max = Math.max(1,...report.monthly.map((_,i) => Math.max(...continuity.map(r=>r.monthly[i]))))
  return <section className={s.card}>
    <div className={s.head}>
      <h3>Continuïtat dels centres</h3>
      <span className="flex gap-2 items-center">0 <i className={s.scale}/> {max} vídeos al mes</span>
    </div>
    <div className={s.scroll}>
      <table className={s.heat}>
        <thead><tr><th>Centre</th>{months.slice(0,elapsed).map(m => <th key={m}>{m}</th>)}</tr></thead>
        <tbody>{continuity.map(r => <tr key={r.id}>
          <th scope="row">{r.name}</th>
          {r.monthly.slice(0,elapsed).map((v,i) => {
            const intensity = Math.sqrt(v/max)
            return <td key={i} style={{ background: v ? 'rgba(0,119,115,'+intensity+')' : '#f1f5f9',
              color: intensity>.72 ? 'white' : '#111827' }}>
              {v || <span className="text-slate-500">0</span>}
            </td>
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}
