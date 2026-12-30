#!/usr/bin/env node
// Usage: check-is.mjs [--tiers T1,T2]  — guard for is.json. With --tiers every
// key of those tiers must be present. Exit 1 on any finding.
import { customerKeys, english, icelandic, readLines } from './lib.mjs'
import { validate } from './rules.mjs'

const flag = process.argv.indexOf('--tiers')
const wanted = flag > -1 ? String(process.argv[flag + 1]).split(',') : []
const { tiers } = customerKeys()
if (wanted.some((t) => !tiers[t])) {
  console.error('usage: check-is.mjs [--tiers T1,T2,T3]')
  process.exit(2)
}
const is = icelandic()
const { errors, warnings } = validate({
  is,
  en: english(),
  allowed: new Set(Object.values(tiers).flat()),
  required: wanted.flatMap((t) => tiers[t]),
  sameAllowed: readLines('same-as-english.txt'),
})
const findings = [...errors, ...warnings]
findings.forEach((f) => console.error(f))
console.log(findings.length ? `${findings.length} findings` : `is.json ok (${Object.keys(is).length} strings)`)
process.exit(findings.length ? 1 : 0)
