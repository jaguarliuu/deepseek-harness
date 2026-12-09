import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { DESKTOP_RUNTIME_PATCHES } from '../scripts/runtime-patch-policy.ts'

const require = createRequire(import.meta.url)
const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it.each(['index.js', 'cli.js'])('detects absent and incomplete ASAR engines through %s', async (entry) => {
  const root = mkdtempSync(join(tmpdir(), 'office-asar-probe-'))
  roots.push(root)
  const kit = dirname(createRequire(new URL('../../desktop-host/package.json', import.meta.url))
    .resolve('@deepseek-ai/libreoffice-kit/package.json'))
  const lib = join(root, 'lib')
  mkdirSync(lib)
  for (const file of ['index.js', 'cli.js']) writeFileSync(join(lib, file), readFileSync(join(kit, 'lib', file)))
  const policy = DESKTOP_RUNTIME_PATCHES['@deepseek-ai/libreoffice-kit@0.1.5']!
  if (policy.scope !== 'runtime-only') throw new Error('Expected Desktop Office patch')
  execFileSync('git', ['apply', join(process.cwd(), policy.path)], { cwd: root })
  const source = readFileSync(join(lib, entry), 'utf8')
  // Exercise the dependency's package-presence probe with Electron's real ASAR filesystem.
  const probe = source.match(/function installedPackageExists\(name\) \{[\s\S]*?\n\}/u)?.[0]
  if (probe === undefined) throw new Error('Office package-presence probe is missing')
  const input = join(root, 'input')
  const modules = join(input, 'node_modules')
  mkdirSync(join(modules, 'incomplete-engine'), { recursive: true })
  writeFileSync(join(modules, 'incomplete-engine', 'marker'), '')
  writeFileSync(join(input, 'probe.cjs'), `
const { lstatSync } = require('node:fs');
const { join } = require('node:path');
${probe}
console.log(JSON.stringify([installedPackageExists('missing-engine'), installedPackageExists('incomplete-engine')]));
`)
  const asar = createRequire(require.resolve('app-builder-lib/package.json'))('@electron/asar') as {
    createPackage(source: string, destination: string): Promise<void>
  }
  const archive = join(root, 'app.asar')
  await asar.createPackage(input, archive)
  const electron: unknown = require('electron')
  if (typeof electron !== 'string') throw new Error('Electron executable is missing')
  const output = execFileSync(electron, [join(archive, 'probe.cjs')], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 20_000,
  })
  expect(JSON.parse(output.trim())).toEqual([false, true])
})
