// holistic: legal notices and the AGPL source link sit on the public /legal
// page, linked from the org footer; the interface carries no other LearnHouse brand.

import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { decideRoute } from '../lib/routing/decideRoute.ts'
import { brandsEmbeddedPages, showLearnHouseBranding } from '../lib/branding.ts'
import i18n, { adminI18n } from '../lib/i18n.ts'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the org footer links to the legal page', () => {
  const layout = read('app/orgs/[orgslug]/(withmenu)/layout.tsx')
  expect(layout).toContain('href="/legal"')
  expect(layout).toContain('Frumkóði og leyfi')
})

test('the legal page carries the notices and the source of this fork', () => {
  const page = read('app/legal/page.tsx')
  for (const text of [
    'Copyright (c) 2022-present LearnHouse, Inc.',
    'GNU Affero General Public License',
    'https://www.gnu.org/licenses/agpl-3.0.html',
    'engin ábyrgð',
    'https://github.com/kristinnsigmars/learnhouse-holistic',
  ]) {
    expect(page).toContain(text)
  }
})

test('/legal needs no session and no organization', async () => {
  const url = new URL('https://school.test/legal')
  const never = async () => {
    throw new Error('not needed')
  }
  const decision = await decideRoute(
    { url: url.toString(), pathname: '/legal', search: '', searchParams: url.searchParams, protocol: 'https:', host: url.host, cookie: () => undefined },
    { tenancy: 'single', mode: 'oss', license_locked: true },
    { resolveTenant: never, hostIsCustomDomain: never, isAdminSubdomain: never, threadRedirect: never, landingDecision: never },
  )
  expect(decision).toEqual({ kind: 'rewrite', url: url.toString() })
})

test('no plan or edition shows the badge, and its guard script is not loaded', () => {
  for (const plan of ['oss', 'free', 'enterprise']) {
    expect(showLearnHouseBranding({}, plan)).toBe(false)
    expect(brandsEmbeddedPages(plan)).toBe(false)
  }
  for (const file of ['app/layout.tsx', 'lib/headScripts.ts']) {
    expect(read(file)).not.toContain('attributionScript')
  }
})

test('no badge guard is written, served or loaded', () => {
  for (const file of ['scripts/attribution-guard.js', 'public/attribution.js']) {
    expect(existsSync(new URL(`../${file}`, import.meta.url))).toBe(false)
  }
  expect(read('server-wrapper.js')).not.toContain('attribution')
  expect(read('next.config.js')).not.toContain('writeGuard')
})

test('translated strings name the product Holistic', () => {
  for (const t of [i18n.getFixedT('is', 'common'), adminI18n.getFixedT('en', 'common')]) {
    expect(t('auth.image_title_login')).toContain('Holistic')
    expect(t('auth.image_title_login')).not.toContain('LearnHouse')
  }
  expect(i18n.t('no.such.key', { defaultValue: 'Open LearnHouse' })).toBe('Open Holistic')
})
