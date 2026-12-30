#!/usr/bin/env node
// Usage: is-to-text.mjs T1|T2|T3  — Icelandic strings of 3+ words, one per
// paragraph, for the Greynir grammar check.
import { mkdirSync, writeFileSync } from 'node:fs'
import { customerKeys, icelandic, writeJson } from './lib.mjs'

const tier = process.argv[2]
const keys = customerKeys().tiers[tier]
if (!keys) {
  console.error('usage: is-to-text.mjs T1|T2|T3')
  process.exit(2)
}
const is = icelandic()
const plain = (s) => s.replace(/\{\{count\}\}/g, '3').replace(/\{\{[^}]*\}\}/g, 'Anna')
  .replace(/<\/?[^>]+>/g, '').replace(/\s+/g, ' ').trim()
const rows = keys.filter((k) => k in is).map((k) => [k, plain(is[k])]).filter(([, s]) => s.split(' ').length >= 3)
mkdirSync('/tmp/lh-is', { recursive: true })
writeFileSync(`/tmp/lh-is/${tier}.txt`, rows.map(([, s]) => s).join('\n\n') + '\n')
// Each string sits on every other line, starting at line 1.
writeJson(`/tmp/lh-is/${tier}.map.json`, Object.fromEntries(rows.map(([k], i) => [i * 2 + 1, k])))
console.log(`${rows.length} strings written to /tmp/lh-is/${tier}.txt`)
