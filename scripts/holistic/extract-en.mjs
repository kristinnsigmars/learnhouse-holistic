#!/usr/bin/env node
// Usage: extract-en.mjs T1|T2|T3 [out.json]  — English strings for a translator.
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { customerKeys, english, writeJson } from './lib.mjs'

const [tier, out = `/tmp/lh-is/${tier}-en.json`] = process.argv.slice(2)
const keys = customerKeys().tiers[tier]
if (!keys) {
  console.error('usage: extract-en.mjs T1|T2|T3 [out.json]')
  process.exit(2)
}
const en = english()
mkdirSync(path.dirname(out), { recursive: true })
writeJson(out, Object.fromEntries(keys.map((k) => [k, en[k]])))
console.log(`${keys.length} strings written to ${out}`)
