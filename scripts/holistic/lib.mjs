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

// Learner-screen keys in sections that are otherwise studio or optional
// features, listed one by one so the rest of those sections stays out.
const LEARNER_EXTRAS = [
  'library.open',
  'library.untitled',
  'library.copy_link',
  'library.link_copied',
  'library.link_copy_error',
  'library.no_access',
  'payments.paid_lesson',
  'payments.free_preview',
  'roles.custom_role',
  'roles.role_admin',
  'roles.role_admin_desc',
  'roles.role_maintainer',
  'roles.role_maintainer_desc',
  'roles.role_instructor',
  'roles.role_instructor_desc',
  'roles.role_user',
  'roles.role_user_desc',
  'dashboard.nav.top_navigation',
  'editor.blocks.image_block.viewer_title',
  'editor.blocks.image_block.expand_image',
  'editor.blocks.image_block.download_image',
  'editor.blocks.video_block.player_title',
  'editor.blocks.video_block.expand_video',
  'editor.blocks.pdf_block.no_pdf',
  'editor.blocks.pdf_block.document_title',
  'editor.blocks.pdf_block.expand_pdf',
  'editor.blocks.pdf_block.download_pdf',
  'editor.blocks.web_preview_block.website_preview',
  'editor.blocks.web_preview_block.embedded_preview',
  'editor.blocks.web_preview_block.visit_site',
  'editor.blocks.web_preview_block.preview_alt',
  'editor.blocks_v2.collapse',
  'editor.blocks_v2.expand',
  'editor.blocks_v2.image_linked',
  'editor.blocks_v2.toggle_untitled',
  'editor.blocks_v2.transcript',
  'paths.progress_short',
  'paths.course_count_one',
  'paths.course_count_other',
  'paths.part_of_paths',
  'play_activity.needs_enterprise',
  'play_activity.learner.unavailable',
  'play_activity.learner.status_pending',
  'play_activity.learner.status_pending_short',
  'play_activity.learner.missing_title',
  'play_activity.learner.unavailable_body',
  'play_activity.learner.unavailable_done',
  'groups.menu.title',
  'groups.menu.member_of',
  'groups.menu.manages',
  'groups.menu.all',
  'contributions.course.title',
  'contributions.course.names_more_one',
  'contributions.course.names_more_other',
  'contributions.course.edits_one',
  'contributions.course.edits_other',
]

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
  tiers.T1 = [...new Set([...tiers.T1, ...LEARNER_EXTRAS])].sort()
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
