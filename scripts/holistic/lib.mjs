// Shared by the holistic translation tools. Plain Node, no dependencies.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const here = path.dirname(fileURLToPath(import.meta.url))
export const webDir = path.resolve(here, '../../apps/web')
export const isPath = path.join(webDir, 'locales/holistic/is.json')

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** Nested or dotted-key object to a flat { 'a.b': value } object. */
export function flatten(obj, prefix = '') {
  return Object.entries(obj).reduce((out, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k
    const isTree = v !== null && typeof v === 'object' && !Array.isArray(v)
    return { ...out, ...(isTree ? flatten(v, key) : { [key]: v }) }
  }, {})
}

/** Flat dotted keys to a nested object with sorted keys. */
export function nest(flat) {
  const root = {}
  for (const key of Object.keys(flat).sort()) {
    const parts = key.split('.')
    const leaf = parts.pop()
    const node = parts.reduce((cur, part) => (cur[part] ??= {}), root)
    node[leaf] = flat[key]
  }
  return root
}

export const english = () => flatten(readJson(path.join(webDir, 'locales/en.json')))
export const icelandic = () => (existsSync(isPath) ? flatten(readJson(isPath)) : {})

export const TIERS = {
  T1: ['course', 'courses', 'activities', 'activity_session', 'trail', 'common', 'auth', 'errors',
    'error_catalog', 'validation', 'pagination', 'time', 'mobile_nav', 'modal', 'org', 'access',
    'media', 'banner', 'learner', 'rich_text', 'embed', 'background_tasks'],
  T2: ['user', 'account', 'notifications', 'search', 'certificate', 'assignments', 'notes',
    'emoji_picker', 'calendar', 'shortcuts', 'landing', 'mfa'],
  T3: ['communities'],
}

const section = (key) => key.split('.')[0]

/**
 * The customer-facing keys: what learner pages can render (the build's "core"
 * split) within the sections above. `time` is taken whole, although the split
 * files it under admin.
 */
export function customerKeys() {
  process.env.LEARNHOUSE_PUBLIC = 'true'
  const { splitEnLocale } = createRequire(import.meta.url)(path.join(webDir, 'scripts/split-en-locale.js'))
  const core = Object.keys(flatten(splitEnLocale({ webDir, write: false }).core))
  const time = Object.keys(english()).filter((k) => section(k) === 'time')
  const pool = [...new Set([...core, ...time, ...readLines('retired-keys.txt')])]
  const tiers = Object.fromEntries(Object.entries(TIERS).map(([tier, sections]) =>
    [tier, pool.filter((k) => sections.includes(section(k))).sort()]))
  const listed = new Set(Object.values(TIERS).flat())
  const unlisted = [...new Set(core.map(section))].filter((s) => !listed.has(s)).sort()
  return { tiers, unlisted }
}

export const writeJson = (file, data) => writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)

export function readLines(name) {
  const file = path.join(here, name)
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
}
