import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, CircleAlert, Cpu, LoaderCircle, Plus, Save, Sparkles, Trash2, Waypoints, X } from 'lucide-react'
import { Badge, Button, Card, Input } from './components/ui'
import { useLang } from './i18n.mjs'
import type { ComboItem, ComboListResponse, ComboUsableItem, Host, LocalOptimizeState, Summary, TokenSaverState } from './types'
import './settings.css'

const compactNum = (value: number) => value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}K` : String(value)

export function Routing({ summary, host, active }: { summary: Summary; host: Host; active: boolean }) {
  const { t } = useLang()
  const [combos, setCombos] = useState<ComboItem[]>(() => summary.combos?.list ?? [])
  const [availableModels, setAvailableModels] = useState<ComboListResponse['models']>([])
  const [pickModel, setPickModel] = useState<Record<number, string>>({})
  const [previewMap, setPreviewMap] = useState<Record<number, ComboUsableItem | null | undefined>>({})
  const [tokenSaver, setTokenSaver] = useState<TokenSaverState | undefined>(() => summary.tokenSaver)
  const [localOptimize, setLocalOptimize] = useState<LocalOptimizeState | undefined>(() => summary.localOptimize)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = async () => {
    setError('')
    try {
      const [comboData, tsData, loData] = await Promise.all([
        host.request<ComboListResponse>('/combos'),
        host.request<TokenSaverState>('/token-saver'),
        host.request<LocalOptimizeState>('/local-optimize'),
      ])
      setCombos(comboData.combos ?? [])
      setAvailableModels(comboData.models ?? [])
      setTokenSaver(tsData)
      setLocalOptimize(loData)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    }
  }

  useEffect(() => {
    if (active) void load()
  }, [active])

  const updateCombo = (index: number, patch: Partial<ComboItem>) => {
    setCombos(prev => prev.map((item, i) => i === index ? { ...item, ...patch } : item))
  }

  const moveModel = (comboIndex: number, modelIndex: number, dir: -1 | 1) => {
    const combo = combos[comboIndex]
    const target = modelIndex + dir
    if (!combo || target < 0 || target >= combo.models.length) return
    const next = [...combo.models]
    const [row] = next.splice(modelIndex, 1)
    next.splice(target, 0, row)
    updateCombo(comboIndex, { models: next })
  }

  const previewCombo = async (index: number) => {
    const combo = combos[index]
    if (!combo) return
    try {
      const res = await host.request<{ capacity: ComboUsableItem | null }>('/combos/preview', { models: combo.models })
      setPreviewMap(prev => ({ ...prev, [index]: res.capacity }))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    }
  }

  const saveCombos = async () => {
    setBusy(true); setMessage(''); setError('')
    try {
      const res = await host.request<{ combos: ComboItem[] }>('/combos/save', { combos })
      setCombos(res.combos ?? [])
      setMessage(t('rt.comboSaved'))
      await host.refresh().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusy(false)
    }
  }

  const patchTokenSaver = async (patch: Record<string, unknown>) => {
    setBusy(true); setMessage(''); setError('')
    try {
      const res = await host.request<TokenSaverState>('/token-saver', patch)
      setTokenSaver(prev => ({ ...res, savings: prev?.savings }))
      setMessage(t('rt.tsSaved'))
      await host.refresh().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusy(false)
    }
  }

  const patchLocalOptimize = async (patch: Record<string, unknown>) => {
    setBusy(true); setMessage(''); setError('')
    try {
      const res = await host.request<LocalOptimizeState>('/local-optimize', patch)
      setLocalOptimize(res)
      setMessage(t('rt.loSaved'))
      await host.refresh().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusy(false)
    }
  }

  if (!active) return null
  const loKinds: ['quota' | 'prefix' | 'title' | 'suggestion' | 'filepath', string][] = [
    ['quota', t('rt.loQuota')],
    ['prefix', t('rt.loPrefix')],
    ['title', t('rt.loTitleKind')],
    ['suggestion', t('rt.loSuggestion')],
    ['filepath', t('rt.loFilepath')],
  ]

  return <div className="settings-browser" data-testid="routing-ready">
    <header className="dashboard-heading">
      <div>
        <div className="heading-eyebrow">CHANNELS / ROUTING</div>
        <h1>{t('rt.title')}</h1>
        <p>{t('rt.sub')}</p>
      </div>
    </header>

    {message && <p className="model-feedback" role="status"><Check size={15} />{message}</p>}
    {error && <div className="channel-error" role="alert"><CircleAlert size={16} /><span>{error}</span>
      <Button variant="ghost" aria-label={t('app.close')} onClick={() => setError('')}><X size={15} /></Button></div>}

    <Card className="settings-card">
      <div className="settings-card-heading">
        <Waypoints size={16} />
        <div><h2>{t('rt.combosTitle')}</h2><p>{t('rt.combosSub')}</p></div>
      </div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
        <Button variant="outline" disabled={busy} onClick={() => setCombos(prev => [
          ...prev,
          { name: `Chain ${prev.length + 1}`, models: [], strategy: 'fallback', stickyLimit: 1, enabled: true },
        ])}><Plus size={15} />{t('rt.comboAdd')}</Button>
        <Button disabled={busy} onClick={() => { void saveCombos() }}>
          {busy ? <LoaderCircle size={15} className="spinning" /> : <Save size={15} />}{t('rt.comboSave')}
        </Button>
      </div>
      {combos.length === 0 ? <p style={{ opacity: 0.75 }}>{t('rt.comboEmpty')}</p>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {combos.map((combo, index) => {
            const preview = previewMap[index]
            return <div key={`${combo.id ?? 'new'}-${index}`} style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.25))', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <Input aria-label={t('rt.comboName')} value={combo.name}
                  onChange={event => updateCombo(index, { name: event.target.value })} style={{ minWidth: '180px' }} />
                <select aria-label={t('rt.comboStrategy')} value={combo.strategy ?? 'fallback'}
                  onChange={event => updateCombo(index, { strategy: event.target.value as 'fallback' | 'round-robin' })}>
                  <option value="fallback">{t('rt.comboFallback')}</option>
                  <option value="round-robin">{t('rt.comboRoundRobin')}</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                  <span>{t('rt.comboSticky')}</span>
                  <Input type="number" min={1} max={100} value={String(combo.stickyLimit ?? 1)} style={{ width: '72px' }}
                    onChange={event => updateCombo(index, { stickyLimit: Math.max(1, Number(event.target.value) || 1) })} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                  <input type="checkbox" role="switch" className="settings-toggle" checked={combo.enabled !== false}
                    onChange={event => updateCombo(index, { enabled: event.target.checked })} />
                  <span>{t('rt.comboEnabled')}</span>
                </label>
                <Button variant="outline" onClick={() => { void previewCombo(index) }}>{t('rt.comboPreview')}</Button>
                <Button variant="ghost" onClick={() => setCombos(prev => prev.filter((_, i) => i !== index))}>
                  <Trash2 size={14} />{t('rt.comboRemove')}
                </Button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {combo.models.map((mid, mIdx) => <div key={`${mid}-${mIdx}`} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                  <Badge>{mIdx + 1}</Badge>
                  <code>{mid}</code>
                  <Button variant="ghost" aria-label={t('rt.comboMoveUp')} disabled={mIdx === 0} onClick={() => moveModel(index, mIdx, -1)}><ArrowUp size={13} /></Button>
                  <Button variant="ghost" aria-label={t('rt.comboMoveDown')} disabled={mIdx === combo.models.length - 1} onClick={() => moveModel(index, mIdx, 1)}><ArrowDown size={13} /></Button>
                  <Button variant="ghost" aria-label={t('app.close')} onClick={() => updateCombo(index, { models: combo.models.filter((_, i) => i !== mIdx) })}><X size={13} /></Button>
                </div>)}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select aria-label={t('rt.comboModels')} value={pickModel[index] ?? ''}
                    onChange={event => setPickModel(prev => ({ ...prev, [index]: event.target.value }))}>
                    <option value="">{t('rt.comboPickPlaceholder')}</option>
                    {availableModels.map(m => <option key={m.id} value={m.id}>{m.name} ({m.id})</option>)}
                  </select>
                  <Button variant="outline" disabled={!pickModel[index]} onClick={() => {
                    const id = pickModel[index]
                    if (!id || combo.models.includes(id)) return
                    updateCombo(index, { models: [...combo.models, id] })
                    setPickModel(prev => ({ ...prev, [index]: '' }))
                  }}>{t('rt.comboAddModel')}</Button>
                </div>
              </div>
              {preview !== undefined && <p style={{ margin: 0, fontSize: '12px', opacity: 0.85 }}>
                {preview === null
                  ? t('rt.comboPreviewEmpty')
                  : t('rt.comboPreviewResult', {
                    ctx: compactNum(preview.contextWindow),
                    out: compactNum(preview.maxOutput),
                    vision: preview.vision ? t('rt.yes') : t('rt.no'),
                  })}
              </p>}
            </div>
          })}
        </div>}
    </Card>

    {tokenSaver && <Card className="settings-card">
      <div className="settings-card-heading">
        <Sparkles size={16} />
        <div><h2>{t('rt.tsTitle')}</h2><p>{t('rt.tsSub')}</p></div>
      </div>
      <label className="settings-field">
        <span><strong>{t('rt.tsEnabled')}</strong></span>
        <input type="checkbox" role="switch" className="settings-toggle" checked={tokenSaver.enabled} disabled={busy}
          onChange={event => { void patchTokenSaver({ enabled: event.target.checked }) }} />
      </label>
      <label className="settings-field">
        <span><strong>{t('rt.tsRtk')}</strong></span>
        <input type="checkbox" role="switch" className="settings-toggle" checked={tokenSaver.rtk} disabled={busy}
          onChange={event => { void patchTokenSaver({ rtk: event.target.checked }) }} />
      </label>
      <div className="settings-field">
        <label htmlFor="ts-caveman"><strong>{t('rt.tsCaveman')}</strong></label>
        <select id="ts-caveman" value={tokenSaver.prompts.caveman} disabled={busy}
          onChange={event => { void patchTokenSaver({ prompts: { caveman: event.target.value } }) }}>
          {(tokenSaver.cavemanLevels ?? ['off', 'lite', 'full', 'ultra']).map(level => <option key={level} value={level}>{level}</option>)}
        </select>
      </div>
      <div className="settings-field">
        <label htmlFor="ts-ponytail"><strong>{t('rt.tsPonytail')}</strong></label>
        <select id="ts-ponytail" value={tokenSaver.prompts.ponytail} disabled={busy}
          onChange={event => { void patchTokenSaver({ prompts: { ponytail: event.target.value } }) }}>
          {(tokenSaver.ponytailLevels ?? ['off', 'lite', 'full', 'ultra']).map(level => <option key={level} value={level}>{level}</option>)}
        </select>
      </div>
      {tokenSaver.savings && <p className="footnote">{t('rt.tsStats', {
        saved: compactNum(tokenSaver.savings.saved ?? 0),
        calls: tokenSaver.savings.calls ?? 0,
        blocks: tokenSaver.savings.blocks ?? 0,
      })}</p>}
    </Card>}

    {localOptimize && <Card className="settings-card">
      <div className="settings-card-heading">
        <Cpu size={16} />
        <div><h2>{t('rt.loTitle')}</h2><p>{t('rt.loSub')}</p></div>
      </div>
      <label className="settings-field">
        <span><strong>{t('rt.loEnabled')}</strong></span>
        <input type="checkbox" role="switch" className="settings-toggle" checked={localOptimize.enabled} disabled={busy}
          onChange={event => { void patchLocalOptimize({ enabled: event.target.checked }) }} />
      </label>
      {loKinds.map(([kind, label]) => <label className="settings-field" key={kind}>
        <span><strong>{label}</strong></span>
        <input type="checkbox" role="switch" className="settings-toggle" checked={localOptimize[kind]} disabled={busy}
          onChange={event => { void patchLocalOptimize({ [kind]: event.target.checked }) }} />
      </label>)}
    </Card>}
  </div>
}
