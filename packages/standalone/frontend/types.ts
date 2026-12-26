export type Page = 'overview' | 'models' | 'usage' | 'channels' | 'providers' | 'routing' | 'eac' | 'settings' | 'connection'
export type Lang = 'zh' | 'en'
export interface Model {
  id: string
  name: string
  channel: string
  routable: boolean
  hiddenByUser?: boolean
  hiddenByGroup?: boolean
  vision?: boolean
  reasoning?: boolean
  contextWindow?: number
  maxOutput?: number
  availability?: string
  ttftMs?: number | null
}
export interface ModelTestResult { ok: boolean; text: string; latencyMs: number }
export interface ServiceSettings {
  enabled: boolean
  exposeRegionModels: boolean
  hiddenModelIds: string[]
  hideFreeModels: boolean
  hideEacModels: boolean
  streamRecovery: boolean
  standaloneProbe: boolean
  probeIntervalMinutes: number
  defaultMaxTokens: number
}
export interface ProviderRegistryItem {
  id: string
  name: string
  category: string
  authKind: string
  credentialUrl: string
  baseUrl: string
  baseUrlOverrideEnv: string
  format: string
  website: string
  notes: string
  local: boolean
  modelCount: number
  models: { id: string; name: string; contextWindow: number | null; vision: boolean; reasoning: boolean }[]
}
export interface ProviderConfiguredItem {
  enabled: boolean
  hasKey: boolean
  keyHint: string
  baseUrl: string
  models: string[]
  discovered: string[]
  addedAt: number
  lastTest: { at: number; ok: boolean; status: number; message: string } | null
}
export interface AggregateConfigured {
  enabled: boolean
  providers: Record<string, ProviderConfiguredItem>
}
export interface ComboItem {
  id?: string
  name: string
  models: string[]
  strategy?: 'fallback' | 'round-robin'
  stickyLimit?: number
  enabled?: boolean
}
export interface ComboUsableItem {
  id: string
  name: string
  models: string[]
  contextWindow: number
  maxOutput: number
  vision: boolean
}
export interface ComboListResponse {
  combos: ComboItem[]
  models: { id: string; name: string; channel: string; vision: boolean; contextWindow?: number; maxOutput?: number }[]
  usable: ComboUsableItem[]
  strategies: string[]
}
export interface TokenSaverState {
  enabled: boolean
  rtk: boolean
  prompts: { caveman: string; ponytail: string }
  cavemanLevels: string[]
  ponytailLevels: string[]
  savings?: { bytesBefore: number; bytesAfter: number; saved: number; blocks: number; calls: number; promptCalls?: number }
}
export interface LocalOptimizeState {
  enabled: boolean
  quota: boolean
  prefix: boolean
  title: boolean
  suggestion: boolean
  filepath: boolean
}
export interface Summary {
  version: string
  baseUrl: string
  dataDir: string
  networkMode: string
  automaticRefresh: boolean
  catalogSyncedAt: number
  settings: ServiceSettings
  aggregate?: AggregateConfigured
  combos?: { list: ComboItem[]; usable: ComboUsableItem[] }
  tokenSaver?: TokenSaverState
  localOptimize?: LocalOptimizeState
  channels: { state: string; error?: string }
  eacAuth?: { local?: boolean; authorized?: boolean; login?: string }
  catalog: Model[]
}
export interface Stats {
  requests: number
  requestFailures: number
  requestFailuresEstimated?: boolean
  logicalEstimated?: boolean
  turns: number
  failedTurns: number
  recoveredTurns: number
  days: { day: string; total: number }[]
  grand: { input: number; output: number; reasoning: number }
  models: UsageModel[]
  samples: { model?: string; ok?: boolean; error?: string; at?: number; ms?: number }[]
}
export interface UsageModel {
  model: string
  name: string
  calls: number
  turns: number
  input: number
  output: number
  reasoning: number
  failed: number
  failedTurns: number
  recoveredTurns: number
  avgTtftMs?: number | null
  tps?: number | null
}
export interface Snapshot { summary: Summary; stats: Stats }
export interface Host {
  navigate(page: Page): void
  refresh(): Promise<void>
  copy(value: string): Promise<void>
  getApiKey(): Promise<string>
  rotateKey(): Promise<string>
  logout(): Promise<void>
  error(error: Error): void
  testModel(model: string, signal: AbortSignal): Promise<ModelTestResult>
  refreshModels(probe: boolean, signal: AbortSignal): Promise<void>
  saveSettings(settings: Partial<ServiceSettings>): Promise<ServiceSettings>
  request<T = any>(path: string, body?: unknown, timeoutMs?: number, signal?: AbortSignal): Promise<T>
}
