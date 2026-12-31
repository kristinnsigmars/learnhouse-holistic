import { afterEach, describe, expect, test } from 'bun:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import attribution from '../scripts/attribution.js'
import { COPYRIGHT, softwareNotice } from '../lib/copyright'

const { FILES, MOUNTS, checkAttribution, checksums, sourceChecksum, writeReport } = attribution
const webDir = path.join(import.meta.dir, '..')

const cleanups = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()()
})

// holistic: this fork removes the badge on purpose (the notices are on /legal).
// The lock stays as LearnHouse ships it, so builds report themselves modified.
const FORK_CHANGES = [
  'lib/branding.ts was changed',
  'public/lrn-text.svg was changed',
  'scripts/attribution-guard.js is missing',
  'app/layout.tsx no longer has attributionScript()',
  'components/Dashboard/Menus/SidebarFooter.tsx no longer has {COPYRIGHT}',
  'components/Footers/LegalFooters.tsx no longer has {COPYRIGHT}',
  'server-wrapper.js no longer has attribution.js',
]

// A copy of just the files the check looks at, made to pass it, so the check
// itself can still be tested.
function copyOfApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-attribution-'))
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const file of [...FILES, ...MOUNTS.map((m) => m.file), 'scripts/attribution.lock.json']) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    // A file this fork deleted gets a stand-in.
    if (fs.existsSync(path.join(webDir, file))) fs.copyFileSync(path.join(webDir, file), path.join(dir, file))
    else fs.writeFileSync(path.join(dir, file), '// stand-in\n')
  }
  for (const { file, contains } of MOUNTS) fs.appendFileSync(path.join(dir, file), `\n// ${contains}\n`)
  fs.writeFileSync(path.join(dir, 'scripts/attribution.lock.json'), JSON.stringify(checksums(dir)))
  return dir
}

describe('the badge checksums', () => {
  test('differ from the repository only where this fork means to', () => {
    expect(checkAttribution()).toEqual(FORK_CHANGES)
  })

  test('report a changed, a missing and an unmounted file', () => {
    const dir = copyOfApp()
    expect(checkAttribution(dir)).toEqual([])
    fs.appendFileSync(path.join(dir, 'components/Objects/Watermark.tsx'), '\n// changed\n')
    fs.rmSync(path.join(dir, 'lib/branding.ts'))
    const layout = path.join(dir, MOUNTS[0].file)
    fs.writeFileSync(layout, fs.readFileSync(layout, 'utf8').replaceAll(MOUNTS[0].contains, 'null'))
    expect(checkAttribution(dir)).toEqual([
      'components/Objects/Watermark.tsx was changed',
      'lib/branding.ts is missing',
      `${MOUNTS[0].file} no longer has ${MOUNTS[0].contains}`,
    ])
  })

  test('ignore Windows line endings', () => {
    const dir = copyOfApp()
    const file = path.join(dir, 'lib/branding.ts')
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\r?\n/g, '\r\n'))
    expect(checkAttribution(dir)).toEqual([])
  })

  test('the report counts the problems and tells one source from another', () => {
    const dir = copyOfApp()
    const shipped = writeReport(dir)
    expect(shipped).toEqual({ changed: 0, source: expect.stringMatching(/^[0-9a-f]{8}$/) })
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'public/attribution.json'), 'utf8'))).toEqual(shipped)
    // Any source file counts, not only the badge's.
    fs.writeFileSync(path.join(dir, 'lib/extra.ts'), 'export const x = 1\n')
    const extra = writeReport(dir)
    expect(extra.changed).toBe(0)
    expect(extra.source).not.toBe(shipped.source)
    // Enterprise code, tests and generated text don't.
    for (const folder of ['ee', 'tests', 'locales/generated']) {
      fs.mkdirSync(path.join(dir, folder), { recursive: true })
      fs.writeFileSync(path.join(dir, folder, 'a.ts'), 'export {}\n')
    }
    expect(sourceChecksum(dir)).toBe(extra.source)
    fs.rmSync(path.join(dir, 'lib/copyright.ts'))
    expect(writeReport(dir).changed).toBe(1)
  })

  test('one file with two problems counts once', () => {
    const dir = copyOfApp()
    fs.writeFileSync(path.join(dir, 'app/layout.tsx'), 'export default null\n')
    expect(checkAttribution(dir)).toHaveLength(2)
    expect(writeReport(dir).changed).toBe(1)
  })

  test('files that are already right are not written again, and a failed write is not fatal', () => {
    const dir = copyOfApp()
    writeReport(dir)
    const files = [path.join(dir, 'public', 'attribution.json')]
    const long = new Date('2020-01-01')
    files.forEach((file) => fs.utimesSync(file, long, long))
    writeReport(dir)
    files.forEach((file) => expect(fs.statSync(file).mtimeMs).toBe(long.getTime()))
    // Nothing can be written over a folder, on any system.
    files.forEach((file) => {
      fs.rmSync(file)
      fs.mkdirSync(file)
    })
    expect(() => writeReport(dir)).not.toThrow()
  })

  test('a missing lock file is a problem, not a crash', () => {
    const dir = copyOfApp()
    fs.rmSync(path.join(dir, 'scripts/attribution.lock.json'))
    expect(checkAttribution(dir)).toHaveLength(1)
  })
})

describe('the copyright notice', () => {
  test('covers the software, not what an organization publishes', () => {
    for (const mode of ['oss', 'saas', 'ee', undefined]) {
      expect(softwareNotice(mode)).toContain(`LearnHouse software ${COPYRIGHT} `)
      expect(softwareNotice(mode)).toContain('Page content belongs to its owner.')
    }
  })

  test('names AGPL-3.0 everywhere but in Enterprise builds', () => {
    expect(softwareNotice('oss')).toContain('AGPL-3.0')
    expect(softwareNotice('saas')).toContain('AGPL-3.0')
    expect(softwareNotice('ee')).not.toContain('AGPL')
  })
})
