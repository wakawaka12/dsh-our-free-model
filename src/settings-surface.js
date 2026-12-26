/**
 * Shared settings surface for aggregate providers, fallback combos, token saver,
 * and local optimization switches.
 *
 * Reused by both the DSH plugin host (`index.js`) and the standalone service
 * (`packages/standalone/management.mjs`) so validation, key masking, and catalog
 * refresh semantics stay identical across both products.
 */
import { fetchProviderModels, testProvider } from './aggregate.js'
import { buildComboCatalog, isComboEntry, normalizeCombos } from './combos.js'
import { getProvider, listProviders } from './providers/index.js'
import { saverConfig } from './token-saver/index.js'
import { CAVEMAN_LEVELS, PONYTAIL_LEVELS } from './token-saver/prompts.js'
import { OPTIMIZATIONS } from './local-optimize.js'
import { buildStats } from './core/stats.js'

export const OPTIMIZATION_KINDS = OPTIMIZATIONS

function defaultError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode })
}

export function publicTokenSaver(section) {
  const config = saverConfig({ tokenSaver: section })
  return {
    enabled: config.enabled,
    rtk: config.rtk,
    prompts: { caveman: config.caveman, ponytail: config.ponytail },
    cavemanLevels: CAVEMAN_LEVELS,
    ponytailLevels: PONYTAIL_LEVELS,
  }
}

export function publicAggregate(section) {
  const providers = section?.providers ?? {}
  const out = {}
  for (const [id, value] of Object.entries(providers)) {
    if (value === null || typeof value !== 'object') continue
    const key = typeof value.apiKey === 'string' ? value.apiKey : ''
    out[id] = {
      enabled: value.enabled !== false,
      hasKey: key !== '',
      keyHint: key === '' ? '' : `…${key.slice(-4)}`,
      baseUrl: typeof value.baseUrl === 'string' ? value.baseUrl : '',
      models: Array.isArray(value.models) ? value.models : [],
      discovered: Array.isArray(value.discovered) ? value.discovered : [],
      addedAt: Number.isFinite(value.addedAt) ? value.addedAt : 0,
      lastTest: value.lastTest ?? null,
    }
  }
  return { enabled: section?.enabled !== false, providers: out }
}

export function publicProviderRegistry() {
  return listProviders().map(provider => ({
    id: provider.id,
    name: provider.name,
    category: provider.category,
    authKind: provider.auth?.kind ?? 'apiKey',
    credentialUrl: provider.auth?.url ?? '',
    baseUrl: provider.baseUrl ?? '',
    baseUrlOverrideEnv: provider.baseUrlOverrideEnv ?? '',
    format: provider.format,
    website: provider.website ?? '',
    notes: provider.notes ?? '',
    local: provider.local === true,
    modelCount: Array.isArray(provider.models) ? provider.models.length : 0,
    models: (Array.isArray(provider.models) ? provider.models : []).map(model => ({
      id: model.id,
      name: model.name ?? model.id,
      contextWindow: model.contextWindow ?? null,
      vision: model.vision === true,
      reasoning: model.reasoning === true,
    })),
  }))
}

export function publicLocalOptimize(section) {
  const config = section ?? {}
  const out = { enabled: config.enabled !== false }
  for (const kind of OPTIMIZATION_KINDS) out[kind] = config[kind] !== false
  return out
}

export function optimizeConfig(section) {
  const publicView = publicLocalOptimize(section)
  return publicView.enabled === true ? publicView : null
}

export function publicCombo(entry) {
  return {
    id: entry.id,
    name: entry.name,
    models: entry.combo,
    contextWindow: entry.contextWindow,
    maxOutput: entry.maxOutput,
    vision: entry.vision === true,
  }
}

