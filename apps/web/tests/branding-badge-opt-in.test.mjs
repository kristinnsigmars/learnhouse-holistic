// holistic: no badge on any plan or edition; the legal notices live on /legal.
// Which plans upstream requires it on is still tested below.

import { describe, expect, test } from 'bun:test'

const { brandsEmbeddedPages, isBrandingRequired, showLearnHouseBranding } = await import('../lib/branding.ts')

const optedIn = { config: { config: { customization: { general: { watermark: true, watermark_opt_in: true } } } } }

describe('the badge', () => {
  test('never shows, whatever the plan, edition or org setting', () => {
    for (const plan of ['oss', 'free', 'standard', 'pro', 'business', 'enterprise']) {
      for (const mode of ['oss', 'saas', 'ee']) {
        expect(showLearnHouseBranding(optedIn, plan, mode)).toBe(false)
        expect(showLearnHouseBranding({}, plan, mode)).toBe(false)
      }
      expect(brandsEmbeddedPages(plan)).toBe(false)
    }
  })

  test('isBrandingRequired is unchanged', () => {
    expect(['free', 'oss'].every(isBrandingRequired)).toBe(true)
    expect(['standard', 'pro', 'business', 'enterprise'].some(isBrandingRequired)).toBe(false)
  })
})
