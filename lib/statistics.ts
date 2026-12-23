export type School = { id: string; name: string; zone: string; shared: number; reused: number }
type Day = { id: string; day: string; videos: number; manual: number; screen: number; estimated: boolean }
export type VimeoLibrary = {
  day: string
  syncedAt: string
  centers: { id: string; videos: number; viewed: number; plays: number }[]
  top: { id: string; center: string; title: string; plays: number }[]
  history: { day: string; plays: number; videos: number }[]
}
export type Snapshot = {
  library?: VimeoLibrary | null
  libraryError?: boolean
  today: string
  trackingSince: string
  centers: School[]
  days: Day[]
  vimeo: { ready: number; review: number }
}
export type Metric = 'videos' | 'weeks' | 'manual' | 'vimeo'
export type Period = 4 | 12 | 'course'
export const months = ['Set.', 'Oct.', 'Nov.', 'Des.', 'Gen.', 'Febr.', 'Març', 'Abr.', 'Maig', 'Juny', 'Jul.', 'Ag.']
const ms = 86400000
// SQL retorna dates civils de Catalunya. Operem amb dies sencers, sense salts d’horari.
const dayNumber = (date: string) => Date.parse(date) / ms
const iso = (day: number) => new Date(day * ms).toISOString().slice(0, 10)
const monday = (day: number) => day - ((day + 3) % 7)
export const sum = (values: number[]) => values.reduce((a,b) => a+b, 0)
export const displayDate = (date: string) => new Date(date).toLocaleDateString('ca-ES', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
})

export function statistics(data: Snapshot, period: Period, metric: Metric) {
  const end = dayNumber(data.today)
  const month = Number(data.today.slice(5,7))
  const year = Number(data.today.slice(0,4)) - Number(month < 9)
  const courseStart = dayNumber(year + '-09-01')
  const start = period === 'course' ? courseStart : monday(end) - 7 * (period - 1)
  const weeks = (monday(end) - monday(start)) / 7 + 1
  const bins = Array.from({ length: weeks }, (_,i) => iso(Math.max(start, monday(start) + 7*i)))
  const elapsed = (month + 3) % 12 + 1
  const library = new Map(data.library?.centers.map(c => [c.id,c]))
  const rows = data.centers.map(c => ({
    vimeo: library.get(c.id)?.plays ?? 0,
    matched: library.get(c.id)?.videos ?? 0,
    viewed: library.get(c.id)?.viewed ?? 0,
    ...c, videos: 0, weeks: 0, manual: 0, screen: 0,
    monthly: months.map(() => 0), weekly: bins.map(() => 0), views: bins.map(() => 0),
  }))
  const centers = new Map(rows.map(row => [row.id, row]))
  let estimated = false
  for (const entry of data.days) {
    const row = centers.get(entry.id)
    const day = dayNumber(entry.day)
    if (!row || day > end || day < Math.min(start, courseStart)) continue
    estimated ||= entry.estimated
    if (day >= courseStart) row.monthly[(Number(entry.day.slice(5,7)) + 3) % 12] += entry.videos
    if (day < start) continue
    const index = (monday(day) - monday(start)) / 7
    row.weekly[index] += entry.videos
    row.views[index] += entry.manual
    row.screen += entry.screen
  }
  const monthly = months.map(() => 0)
  const zones = new Map<string, { name: string; videos: number; active: number; count: number }>()
  for (const row of rows) {
    row.videos = sum(row.weekly)
    row.manual = sum(row.views)
    row.weeks = row.weekly.filter(Boolean).length
    row.monthly.forEach((value,i) => { monthly[i] += value })
    const zone = zones.get(row.zone) ?? { name: row.zone, videos: 0, active: 0, count: 0 }
    zone.videos += row.videos
    zone.active += Number(row.videos > 0)
    zone.count++
    zones.set(row.zone,zone)
  }
  const ranking = [...rows].sort((a,b) => b[metric]-a[metric] ||
    (metric === 'vimeo' ? Number(!!b.matched)-Number(!!a.matched) : 0) || a.name.localeCompare(b.name,'ca'))
  let rank = 0
  const ranked = ranking.map((row,i) => {
    if (!i || row[metric] !== ranking[i-1][metric]) rank = i+1
    return { ...row, rank: row[metric] ? rank : null }
  })
  return {
    ranked, weeks, bins, estimated, year, elapsed, monthly: monthly.slice(0,elapsed),
    active: rows.filter(r => r.videos > 0).length,
    vimeo: sum(rows.map(r => r.vimeo)), matched: sum(rows.map(r => r.matched)),
    viewed: sum(rows.map(r => r.viewed)),
    total: sum(rows.map(r => r.videos)), manual: sum(rows.map(r => r.manual)),
    zones: [...zones.values()].sort((a,b) => b.videos-a.videos || a.name.localeCompare(b.name,'ca')),
    collaboration: rows.filter(r => r.shared).sort((a,b) => b.reused-a.reused || b.shared-a.shared),
    continuity: rows.sort((a,b) => sum(b.monthly)-sum(a.monthly) || a.name.localeCompare(b.name,'ca')),
  }
}
export type Report = ReturnType<typeof statistics>
