#!/usr/bin/env node
// Usage: import-is.mjs <translation.json> [--dry-run]
// Validates a translation (dotted or nested keys) and merges it into is.json.
// Nothing is written if any string has an error.
import path from 'node:path'
import { customerKeys, english, flatten, icelandic, isPath, nest, readJson, readLines, writeJson } from './lib.mjs'
import { validate } from './rules.mjs'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
if (!file) {
  console.error('usage: import-is.mjs <translation.json> [--dry-run]')
  process.exit(2)
}
const incoming = flatten(readJson(path.resolve(file)))
const is = { ...icelandic(), ...incoming }
const { tiers } = customerKeys()
const { errors, warnings } = validate({
  is, en: english(), allowed: new Set(Object.values(tiers).flat()), sameAllowed: readLines('same-as-english.txt'),
})
warnings.forEach((w) => console.warn(`warning  ${w}`))
if (errors.length) {
  errors.forEach((e) => console.error(`error    ${e}`))
  console.error(`${errors.length} errors, nothing written`)
  process.exit(1)
}
if (!args.includes('--dry-run')) writeJson(isPath, nest(is))
const coverage = Object.entries(tiers).map(([t, keys]) => `${t} ${keys.filter((k) => k in is).length}/${keys.length}`)
console.log(`${Object.keys(incoming).length} imported, ${Object.keys(is).length} total (${coverage.join(', ')})`)
