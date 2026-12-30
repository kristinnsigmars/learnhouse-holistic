// holistic P1: learners get a forced, bundled Icelandic instance with English
// fallback; the studio gets an English clone of it.

import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { getI18n } from 'react-i18next'

import i18n, { SUPPORTED_LANGUAGES, adminI18n, changeLanguage } from '../lib/i18n'

// locales/holistic/is.json is filled by scripts/holistic/import-is.mjs and may still be empty,
// so the test supplies its own Icelandic string under a key of its own.
const KEY = 'common.save'
i18n.addResourceBundle('is', 'common', { common: { save: 'Vista' } }, true, true)

describe('Icelandic interface', () => {
  test('the language is Icelandic and only Icelandic', () => {
    expect(i18n.language).toBe('is')
    expect(SUPPORTED_LANGUAGES).toEqual(['is'])
    expect(i18n.t(KEY)).toBe('Vista')
  })

  test('the studio clone stays English', () => {
    expect(adminI18n.language).toBe('en')
    expect(adminI18n.t(KEY)).toBe('Save')
  })

  test("react-i18next's global instance is the learner one", () => {
    expect(getI18n()).toBe(i18n)
  })

  test('a key is.json lacks shows its English text', () => {
    const key = 'common.cancel'
    const en = JSON.parse(readFileSync(new URL('../locales/en.json', import.meta.url), 'utf8'))
    i18n.removeResourceBundle('is', 'common')
    expect(i18n.t(key)).toBe(en.common.cancel)
    expect(i18n.t('definitely.not.a.key', 'Fallback')).toBe('Fallback')
  })

  test('plural keys fall back to English forms', () => {
    i18n.addResourceBundle('en', 'common', { holistic_test: { item_one: '{{count}} item', item_other: '{{count}} items' } }, true, true)
    expect(i18n.t('holistic_test.item', { count: 1 })).toBe('1 item')
    expect(i18n.t('holistic_test.item', { count: 3 })).toBe('3 items')
    expect(i18n.t('holistic_test.item', { count: 21 })).toContain('21 item')
  })

  test('changing the language does nothing', async () => {
    await changeLanguage('fr')
    expect(i18n.language).toBe('is')
  })

  test('the document is marked Icelandic before and after hydration', () => {
    const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')
    expect(read('app/layout.tsx')).toContain('lang="is"')
    expect(read('public/dir-init.js')).toContain("var code = 'is';")
  })
})
