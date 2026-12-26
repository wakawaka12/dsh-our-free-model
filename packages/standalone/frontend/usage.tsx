import { useEffect, useRef, useState } from 'react'
import { Activity, ArrowDownToLine, ArrowUpFromLine, ChevronLeft, ChevronRight, CircleAlert, Layers3, RefreshCw, Search, RotateCcw, X } from 'lucide-react'
import { useLang } from './i18n.mjs'
import { Badge, Button, Card, Input } from './components/ui'
import { usageDays, usageModels } from './usage-data.mjs'
import type { Host, Stats, UsageModel } from './types'
import './usage.css'

const formatLocale = (lang: string) => lang === 'en' ? 'en-US' : 'zh-CN'

export function Usage({ stats, host, active }: { stats: Stats; host: Host; active: boolean }) {
  const { lang, t } = useLang()
  const number = (value: number) => new Intl.NumberFormat(formatLocale(lang)).format(value)
  const compact = (value: number) => value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M`
    : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}K` : number(value)
  const measured = (value?: number | null) => value != null && Number.isFinite(value) ? number(value) : '—'

  const [period, setPeriod] = useState(14)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('calls')
  const [page, setPage] = useState(1)
  const [refreshing, setRefreshing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const generation = useRef(0)
  const refreshingRef = useRef(false)
  const activeRef = useRef(active)
  activeRef.current = active
  useEffect(() => {
    if (!active) {
      generation.current++
      refreshingRef.current = false
      setRefreshing(false); setMessage(''); setError('')
    }
    return () => { generation.current++ }
  }, [active])
  const days: { day: string; total: number }[] = usageDays(stats.days, period)
  const windowTotal = days.reduce((sum, day) => sum + day.total, 0)
  const max = Math.max(1, ...days.map(day => day.total))
  const models: { total: number; pages: number; page: number; rows: UsageModel[] } = usageModels(stats.models, { search, sort, page })
  useEffect(() => { if (page !== models.page) setPage(models.page) }, [page, models.page])
  const hasHistory = stats.requests > 0 || stats.turns > 0 || stats.models.length > 0 || stats.days.length > 0
  const metrics = [
    { key: 'turns', name: t('us.mTurns'), value: stats.turns, isToken: false, detail: t('us.mTurnsSub'), icon: Layers3 },
    { key: 'reqs', name: t('us.mReqs'), value: stats.requests, isToken: false, detail: t('us.mReqsSub'), icon: Activity },
    { key: 'in', name: t('us.mIn'), value: stats.grand.input, isToken: true, detail: t('us.mTokenSub'), icon: ArrowDownToLine },
    { key: 'out', name: t('us.mOut'), value: stats.grand.output, isToken: true, detail: t('us.mTokenSub'), icon: ArrowUpFromLine },
    { key: 'failed', name: t('us.mFailed'), value: stats.failedTurns, isToken: false, detail: t('us.mFailedSub'), icon: CircleAlert },
    { key: 'recovered', name: t('us.mRecovered'), value: stats.recoveredTurns, isToken: false, detail: t('us.mRecoveredSub'), icon: RotateCcw },
  ]
  const refresh = async () => {
    if (refreshingRef.current || !activeRef.current) return
    const started = ++generation.current
    const isCurrent = () => started === generation.current && activeRef.current
    refreshingRef.current = true
    setRefreshing(true); setMessage(''); setError('')
    try {
      await host.refresh()
      if (isCurrent()) setMessage(t('us.updated'))
    } catch (reason) {
      if (isCurrent()) setError(reason instanceof Error ? reason.name === 'TimeoutError' ? t('md.opTimeout')
        : reason instanceof TypeError && /fetch/i.test(reason.message) ? t('st.saveOffline')
        : reason.message : t('app.reqFailed'))
    } finally {
      if (isCurrent()) { refreshingRef.current = false; setRefreshing(false) }
    }
  }
  if (!active) return null
  return <div className="usage-browser" data-testid="usage-ready">
    <header className="dashboard-heading"><div><div className="heading-eyebrow">WORKSPACE / USAGE</div>
      <h1>{t('us.title')}</h1><p>{t('us.sub')}</p></div>
      <Button variant="outline" disabled={refreshing} onClick={() => { void refresh() }}>
        <RefreshCw size={15} className={refreshing ? 'spinning' : ''} />{refreshing ? t('us.refreshing') : t('us.refresh')}
      </Button>
    </header>
    {message && <p className="usage-feedback" role="status">{message}</p>}
    {error && <div className="channel-error" role="alert"><CircleAlert size={16} /><span>{error}</span>
      <Button variant="ghost" aria-label={t('app.close')} onClick={() => setError('')}><X size={15} /></Button></div>}
    <div className="usage-metrics">{metrics.map(metric => <Card className="dashboard-metric ov-metric" key={metric.key}>
      <div><span>{metric.name}</span><div className="ov-metric-icon"><metric.icon size={17} /></div></div>
      <strong title={number(metric.value)} data-metric={metric.name}>{metric.isToken ? compact(metric.value) : number(metric.value)}</strong><p>{metric.detail}</p>
    </Card>)}</div>
    <div className="usage-scope"><span>{t('us.scope')}</span>
      <span>{t('us.reqFailures')} <strong data-testid="usage-request-failures">{number(stats.requestFailures)}</strong></span>
      <span>{t('us.reasoningTok')} <strong>{number(stats.grand.reasoning)}</strong></span></div>
    {(stats.logicalEstimated || stats.requestFailuresEstimated) && <p className="usage-estimated" role="note">
      <CircleAlert size={15} /><span>{t('us.estNote')}
        {stats.logicalEstimated && t('us.estTurns')}
        {stats.requestFailuresEstimated && t('us.estFails')}
        {t('us.estTail')}</span></p>}
    <Card className="usage-trend">
      <div className="card-heading"><div><h2>{t('us.trendTitle')}</h2><p>{t('us.trendSub', { days: period })}</p></div>
        <div className="channel-filters" role="group" aria-label={t('us.trendTitle')}>{[7, 14, 30].map(count =>
          <button key={count} aria-pressed={period === count} onClick={() => setPeriod(count)}>{t('us.daysSuffix', { days: count })}</button>)}</div>
      </div>
      <div className="usage-window-total"><strong data-testid="usage-window-total">{number(windowTotal)}</strong><span>{t('us.windowUnit')}</span></div>
      <p className="usage-scroll-hint">{t('us.scrollHint')}</p>
      <div className="usage-trend-scroll"><div className="usage-trend-chart" style={{ minWidth: period * 35 }}
        role="img" aria-label={`${t('us.trendTitle')}: ${days.map(day => `${day.day} ${number(day.total)}`).join('; ')}`}>
        {days.map(day => <div className="usage-day" key={day.day} tabIndex={0} title={`${day.day} · ${number(day.total)} Token`}
          aria-label={`${day.day}: ${number(day.total)} Token`}>
          <div className="usage-day-track"><div className={`usage-day-bar ${day.total ? '' : 'zero'}`} style={{ height: `${Math.max(1, day.total / max * 100)}%` }} /></div>
          <span>{day.day.slice(5).replace('-', '/')}</span>
        </div>)}
      </div></div>
      {windowTotal === 0 && <p className="usage-window-empty" role="status">{hasHistory ? t('us.emptyWindowHistory') : t('us.emptyWindowNone')}</p>}
      <div className="card-foot"><span>{t('us.trendFootLeft', { start: days[0].day, end: days[days.length - 1].day })}</span><span>{t('us.trendFootRight')}</span></div>
    </Card>
    <Card className="usage-model-panel">
      <div className="card-heading"><div><h2>{t('us.modelTitle')}</h2><p>{t('us.modelSub')}</p></div>
        <Badge>{t('ov.modelCount', { count: number(stats.models.length) })}</Badge></div>
      <div className="usage-model-filters"><div className="usage-model-search"><Search size={16} />
        <Input type="search" aria-label={t('us.searchAria')} placeholder={t('us.searchPlaceholder')} value={search}
          onChange={event => { setSearch(event.target.value); setPage(1) }} /></div>
        <select aria-label={t('us.modelTitle')} value={sort} onChange={event => { setSort(event.target.value); setPage(1) }}>
          <option value="calls">{t('us.sortCalls')}</option><option value="tokens">{t('us.sortTokens')}</option>
          <option value="failedTurns">{t('us.sortFailed')}</option><option value="name">{t('us.sortName')}</option>
        </select>
        {search && <Button variant="ghost" onClick={() => { setSearch(''); setPage(1) }}><X size={14} />{t('us.clearSearch')}</Button>}
      </div>
      {models.total ? <><p className="usage-scroll-hint">{t('us.scrollHint')}</p>
      <div className="usage-model-scroll" tabIndex={0} role="region" aria-label={t('us.modelTitle')}>
        <table className="usage-model-table"><thead><tr>
          <th scope="col">{t('us.colModel')}</th><th scope="col">{t('us.colTurns')}</th><th scope="col">{t('us.colReqs')}</th><th scope="col">{t('us.colIn')}</th>
          <th scope="col">{t('us.colOut')}</th><th scope="col">{t('us.colFailTurns')}</th><th scope="col">{t('us.colRecTurns')}</th><th scope="col">{t('us.colTtft')}</th><th scope="col">{t('us.colTps')}</th>
        </tr></thead><tbody>{models.rows.map(model => <tr key={model.model} data-usage-model={model.model}>
          <td><strong>{model.name}</strong><code>{model.model}</code></td><td>{number(model.turns)}</td>
          <td>{number(model.calls)}<small>{t('us.failedCount', { count: number(model.failed) })}</small></td>
          <td>{number(model.input)}</td><td>{number(model.output)}</td><td>{number(model.failedTurns)}</td>
          <td>{number(model.recoveredTurns)}</td><td>{measured(model.avgTtftMs)}<small>ms</small></td><td>{measured(model.tps)}<small>Token/s</small></td>
        </tr>)}</tbody></table>
      </div></> : <div className="usage-empty"><Activity size={25} /><h3>{search.trim() ? t('us.emptyModelsMatch') : t('us.emptyModels')}</h3>
        <p>{search.trim() ? t('us.emptyModelsMatchSub') : t('us.emptyModelsSub')}</p></div>}
      <div className="usage-pagination"><span data-testid="usage-model-count">{t('md.countOf', { shown: number(models.total), total: number(stats.models.length) })}</span>
        <span>{t('us.pageInfo', { page: models.page, pages: models.pages })}</span><Button variant="outline" aria-label={t('us.prev')} disabled={models.page === 1}
          onClick={() => setPage(models.page - 1)}><ChevronLeft size={15} />{t('us.prev')}</Button>
        <Button variant="outline" aria-label={t('us.next')} disabled={models.page === models.pages}
          onClick={() => setPage(models.page + 1)}>{t('us.next')}<ChevronRight size={15} /></Button></div>
    </Card>
    <p className="footnote">{t('us.footnote')}</p>
  </div>
}
