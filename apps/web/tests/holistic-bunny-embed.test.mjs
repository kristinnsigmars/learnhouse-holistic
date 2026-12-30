// holistic P4: Bunny Stream players are trusted and get player permissions.

import { expect, test } from 'bun:test'
import { isBunnyEmbed } from '../lib/media/bunny.ts'
import { iframeSandboxFor } from '../lib/media/embedSanitize.ts'

test('both Bunny player hosts are recognised, look-alikes are not', () => {
  for (const host of ['player', 'iframe']) {
    const url = `https://${host}.mediadelivery.net/embed/1/abc`
    expect(isBunnyEmbed(url)).toBe(true)
    expect(iframeSandboxFor(url)).toContain('allow-same-origin')
  }
  for (const url of ['https://mediadelivery.net.evil.example/x', 'https://evilmediadelivery.net/x', 'not a url']) {
    expect(isBunnyEmbed(url)).toBe(false)
    expect(iframeSandboxFor(url)).not.toContain('allow-same-origin')
  }
})
