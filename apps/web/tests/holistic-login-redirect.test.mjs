// holistic P2: learners never see LearnHouse's own login, sign-up, forgotten
// password or account-security pages when HOLISTIC_LOGIN_REDIRECT_URL is set.

import { afterEach, describe, expect, test } from 'bun:test'
import { decideRoute } from '../lib/routing/decideRoute.ts'

const LOGIN_URL = 'https://holistic.example/minar-sidur/innskraning/'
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
