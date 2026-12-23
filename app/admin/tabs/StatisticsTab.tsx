'use client'

import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronRight, Monitor, Play, Video } from 'lucide-react'
import { displayDate, months, statistics, sum, type Metric, type Period, type Report, type Snapshot } from '@/lib/statistics'
import s from './statistics.module.css'

const metrics = [
  { id: 'videos', label: 'Vídeos publicats', icon: Video, color: '#16AFAA' },
  { id: 'weeks', label: 'Setmanes actives', icon: CalendarDays, color: '#5273c7' },
  { id: 'manual', label: 'Visualitzacions', icon: Play, color: '#F91248' },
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
  const color = metrics.find(m => m.id === metric)!.color
  const percent = Math.round(active*100/total)
  const series = metric === 'manual' ? current.views : current.weekly
  const max = Math.max(...series,1)
  const weekly = metric === 'manual' ? 'Visualitzacions' : 'Vídeos publicats'
  const range = displayDate(bins[0]) + ' – ' + displayDate(data.today)
  const noViews = metric === 'manual' && !report.manual
  return <>
    <div className={s.head}>
      <h2>Activitat dels centres</h2>
      <div className={s.head}><span>{range}</span>
        <select aria-label="Període del rànquing i les zones" value={period}
          onChange={e => { setPeriod(e.target.value === 'course' ? 'course' : Number(e.target.value) as Period); select('') }}>
          <option value="4">4 setmanes</option><option value="12">12 setmanes</option>
          <option value="course">Curs actual</option>
        </select>
      </div>
    </div>
    <div className={s.grid}>
      <section className={s.card}>
        <div className={s.head}><h3>Rànquing de centres</h3><span>{total} centres</span></div>
        <div className={s.modes} role="group" aria-label="Criteri del rànquing">
          {metrics.map(m => <button key={m.id} aria-pressed={metric===m.id}
            onClick={() => { setMetric(m.id); select('') }}>
            <m.icon size={16} color={metric===m.id ? color : undefined} />{m.label}
          </button>)}
        </div>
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
          <b>{fmt(row[metric])}</b><ChevronRight size={14} />
        </button>)}
        <div className={s.footer}>
          <span>{metric === 'weeks' ? 'Setmanes amb alguna publicació' :
            metric === 'manual' ? fmt(report.manual)+' visualitzacions manuals' : fmt(report.total)+' vídeos sense anuncis'}</span>
          {total>8 && <button onClick={() => { expand(!expanded); select('') }} aria-expanded={expanded}>
            {expanded ? 'Mostra els 8 primers' : 'Mostra els '+total+' centres'}</button>}
        </div>
      </section>
      <div className={s.side}>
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
            <span><b>{fmt(current.manual)}</b>Visualitzacions</span>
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
      </div>
    </div>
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

function Trend({ values }: { values: number[] }) {
  const max = Math.max(...values,1)
  const x = (i: number) => (i+.5)*100/values.length
  const y = (v: number) => 92-70*v/max
  return <div className={s.scroll}>
    <div className={s.trend} style={{minWidth: values.length*50}}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline fill="none" stroke="#07938f" strokeWidth="3" vectorEffect="non-scaling-stroke"
          points={values.map((v,i)=>x(i)+','+y(v)).join(' ')} />
      </svg>
      {values.map((v,i) => <div key={i} style={{left:x(i)+'%'}}>
        <span>{months[i]}</span><b style={{top:y(v)+'%'}}>{fmt(v)}</b>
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
