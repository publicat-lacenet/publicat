type VimeoPage = {
  page: number
  per_page: number
  total: number
  data: { uri: string; user: { uri: string }; stats: { plays: number } }[]
}

export async function readVimeoPlays(token: string): Promise<Record<string, number>> {
  const signal = AbortSignal.timeout(48000)
  async function get(path: string) {
    const response = await fetch('https://api.vimeo.com' + path, {
      method: 'GET', cache: 'no-store', redirect: 'error', signal,
      headers: { Authorization: 'Bearer '+token, Accept: 'application/vnd.vimeo.*+json;version=3.4' },
    })
    if (!response.ok) throw Error('Vimeo HTTP '+response.status)
    return response.json()
  }
  const page = (index: number): Promise<VimeoPage> =>
    get('/me/videos?per_page=100&page='+index+'&fields=uri,user.uri,stats.plays')
  const [owner, first] = await Promise.all([get('/me?fields=uri'),page(1)])
  const { total } = first
  if (!/^\/users\/\d+$/.test(owner?.uri) || !Number.isSafeInteger(total) || total < 1) {
    throw Error('Biblioteca de Vimeo no disponible')
  }

  const plays: Record<string, number> = {}
  const seen = new Set<string>()
  function collect(batch: VimeoPage, index: number) {
    if (batch.page !== index || batch.total !== total || batch.per_page !== 100 ||
        batch.data.length !== Math.min(100,total-(index-1)*100)) {
      throw Error('Paginació incompleta')
    }
    for (const video of batch.data) {
      const id = /^\/videos\/([1-9]\d*)$/.exec(video.uri)?.[1]
      if (!id || seen.has(id) || !video.user?.uri) throw Error('Biblioteca inconsistent')
      seen.add(id)
      if (video.user.uri !== owner.uri) continue
      const count = video.stats?.plays
      if (!Number.isSafeInteger(count) || count < 0) throw Error('Comptador no disponible')
      plays[id] = count
    }
  }
  collect(first,1)
  // Les pàgines es validen abans de desar res. El destí sempre és api.vimeo.com.
  const pages = Math.ceil(total/100)
  for (let i=2; i<=pages; i+=3) {
    await Promise.all(Array.from({length:Math.min(3,pages-i+1)},async (_,offset) => {
      collect(await page(i+offset),i+offset)
    }))
  }
  if (seen.size !== total || !Object.keys(plays).length) throw Error('Biblioteca incompleta')
  return plays
}
