import assert from 'node:assert/strict'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace(
    'exports.__test = {',
    'exports.__test = { readingOfChannel, rateLimitOf, creditReadingOf, rateLimitWaitText, kilo, DICT,',
  )

let bundle
const window = { __ModuleLoader__: { load: value => { bundle = value } } }
const react = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  Fragment: 'fragment',
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useMemo: factory => factory(),
  useRef: initial => ({ current: initial }),
  useCallback: fn => fn,
}

new Function('window', 'fetch', source)(window, async () => ({ ok: true, text: async () => '{}' }))
const { readingOfChannel, rateLimitOf, creditReadingOf, rateLimitWaitText, kilo, DICT } = bundle.factory(() => react).__test
const t = key => DICT.zh[key] ?? key

// 1. 多账号余额数值求和 / 单账号保持原值
const trae = [
  { accountId: 'trae-1', enabled: true, balance: { total: 4500 } },
  { accountId: 'trae-2', enabled: true, balance: { total: 4600 } },
]
assert.equal(readingOfChannel('trae', trae, t).text, '9.1K')
assert.equal(readingOfChannel('trae', trae.slice(0, 1), t).text, '4.5K')
assert.equal(kilo(1_500_000), '1.5M')

// 2. 禁用账号不计入合计
assert.equal(readingOfChannel('trae', [
  { accountId: 'a', enabled: true, balance: { total: 1000 } },
  { accountId: 'b', enabled: false, balance: { total: 9999 } },
], t).text, '1.0K')
assert.equal(readingOfChannel('trae', [
  { accountId: 'only-disabled', enabled: false, balance: { total: 500 } },
], t), null)

// 3. 缺余额的账号跳过，不误算为 0
assert.equal(readingOfChannel('trae', [
  { accountId: 'a', enabled: true, balance: { total: 3000 } },
  { accountId: 'b', enabled: true, balance: null },
  { accountId: 'c', enabled: true },
], t).text, '3.0K')
assert.equal(readingOfChannel('trae', [
  { accountId: 'a', enabled: true, balance: null },
], t), null)

// 4. quota 百分比类（Gemini）并列展示不相加，相同文本去重
assert.equal(readingOfChannel('gemini', [
  { accountId: 'g1', enabled: true, balance: { packages: [{ name: 'pro', remaining: 80 }] } },
  { accountId: 'g2', enabled: true, balance: { packages: [{ name: 'pro', remaining: 40 }] } },
  { accountId: 'g3', enabled: true, balance: { packages: [{ name: 'pro', remaining: 80 }] } },
], t).text, 'pro 80% · pro 40%')
assert.equal(creditReadingOf({ quota: true }, { packages: [] }), null)

// 5. 限流判定：全部启用账号对当前模型受限才提示，取最早解禁时刻
const now = Date.now()
const future = now + 3600_000
assert.equal(rateLimitOf([
  { accountId: 'a', enabled: true, modelRateLimits: { 'glm-5.3-flash': future } },
  { accountId: 'b', enabled: true, modelRateLimits: {} },
], 'glm-5.3-flash'), null)

const allLimited = rateLimitOf([
  { accountId: 'a', enabled: true, modelRateLimits: { 'glm-5.3-flash': future } },
  { accountId: 'b', enabled: true, modelRateLimits: { 'glm-5.3-flash': future + 5000 } },
], 'glm-5.3-flash')
assert.equal(allLimited?.level, 'limited')
assert.equal(allLimited?.resetAtMs, future)

// 6. 别的模型限流不误报 / 过期标记不算 / 禁用账号不参与
assert.equal(rateLimitOf([
  { accountId: 'a', enabled: true, modelRateLimits: { 'other-model': future } },
], 'glm-5.3-flash'), null)
assert.equal(rateLimitOf([
  { accountId: 'a', enabled: true, modelRateLimits: { 'glm-5.3-flash': now - 1000 } },
], 'glm-5.3-flash'), null)
assert.equal(rateLimitOf([
  { accountId: 'a', enabled: true, modelRateLimits: {} },
  { accountId: 'b', enabled: false, modelRateLimits: { 'glm-5.3-flash': future } },
], 'glm-5.3-flash'), null)
assert.equal(rateLimitWaitText(Date.now() + 25_000).endsWith('s'), true)
assert.equal(rateLimitWaitText(Date.now() + 10 * 60_000).endsWith('min'), true)
assert.equal(rateLimitWaitText(Date.now() + 3 * 3600_000).endsWith('h'), true)

// 7. Composer 徽章相关 i18n 键双语齐全且非空
for (const key of [
  'quota.chip.title',
  'quota.chip.noData',
  'quota.chip.rateLimited',
  'quota.panel.title',
  'quota.panel.following',
  'quota.panel.colAccount',
  'quota.panel.stale',
  'quota.panel.total',
  'quota.panel.refresh',
  'quota.panel.updated',
  'chan.claim.failed',
]) {
  assert.ok(typeof DICT.zh[key] === 'string' && DICT.zh[key].length > 0, `missing zh key: ${key}`)
  assert.ok(typeof DICT.en[key] === 'string' && DICT.en[key].length > 0, `missing en key: ${key}`)
}

console.log('composer-quota: OK (multi-account sum, rate-limit semantics, wait text, bilingual keys)')
