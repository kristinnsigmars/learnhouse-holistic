#!/usr/bin/env node
// Writes customer-keys.json: the dotted keys to translate, by tier.
import path from 'node:path'
import { customerKeys, here, writeJson } from './lib.mjs'

const { tiers, unlisted } = customerKeys()
writeJson(path.join(here, 'customer-keys.json'), tiers)
for (const [tier, keys] of Object.entries(tiers)) {
  const counts = keys.reduce((c, k) => ({ ...c, [k.split('.')[0]]: (c[k.split('.')[0]] ?? 0) + 1 }), {})
  console.log(`${tier}: ${keys.length}`, JSON.stringify(counts))
}
console.log(`learner-reachable sections in no tier: ${unlisted.join(', ')}`)
