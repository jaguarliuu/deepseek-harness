import { Packager } from 'app-builder-lib'
import { AppInfo } from 'app-builder-lib/out/appInfo.js'
import { FileMatcher } from 'app-builder-lib/out/fileMatcher.js'
import { execFileSync } from 'node:child_process'
import { chmodSync, statSync, realpathSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { prepareDesktopCli } from '../scripts/prepare-cli.ts'
import { loadDesktopPackageEnvironment, validateDesktopPackageEnvironment } from '../scripts/desktop-package-environment.mjs'

it('isolates a Linux deb test package from release settings and updates', () => {
  const env = { DSH_DESKTOP_APP_ID: 'com.example.linux-test', DSH_DESKTOP_UNSIGNED: '1' }
  const config = createElectronBuilderConfig(env, 'linux', 'x64')
  expect(config.linux).toMatchObject({ executableName: 'zhiwei-xiaoc', target: ['deb'] })
  expect(config.deb).toMatchObject({ packageName: 'zhiwei-xiaoc' })
  expect(config.productName).toBe('zhiwei-xiaoc')
  expect(config.extraMetadata).not.toHaveProperty('productName')
  expect(config.linux.desktop.entry.Name).toBe('智维小 C')
  const packager = new Packager({ projectDir: process.cwd() })
  Object.defineProperties(packager, {
    config: { value: config },
    metadata: { value: { name: '@deepseek-ai/dsh-desktop', version: '0.2.2-rc.1', ...config.extraMetadata } },
  })
  expect(new AppInfo(packager, undefined).sanitizedProductName).toBe('zhiwei-xiaoc')
  expect(config.publish).toBeNull()
  expect(config.extraMetadata).not.toHaveProperty('dshMandatoryUpdatePolicy')
  expect(config.directories.output).toContain('unsigned-artifacts')
  expect(() => createElectronBuilderConfig({ ...env, DSH_DESKTOP_UNSIGNED: '0' }, 'linux', 'x64')).toThrow(/unsigned test mode/u)
  expect(() => loadDesktopPackageEnvironment('linux', env)).toThrow(/without a release preset/u)
  expect(() => { validateDesktopPackageEnvironment(env, { platform: 'linux', arch: 'x64' }, { unsigned: true }) }).not.toThrow()
  expect(() => { validateDesktopPackageEnvironment(env, { platform: 'linux', arch: 'x64' }) }).toThrow(/unsigned test mode/u)
})

it.skipIf(process.platform === 'win32')('launches the bundled Linux CLI through its sibling application executable', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-linux-cli-')))
  try {
    const cli = join(root, 'resources', 'runtime', 'cli')
    prepareDesktopCli(cli, 'linux')
    const executable = join(root, 'zhiwei-xiaoc')
    writeFileSync(executable, '#!/bin/sh\nprintf "%s\\n" "$ELECTRON_RUN_AS_NODE" "$@"\n')
    chmodSync(executable, 0o755)
    const output = execFileSync(join(cli, 'bin', 'dsh'), ['--help'], { encoding: 'utf8' }).trim().split('\n')
    expect(output).toEqual(['1', '--expose-internals', join(root, 'resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'), '--help'])
    expect(readFileSync(join(cli, 'bin', 'dsh'), 'utf8')).not.toContain('/MacOS/')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('excludes foreign selection-hook prebuilds from the Linux x64 application', () => {
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1', DSH_DESKTOP_APP_ID: 'com.example.linux-test' }, 'linux', 'x64')
  const root = process.cwd()
  const patterns = config.files.filter((entry): entry is string => typeof entry === 'string' && entry.startsWith('!node_modules/selection-hook/'))
  const filter = new FileMatcher(root, root, value => value, ['**/*', ...patterns]).createFilter()
  const stat = statSync(import.meta.filename)
  expect(filter(join(root, 'node_modules/selection-hook/build/Release/selection-hook.node'), stat)).toBe(true)
  for (const platform of ['linux-x64', 'linux-arm64', 'darwin-arm64', 'win32-x64']) {
    expect(filter(join(root, 'node_modules/selection-hook/prebuilds', platform, 'selection-hook.node'), stat)).toBe(false)
  }
})