export function createSettingsSurface({
  settings,
  stats,
  state,
  syncAggregateCatalog,
  makeError = defaultError,
}) {
  const persist = patch => {
    const previous = settings.get()
    settings.update(patch)
    settings.flush()
    if (settings.writeFailed) {
      settings.value = previous
      throw makeError(500, 'could not persist settings')
    }
  }

  return {
    providers: {
      registry: publicProviderRegistry,
      configured: () => publicAggregate(settings.get().aggregate),
      save: async patch => {
        if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
          throw makeError(400, 'the request body must be a JSON object')
        }
        const id = String(patch.providerId ?? '').trim()
        const provider = getProvider(id)
        if (provider === null) throw makeError(400, `unknown provider "${id}"`)
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        const previous = providers[id] ?? {}
        const next = {
          ...previous,
          addedAt: Number.isFinite(previous.addedAt) && previous.addedAt > 0 ? previous.addedAt : Date.now(),
        }
        if (patch.enabled !== undefined) next.enabled = patch.enabled === true
        // Absent field preserves stored key; empty string clears it explicitly.
        if (typeof patch.apiKey === 'string') next.apiKey = patch.apiKey.trim().slice(0, 512)
        if (typeof patch.baseUrl === 'string') {
          const url = patch.baseUrl.trim()
          if (url !== '' && !/^https?:\/\//i.test(url)) throw makeError(400, 'baseUrl must be an http(s) URL')
          next.baseUrl = url.slice(0, 512)
        }
        if (Array.isArray(patch.models)) {
          next.models = patch.models
            .map(value => String(value ?? '').trim())
            .filter(value => value !== '')
            .slice(0, 300)
        }
        providers[id] = next
        persist({ aggregate: { ...section, providers } })
        syncAggregateCatalog()
        return publicAggregate(settings.get().aggregate)
      },
      remove: async id => {
        const key = String(id ?? '').trim()
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        delete providers[key]
        persist({ aggregate: { ...section, providers } })
        syncAggregateCatalog()
        return publicAggregate(settings.get().aggregate)
      },
      test: async id => {
        const providerId = String(id ?? '').trim()
        if (getProvider(providerId) === null) throw makeError(400, `unknown provider "${providerId}"`)
        const result = await testProvider(settings.get().aggregate ?? {}, providerId)
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        if (providers[providerId] !== undefined) {
          providers[providerId] = {
            ...providers[providerId],
            lastTest: {
              at: Date.now(),
              ok: result.ok === true,
              status: result.status ?? 0,
              message: String(result.message ?? '').slice(0, 300),
            },
          }
          persist({ aggregate: { ...section, providers } })
        }
        return result
      },
      discover: async id => {
        const providerId = String(id ?? '').trim()
        if (getProvider(providerId) === null) throw makeError(400, `unknown provider "${providerId}"`)
        const ids = await fetchProviderModels(settings.get().aggregate ?? {}, providerId)
        if (ids === null) return { models: null, note: 'this provider declares no model listing' }
        const section = settings.get().aggregate ?? {}
        const providers = { ...(section.providers ?? {}) }
        if (providers[providerId] !== undefined) {
          providers[providerId] = { ...providers[providerId], discovered: ids.slice(0, 300) }
          persist({ aggregate: { ...section, providers } })
          syncAggregateCatalog()
        }
        return { models: ids }
      },
    },
    combos: {
      list: () => ({
        combos: normalizeCombos(settings.get().combos),
        models: state().catalog.map(entry => ({
          id: entry.id,
          name: entry.name,
          channel: entry.channel ?? 'free',
          vision: entry.vision === true,
          contextWindow: entry.contextWindow,
          maxOutput: entry.maxOutput,
        })),
        usable: state().catalog.filter(isComboEntry).map(publicCombo),
        strategies: ['fallback', 'round-robin'],
      }),
      preview: patch => {
        if (patch === null || typeof patch !== 'object' || !Array.isArray(patch.models)
          || patch.models.length > 1000 || patch.models.some(id => typeof id !== 'string' || id.length > 300)) {
          throw makeError(400, 'models must be an array of model ids')
        }
        const entries = buildComboCatalog(normalizeCombos([{ name: 'preview', models: patch.models }]), state().catalog)
        return { capacity: entries.length ? publicCombo(entries[0]) : null }
      },
      save: async patch => {
        if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
          throw makeError(400, 'the request body must be a JSON object')
        }
        const rows = normalizeCombos(patch.combos)
        persist({ combos: rows })
        const catalog = syncAggregateCatalog()
        return { combos: rows, usable: catalog.filter(isComboEntry).map(publicCombo) }
      },
    },
    tokenSaver: {
      get: () => ({
        ...publicTokenSaver(settings.get().tokenSaver),
        savings: buildStats(stats.get(), state().catalog).savings,
      }),
      set: async patch => {
        if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
          throw makeError(400, 'the request body must be a JSON object')
        }
        const current = settings.get().tokenSaver ?? {}
        const prompts = { ...(current.prompts ?? {}) }
        if (patch.prompts !== null && typeof patch.prompts === 'object') {
          if (patch.prompts.caveman !== undefined) {
            const level = String(patch.prompts.caveman)
            if (!CAVEMAN_LEVELS.includes(level)) throw makeError(400, `caveman level must be one of ${CAVEMAN_LEVELS.join(', ')}`)
            prompts.caveman = level
          }
          if (patch.prompts.ponytail !== undefined) {
            const level = String(patch.prompts.ponytail)
            if (!PONYTAIL_LEVELS.includes(level)) throw makeError(400, `ponytail level must be one of ${PONYTAIL_LEVELS.join(', ')}`)
            prompts.ponytail = level
          }
        }
        persist({
          tokenSaver: {
            ...current,
            prompts,
            ...patch.enabled === undefined ? {} : { enabled: patch.enabled === true },
            ...patch.rtk === undefined ? {} : { rtk: patch.rtk === true },
          },
        })
        return publicTokenSaver(settings.get().tokenSaver)
      },
    },
    localOptimize: {
      get: () => publicLocalOptimize(settings.get().localOptimize),
      set: async patch => {
        if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
          throw makeError(400, 'the request body must be a JSON object')
        }
        const current = settings.get().localOptimize ?? {}
        const next = { ...current }
        if (patch.enabled !== undefined) next.enabled = patch.enabled === true
        for (const kind of OPTIMIZATION_KINDS) {
          if (patch[kind] !== undefined) next[kind] = patch[kind] === true
        }
        persist({ localOptimize: next })
        return publicLocalOptimize(settings.get().localOptimize)
      },
    },
  }
}
