// holistic P2: learners never see LearnHouse's own login, sign-up, forgotten
// password or account-security pages when HOLISTIC_LOGIN_REDIRECT_URL is set.

import { afterEach, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { decideRoute } from '../lib/routing/decideRoute.ts'

const LOGIN_URL = 'https://holistic.example/minar-sidur/innskraning/'
const LOGIN_URL_PROD = 'https://holistic.is/minar-sidur/innskraning/'
const instance = {
  tenancy: 'single', mode: 'oss', default_org_slug: 'holistic', multi_org_enabled: false,
  frontend_domain: 'school.test', top_domain: 'school.test',
}
const deps = {
  resolveTenant: async () => ({ slug: 'holistic', source: 'default' }),
  hostIsCustomDomain: async () => false,
  isAdminSubdomain: async () => false,
  threadRedirect: async () => null,
  landingDecision: async () => null,
}

function decide(path, { session = false } = {}) {
  const url = new URL(path, 'https://school.test')
  return decideRoute(
    {
      url: url.toString(),
      pathname: url.pathname,
      search: url.search,
      searchParams: url.searchParams,
      protocol: url.protocol,
      host: url.host,
      cookie: (name) => (session && name === 'LH_session' ? '1' : undefined),
    },
    instance,
    deps,
  )
}

afterEach(() => {
  delete process.env.HOLISTIC_LOGIN_REDIRECT_URL
})

describe('with the redirect configured', () => {
  for (const path of ['/login', '/signup', '/forgot']) {
    test(`${path} without a session goes to the members login`, async () => {
      process.env.HOLISTIC_LOGIN_REDIRECT_URL = LOGIN_URL
      expect(await decide(path)).toEqual({ kind: 'redirect', url: LOGIN_URL, status: 307 })
    })
  }

  for (const path of ['/login?staff=1', '/login?mfa_token=abc', '/reset?token=t', '/verify-email']) {
    test(`${path} keeps LearnHouse's page`, async () => {
      process.env.HOLISTIC_LOGIN_REDIRECT_URL = LOGIN_URL
      expect((await decide(path)).kind).toBe('rewrite')
    })
  }

  test('account security goes to the profile, except for staff', async () => {
    process.env.HOLISTIC_LOGIN_REDIRECT_URL = LOGIN_URL
    expect(await decide('/account/security', { session: true })).toEqual({
      kind: 'redirect', url: 'https://school.test/account/profile', status: 307,
    })
    expect((await decide('/account/security?staff=1', { session: true })).kind).toBe('rewrite')
  })
})

test('without the variable, login is served as before', async () => {
  expect((await decide('/login')).kind).toBe('rewrite')
  expect((await decide('/account/security', { session: true })).kind).toBe('rewrite')
})

describe('sign-up is gone', () => {
  const paths = [
    '/signup', '/signup/', '/Signup', '/signup?staff=1', '/signup?invite=tok', '/signup?inviteCode=X1',
    '/auth/signup', '/auth/signup?staff=1', '/orgs/holistic/signup',
  ]

  test('every sign-up address goes to the members login, with or without a session', async () => {
    for (const path of paths) {
      for (const session of [false, true]) {
        expect([path, await decide(path, { session })]).toEqual([path, { kind: 'redirect', url: LOGIN_URL_PROD, status: 307 }])
      }
    }
  })

  test('staff still get the password and two-step pages', async () => {
    process.env.HOLISTIC_LOGIN_REDIRECT_URL = LOGIN_URL
    for (const path of ['/login?staff=1', '/login?mfa_token=abc']) {
      expect((await decide(path)).kind).toBe('rewrite')
    }
  })

  test('the classroom shows no sign-up link or Google button', () => {
    const files = [
      'app/auth/login/login.tsx',
      'components/Security/HeaderProfileBox.tsx',
      'components/Objects/Menus/OrgMenu.tsx',
      'components/Objects/Menus/MobileNav.tsx',
      'components/Objects/Courses/CourseActions/CoursesActions.tsx',
      'components/Objects/Banners/OrgJoinBanner.tsx',
    ]
    for (const file of files) {
      const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
      expect([file, src.match(/['"`]\/signup|auth\.sign_up|signupHref|sign_in_with_google|GoogleMark/)]).toEqual([file, null])
    }
  })
})
