// holistic P3: the AGPL source link stays in the org footer.

import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

test('the org footer links to the source of this fork', () => {
  const layout = readFileSync(new URL('../app/orgs/[orgslug]/(withmenu)/layout.tsx', import.meta.url), 'utf8')
  expect(layout).toContain('href="https://github.com/kristinnsigmars/learnhouse-holistic"')
  expect(layout).toContain('AGPL-3.0')
  expect(layout).toContain('<Watermark chromeless={chromeless} />')
})
