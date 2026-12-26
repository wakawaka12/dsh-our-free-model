import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, CircleAlert, KeyRound, LoaderCircle, Plug, RefreshCw, Save, Search, Trash2, X } from 'lucide-react'
import { Badge, Button, Card, Input } from './components/ui'
import { useLang } from './i18n.mjs'
import type { AggregateConfigured, Host, ProviderConfiguredItem, ProviderRegistryItem, Summary } from './types'
import './settings.css'

type Category = 'all' | 'configured' | 'apikey' | 'free-tier' | 'local' | 'oauth'

interface ProvidersResponse {
  registry: ProviderRegistryItem[]
  configured: AggregateConfigured
}

interface Draft {
  enabled: boolean
  apiKey: string
  clearKey: boolean
  baseUrl: string
  modelsText: string
}

function draftOf(existing?: ProviderConfiguredItem): Draft {
  return {
    enabled: existing ? existing.enabled !== false : true,
    apiKey: '',
    clearKey: false,
    baseUrl: existing?.baseUrl ?? '',
    modelsText: existing?.models?.length ? existing.models.join('\n') : '',
  }
}

export function Providers({ summary, host, active }: { summary: Summary; host: Host; active: boolean }) {
  const { t } = useLang()
  const [registry, setRegistry] = useState<ProviderRegistryItem[]>([])
  const [configured, setConfigured] = useState<AggregateConfigured>(() => summary.aggregate ?? { enabled: true, providers: {} })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<Category>('all')
  const [expanded, setExpanded] = useState<string>()
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busyId, setBusyId] = useState<string>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await host.request<ProvidersResponse>('/providers')
      setRegistry(data.registry ?? [])
      setConfigured(data.configured ?? { enabled: true, providers: {} })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (active) void load()
  }, [active])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return registry.filter(provider => {
      const conf = configured.providers[provider.id]
      if (category === 'configured' && !conf) return false
      if (category !== 'all' && category !== 'configured' && provider.category !== category) return false
      if (!needle) return true
      return `${provider.id} ${provider.name} ${provider.notes} ${provider.category}`.toLowerCase().includes(needle)
    })
  }, [registry, configured, search, category])

  const openEditor = (provider: ProviderRegistryItem) => {
    if (expanded === provider.id) {
      setExpanded(undefined)
      return
    }
    setDrafts(prev => ({ ...prev, [provider.id]: draftOf(configured.providers[provider.id]) }))
    setExpanded(provider.id)
    setMessage('')
    setError('')
  }

  const patchDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts(prev => ({ ...prev, [id]: { ...(prev[id] ?? draftOf(configured.providers[id])), ...patch } }))
  }

  const saveProvider = async (provider: ProviderRegistryItem) => {
    const draft = drafts[provider.id] ?? draftOf(configured.providers[provider.id])
    setBusyId(provider.id)
    setMessage('')
    setError('')
    try {
      const models = draft.modelsText.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      const payload: Record<string, unknown> = {
        providerId: provider.id,
        enabled: draft.enabled,
        baseUrl: draft.baseUrl.trim(),
        models,
      }
      if (draft.clearKey) payload.apiKey = ''
      else if (draft.apiKey.trim() !== '') payload.apiKey = draft.apiKey.trim()
      const res = await host.request<{ configured: AggregateConfigured }>('/providers/save', payload)
      setConfigured(res.configured)
      patchDraft(provider.id, { apiKey: '', clearKey: false })
      setMessage(t('pv.saved', { name: provider.name }))
      await host.refresh().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusyId(undefined)
    }
  }

  const removeProvider = async (provider: ProviderRegistryItem) => {
    if (!window.confirm(t('pv.removeConfirm', { name: provider.name }))) return
    setBusyId(provider.id)
    setMessage('')
    setError('')
    try {
      const res = await host.request<{ configured: AggregateConfigured }>('/providers/remove', { providerId: provider.id })
      setConfigured(res.configured)
      setExpanded(undefined)
      setMessage(t('pv.removed', { name: provider.name }))
      await host.refresh().catch(() => {})
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusyId(undefined)
    }
  }

  const testProviderConn = async (provider: ProviderRegistryItem) => {
    setBusyId(provider.id)
    setMessage('')
    setError('')
    try {
      const started = Date.now()
      const res = await host.request<{ ok: boolean; status?: number; message?: string }>('/providers/test', { providerId: provider.id }, 30000)
      if (res.ok) setMessage(t('pv.testOk', { ms: `${Date.now() - started} ms` }))
      else setError(t('pv.testFail', { msg: res.message || String(res.status || '') }))
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusyId(undefined)
    }
  }

  const discoverModels = async (provider: ProviderRegistryItem) => {
    setBusyId(provider.id)
    setMessage('')
    setError('')
    try {
      const res = await host.request<{ models: string[] | null; note?: string }>('/providers/discover', { providerId: provider.id }, 30000)
      if (!res.models) {
        setMessage(t('pv.discoverNone'))
      } else {
        setMessage(t('pv.discovered', { count: res.models.length }))
        patchDraft(provider.id, { modelsText: res.models.join('\n') })
        await load()
        await host.refresh().catch(() => {})
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('app.reqFailed'))
    } finally {
      setBusyId(undefined)
    }
  }

  if (!active) return null
  const configuredTotal = Object.keys(configured.providers).length
  const cats: [Category, string][] = [
    ['all', t('pv.catAll')],
    ['configured', t('pv.catConfigured')],
    ['apikey', t('pv.catApiKey')],
    ['free-tier', t('pv.catFreeTier')],
    ['local', t('pv.catLocal')],
    ['oauth', t('pv.catOauth')],
  ]

  return <div className="settings-browser" data-testid="providers-ready">
    <header className="dashboard-heading">
      <div>
        <div className="heading-eyebrow">CHANNELS / PROVIDERS</div>
        <h1>{t('pv.title')}</h1>
        <p>{t('pv.sub')}</p>
      </div>
      <div className="actions">
        <Badge tone={configuredTotal ? 'success' : 'neutral'}>{t('pv.configuredCount', { count: configuredTotal })}</Badge>
        <Button variant="outline" disabled={loading} onClick={() => { void load() }}>
          <RefreshCw size={15} className={loading ? 'spinning' : ''} />{t('ov.refresh')}
        </Button>
      </div>
    </header>

    {message && <p className="model-feedback" role="status"><Check size={15} />{message}</p>}
    {error && <div className="channel-error" role="alert"><CircleAlert size={16} /><span>{error}</span>
      <Button variant="ghost" aria-label={t('app.close')} onClick={() => setError('')}><X size={15} /></Button></div>}

    <div className="channel-toolbar">
      <div className="channel-search">
        <Search size={17} />
        <Input type="search" aria-label={t('pv.searchPlaceholder')} placeholder={t('pv.searchPlaceholder')}
          value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <div className="channel-filters" role="group">
        {cats.map(([id, label]) =>
          <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}
      </div>
    </div>

    {loading && registry.length === 0 ? <p role="status">{t('app.loadingPage')}</p>
      : filtered.length === 0 ? <Card className="channel-empty"><Search size={24} /><h2>{t('pv.emptyMatch')}</h2><p>{t('pv.emptyMatchSub')}</p></Card>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filtered.map(provider => {
            const conf = configured.providers[provider.id]
            const isOpen = expanded === provider.id
            const draft = drafts[provider.id] ?? draftOf(conf)
            const busy = busyId === provider.id
            return <Card key={provider.id} className="settings-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong>{provider.name}</strong>
                    <code>{provider.id}</code>
                    <Badge>{provider.category}</Badge>
                    <Badge tone={conf ? (conf.enabled ? 'success' : 'warning') : 'neutral'}>
                      {conf ? (conf.enabled ? t('pv.statusOn') : t('pv.statusOff')) : t('pv.statusNew')}
                    </Badge>
                    {conf?.hasKey && <Badge tone="blue"><KeyRound size={12} /> {conf.keyHint}</Badge>}
                  </div>
                  {provider.notes && <p style={{ margin: '4px 0 0', fontSize: '12px', opacity: 0.78 }}>{provider.notes}</p>}
                  {conf?.lastTest && <p style={{ margin: '4px 0 0', fontSize: '12px', opacity: 0.72 }}>
                    {t('pv.lastTest', { state: conf.lastTest.ok ? 'OK' : 'FAIL', msg: conf.lastTest.message || String(conf.lastTest.status || '') })}
                  </p>}
                </div>
                <Button variant="outline" onClick={() => openEditor(provider)}>
                  {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}{isOpen ? t('pv.collapse') : t('pv.edit')}
                </Button>
              </div>
              {isOpen && <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label className="settings-field">
                  <span><strong>{t('pv.enabledLabel')}</strong></span>
                  <input type="checkbox" role="switch" className="settings-toggle" checked={draft.enabled}
                    disabled={busy} onChange={event => patchDraft(provider.id, { enabled: event.target.checked })} />
                </label>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600 }}>{t('pv.apiKeyLabel')}</label>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <Input type="password" autoComplete="off" value={draft.apiKey} disabled={busy}
                      placeholder={conf?.hasKey && !draft.clearKey ? t('pv.apiKeyStored', { hint: conf.keyHint }) : t('pv.apiKeyEmpty')}
                      onChange={event => patchDraft(provider.id, { apiKey: event.target.value, clearKey: false })} />
                    {conf?.hasKey && <Button variant="outline" disabled={busy} onClick={() => {
                      patchDraft(provider.id, { apiKey: '', clearKey: true })
                      setMessage(t('pv.keyCleared'))
                    }}>{t('pv.clearKey')}</Button>}
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600 }}>{t('pv.baseUrlLabel')}</label>
                  <Input type="url" value={draft.baseUrl} disabled={busy} placeholder={provider.baseUrl || 'https://api.example.com/v1'}
                    onChange={event => patchDraft(provider.id, { baseUrl: event.target.value })} />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: 600 }}>{t('pv.modelsLabel')}</label>
                  <textarea rows={4} value={draft.modelsText} disabled={busy}
                    placeholder={provider.models.map(m => m.id).slice(0, 6).join('\n')}
                    onChange={event => patchDraft(provider.id, { modelsText: event.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))', fontFamily: 'monospace', fontSize: '12px', background: 'transparent', color: 'inherit' }} />
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <Button disabled={busy} onClick={() => { void saveProvider(provider) }}>
                    {busy ? <LoaderCircle size={15} className="spinning" /> : <Save size={15} />}{t('pv.save')}
                  </Button>
                  {conf && <Button variant="outline" disabled={busy} onClick={() => { void testProviderConn(provider) }}>
                    <Plug size={15} />{t('pv.test')}
                  </Button>}
                  {conf && <Button variant="outline" disabled={busy} onClick={() => { void discoverModels(provider) }}>
                    <RefreshCw size={15} />{t('pv.discover')}
                  </Button>}
                  {conf && <Button variant="outline" disabled={busy} onClick={() => { void removeProvider(provider) }}>
                    <Trash2 size={15} />{t('pv.remove')}
                  </Button>}
                </div>
              </div>}
            </Card>
          })}
        </div>}
  </div>
}
