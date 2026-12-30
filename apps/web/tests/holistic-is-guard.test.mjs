// holistic P6: whatever is in is.json must be safe to ship (real customer keys,
// same placeholders, complete plurals). Missing keys are fine: they show English.

import { describe, expect, test } from 'bun:test'
import { customerKeys, english, flatten, icelandic, nest } from '../../../scripts/holistic/lib.mjs'
import { validate } from '../../../scripts/holistic/rules.mjs'

const { tiers } = customerKeys()
const allowed = new Set(Object.values(tiers).flat())

test('the shipped is.json has no errors', () => {
  expect(validate({ is: icelandic(), en: english(), allowed }).errors).toEqual([])
})

test('the tiers are the size the plan expects', () => {
  expect(tiers.T1.length).toBeGreaterThan(1500)
  expect(tiers.T2.length).toBeGreaterThan(700)
  expect(tiers.T3.length).toBeGreaterThan(150)
})

describe('rules', () => {
  const en = {
    'a.hello': 'Hi {{name}}', 'a.n_one': '1 item', 'a.n_other': '{{count}} items',
    'a.same': 'PDF', 'studio.x': 'Publish',
  }
  const keys = new Set(['a.hello', 'a.n_one', 'a.n_other', 'a.same'])
  const run = (is, extra) => validate({ is, en, allowed: keys, ...extra })

  test('a correct translation passes, with {{count}} added to the singular', () => {
    const is = { 'a.hello': 'Hæ {{name}}', 'a.n_one': '{{count}} atriði', 'a.n_other': '{{count}} atriði' }
    expect(run(is)).toEqual({ errors: [], warnings: [] })
  })

  test('unknown keys, studio keys, lost placeholders and half plurals are errors', () => {
    const { errors } = run({ 'a.nope': 'x', 'studio.x': 'Birta', 'a.hello': 'Hæ', 'a.n_one': 'eitt atriði' })
    expect(errors).toHaveLength(4)
  })

  test('required keys must be present; untranslated text is a warning', () => {
    const result = run({ 'a.same': 'PDF' }, { required: ['a.hello'] })
    expect(result.errors).toEqual(['a.hello: missing'])
    expect(result.warnings).toEqual(['a.same: same as English'])
  })

  test('nest and flatten are inverses, with sorted keys', () => {
    const nested = nest({ 'b.c': '2', a: '1' })
    expect(Object.keys(nested)).toEqual(['a', 'b'])
    expect(flatten(nested)).toEqual({ a: '1', 'b.c': '2' })
  })
})
