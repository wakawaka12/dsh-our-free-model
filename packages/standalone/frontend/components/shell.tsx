import { Activity, Boxes, Cable, ChevronRight, Handshake, Languages, LayoutDashboard, Layers, LogOut, Moon, Network, Settings2, ShieldCheck, Sun, Waypoints } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import brandMark from '../../../../icon.svg?inline'
import { useLang } from '../i18n.mjs'
import { Badge, Button } from './ui'
import type { Host, Page, Summary } from '../types'

const navigation = [
  { labelKey: 'app.navGroupWorkspace', items: [
    { id: 'overview', nameKey: 'page.overview', icon: LayoutDashboard },
    { id: 'models', nameKey: 'page.models', icon: Boxes },
    { id: 'usage', nameKey: 'page.usage', icon: Activity },
  ] },
  { labelKey: 'app.navGroupChannels', items: [
    { id: 'channels', nameKey: 'page.channels', icon: Network },
    { id: 'providers', nameKey: 'page.providers', icon: Layers },
    { id: 'routing', nameKey: 'page.routing', icon: Waypoints },
    { id: 'eac', nameKey: 'page.eac', icon: Handshake },
    { id: 'connection', nameKey: 'page.connection', icon: Cable },
  ] },
  { labelKey: 'app.navGroupManage', items: [{ id: 'settings', nameKey: 'page.settings', icon: Settings2 }] },
] as const

type Origin = { x: number; y: number }

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const apply = (next: 'light' | 'dark') => {
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('ofm-theme', next) } catch { /* 存储不可用时仅本次会话生效 */ }
    setTheme(next)
  }
  const toggle = (origin?: Origin) => {
    const next = theme === 'dark' ? 'light' : 'dark'
    if (!origin || typeof document.startViewTransition !== 'function'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(next); return }
    const root = document.documentElement
    const radius = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y))
    root.style.setProperty('--theme-reveal-x', `${origin.x}px`)
    root.style.setProperty('--theme-reveal-y', `${origin.y}px`)
    root.style.setProperty('--theme-reveal-r', `${radius}px`)
    root.classList.add('theme-transitioning')
    const transition = document.startViewTransition(() => { flushSync(() => apply(next)) })
    const finish = () => {
      root.classList.remove('theme-transitioning')
      root.style.removeProperty('--theme-reveal-x')
      root.style.removeProperty('--theme-reveal-y')
      root.style.removeProperty('--theme-reveal-r')
    }
    transition.finished.then(finish, finish)
  }
  return { theme, toggle }
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const { t } = useLang()
  const label = theme === 'dark' ? t('app.themeToLight') : t('app.themeToDark')
  return <Button variant="ghost" className="theme-toggle" aria-label={label} title={theme === 'dark' ? t('app.themeLight') : t('app.themeDark')}
    onClick={event => { const rect = event.currentTarget.getBoundingClientRect(); toggle({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }) }}>
    <span className="theme-toggle-track" data-theme={theme}>
      <span className="theme-toggle-icon theme-toggle-sun" aria-hidden="true"><Sun size={16} /></span>
      <span className="theme-toggle-icon theme-toggle-moon" aria-hidden="true"><Moon size={16} /></span>
    </span>
  </Button>
}

export function LangToggle() {
  const { lang, setLang, t } = useLang()
  return <Button variant="ghost" aria-label={t('app.langToggle')} title={t('app.langToggle')}
    onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}>
    <Languages size={15} />
    <span style={{ fontSize: '11px', marginLeft: '2px' }}>{t('app.langLabel')}</span>
  </Button>
}

export const pageNames: Record<Page, string> = {
  overview: 'page.overview', models: 'page.models', usage: 'page.usage', channels: 'page.channels',
  providers: 'page.providers', routing: 'page.routing',
  eac: 'page.eac', settings: 'page.settings', connection: 'page.connection',
}

export function Sidebar({ page, summary, host }: { page: Page; summary?: Summary; host: Host }) {
  const { t } = useLang()
  return <>
    <a className="console-brand" href="/" aria-label={t('app.homeAria')}>
      <img className="console-mark" src={brandMark} alt="" width={34} height={36} />
      <span>Our Free Model<small>{t('app.brandSub')}</small></span>
    </a>
    <div className="workspace-switch"><span className="workspace-avatar"><ShieldCheck size={17} /></span>
      <span>{t('app.workspace')}<small>{t('app.workspaceSub')}</small></span><Badge>{t('app.localBadge')}</Badge>
    </div>
    <nav className="console-nav" aria-label={t('app.navAria')}>{navigation.map(group => <div className="nav-group" key={group.labelKey}>
      <span className="nav-group-label">{t(group.labelKey)}</span>
      {group.items.map(item => <button key={item.id} className={`console-nav-item ${page === item.id ? 'selected' : ''}`}
        aria-current={page === item.id ? 'page' : undefined} onClick={() => host.navigate(item.id)}>
        <span className="console-nav-indicator" aria-hidden="true" />
        <item.icon size={18} strokeWidth={1.7} /><span>{t(item.nameKey)}</span>
        {item.id === 'models' && <span className="count-badge">{summary?.catalog.length ?? '—'}</span>}
      </button>)}
    </div>)}</nav>
    <div className="sidebar-support"><ShieldCheck size={17} /><div><strong>{t('app.storageTitle')}</strong><p>{t('app.storageDesc')}</p></div></div>
    <div className="console-sidebar-footer"><div><span className="status-dot" />{t('app.online')}<small>v{summary?.version ?? '—'}</small></div>
      <LangToggle /><ThemeToggle /><Button variant="ghost" aria-label={t('app.logout')} title={t('app.logout')} onClick={() => { void host.logout().catch(host.error) }}><LogOut size={16} /></Button></div>
  </>
}
export function Topbar({ page, summary }: { page: Page; summary?: Summary }) {
  const { t } = useLang()
  return <><div className="console-breadcrumb"><span>{t('app.breadcrumbRoot')}</span><ChevronRight size={14} /><strong key={page} className="console-breadcrumb-current">{t(pageNames[page])}</strong></div>
    <div className="console-topbar-status"><span className="status-dot" /><span>{summary?.settings.enabled === false ? t('app.paused') : t('app.localStatus')}</span><span className="topbar-divider" /><span>LOCAL</span></div></>
}
