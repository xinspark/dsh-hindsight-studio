#!/usr/bin/env node
// ============================================================================
// Manifest gate — the package declares what the Harness reads, and only that.
// ----------------------------------------------------------------------------
// Checks (no installed DSH required; when one is discoverable, check 7 also holds
// `engines.dsh` to the kernel it actually runs):
//   1. package.json: name, semver, exports the Client half / locales / icon,
//      `files` covers every runtime artifact, `dsh.bundle.patch` exists,
//      `dsh.client.platform` is `web`, `engines.dsh` caps at the minor version;
//   2. the patch inserts exactly one row whose module name equals the package
//      name (the Client half mounts by that equality);
//   3. the eight locales carry the same `meta.*` key set with non-empty text;
//   4. the icon is a valid SVG within the size limit and free of script/style/
//      image/text/animation elements;
//   5. the Host half imports no package (a `link:` install must not go inactive);
//   6. the Client half registers its two slots and builds the row key the Host reads;
//   7. `engines.dsh` admits the running kernel, and `verifiedAgainst` sits inside it.
//
// Usage: node tools/check-manifest.mjs   (included in `npm run check`)
// ============================================================================
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isBuiltin } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const errors = []
const notes = []
const fail = (message) => errors.push(message)
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const exists = (rel) => fs.existsSync(path.join(ROOT, rel))

const pkg = JSON.parse(read('package.json'))

// 1 — manifest
if (pkg.name !== 'dsh-hindsight-studio') fail(`package.json: name is ${pkg.name}`)
if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(pkg.version ?? '')) fail(`package.json: version ${pkg.version} is not semver`)
if (pkg.type !== 'module') fail('package.json: type must be module')
for (const subpath of ['.', './client', './cordis.patch.yml', './icon', './package.json', './locale/*.json']) {
  if (!pkg.exports?.[subpath]) fail(`package.json: exports["${subpath}"] is missing`)
}
const requiredFiles = ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'icon.svg',
  'README.md', 'README.en.md', 'CHANGELOG.md', 'LICENSE', 'tools/']
for (const entry of requiredFiles) {
  if (!(pkg.files ?? []).includes(entry)) fail(`package.json: files is missing "${entry}"`)
}
const patchRel = pkg.dsh?.bundle?.patch
if (!patchRel) fail('package.json: dsh.bundle.patch is missing')
else if (!exists(patchRel)) fail(`package.json: dsh.bundle.patch ${patchRel} does not exist`)
if (pkg.dsh?.client?.platform !== 'web') fail('package.json: dsh.client.platform must be "web"')
const engine = pkg.engines?.dsh
if (typeof engine !== 'string') fail('package.json: engines.dsh is missing')
else {
  const upper = /<\s*(\d+)\.(\d+)\.(\d+)-0\s*$/.exec(engine)
  if (upper === null) fail(`package.json: engines.dsh "${engine}" does not cap at a minor version`)
  else if (upper[3] !== '0' || upper[2] === '0') fail(`package.json: engines.dsh "${engine}" must end in .0-0 with a non-zero minor`)
  if (!/^>=/.test(engine)) fail(`package.json: engines.dsh "${engine}" needs a lower bound`)
  // The lower bound carries a claim about the host, not just about compatibility: a plugin route is
  // gated only from the release that has `WebRoute.auth`. Measured 2026-12-13 by pulling the
  // published packages: `@deepseek-ai/dsh-host-webserver` 0.2.3-alpha.1 through alpha.4 all ship
  // `WebAuthPolicy`, and 0.2.2-rc.3 has no such field at all. A floor below 0.2.3 would make the
  // plugin's own description — and the market entry written from it — false, so this is a gate.
  const lower = /^>=\s*(\d+)\.(\d+)\.(\d+)/.exec(engine)
  if (lower === null) fail(`package.json: engines.dsh "${engine}" needs a comparable lower bound`)
  else if (Number(lower[1]) === 0 && (Number(lower[2]) < 2 || (Number(lower[2]) === 2 && Number(lower[3]) < 3))) {
    fail(`package.json: engines.dsh "${engine}" admits a host with no route admission; the floor is 0.2.3-alpha.1`)
  }
}
for (const inject of pkg.dsh?.client?.inject ?? []) {
  if (!inject.startsWith('@deepseek-ai/')) fail(`package.json: dsh.client.inject entry ${inject} is not a Harness package`)
}

// 2 — patch
if (patchRel && exists(patchRel)) {
  const patch = read(patchRel)
  const ids = [...patch.matchAll(/^\s*-\s*id:\s*(\S+)\s*$/gm)].map((m) => m[1])
  if (ids.length !== 1) fail(`cordis.patch.yml: expected exactly one inserted row, found ${ids.length}`)
  if (ids[0] !== 'hindsight-studio') fail(`cordis.patch.yml: row id is ${ids[0]}`)
  // Anchored to the inserted row. Every `name:` in the file used to satisfy this, so a row naming
  // another package passed as long as ours appeared somewhere — a config value, or a comment.
  const row = /^\s*-\s*id:\s*\S+\s*\n\s+name:\s*["']?([^"'\s]+)/m.exec(patch)
  if (row === null) fail('cordis.patch.yml: the inserted row has no name: line under its id:')
  else if (row[1] !== pkg.name) fail(`cordis.patch.yml: the row names ${row[1]}, not ${pkg.name} (the Client half mounts by that equality)`)
}

// 3 — locales
const LANGS = ['zh', 'en', 'ja', 'de', 'es', 'fr', 'pt', 'ru']
const localeKeys = []
for (const lang of LANGS) {
  const rel = `locale/${lang}.json`
  if (!exists(rel)) { fail(`locale: ${rel} is missing`); continue }
  let parsed
  try { parsed = JSON.parse(read(rel)) } catch (error) { fail(`locale: ${rel} is not JSON (${error.message})`); continue }
  for (const field of ['title', 'description']) {
    const value = parsed.meta?.[field]
    if (typeof value !== 'string' || value.trim() === '') fail(`locale: ${rel} meta.${field} is empty`)
  }
  localeKeys.push([lang, Object.keys(parsed.meta ?? {}).sort().join(',')])
}
const distinct = new Set(localeKeys.map(([, keys]) => keys))
if (distinct.size > 1) fail(`locale: meta key sets differ across languages (${localeKeys.map(([l, k]) => `${l}:${k}`).join(' | ')})`)

// 4 — icon
if (!exists('icon.svg')) fail('icon.svg is missing')
else {
  const bytes = fs.statSync(path.join(ROOT, 'icon.svg')).size
  if (bytes > 256 * 1024) fail(`icon.svg is ${bytes} bytes, over the 256 KiB limit`)
  const svg = read('icon.svg')
  if (!/viewBox="0 0 36 36"/.test(svg)) fail('icon.svg: viewBox is not "0 0 36 36"')
  for (const forbidden of ['<script', '<style', '<image', '<foreignObject', '<text', '<animate', '<animateTransform']) {
    if (svg.includes(forbidden)) fail(`icon.svg: forbidden element ${forbidden}`)
  }
}

// 5 — Host half imports no package (Node builtins are allowed: they always resolve)
const host = read('index.js')
// Comments are stripped first: the file documents `import('…/index.js')` in a docstring and types a
// parameter with `import('cordis')`, and neither is a dependency. Then flatten, because `.` does not
// cross a newline — a wrapped `import { … } from 'pkg'` never matched — and cover the forms the old
// one-line pattern could not see: side-effect imports, `export … from` re-exports, dynamic `import()`.
// The import scan needs comments removed with **string literals intact**. Masking the strings first (the
// other scans below do that) replaces the quotes these patterns match on — the rule then matches nothing
// and can never fail. Whole-line `//` comments and block comments are the two forms this file uses.
const code = host
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/^\s*\/\/.*$/gm, ' ')
const flatHost = code.replace(/\r?\n/g, ' ')
const specifiers = [
  ...flatHost.matchAll(/\b(?:import|export)\b[\s\S]{0,300}?\bfrom\s*['"]([^'"]+)['"]/g),
  ...flatHost.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
  ...flatHost.matchAll(/\bimport\s+['"]([^'"]+)['"]/g),
]
for (const match of specifiers) {
  const spec = match[1]
  // Builtins resolve everywhere (bare `fs` as well as `node:fs`), and a relative or absolute specifier is
  // this package's own file — neither can make a `link:` install go inactive.
  if (spec.startsWith('node:') || isBuiltin(spec) || spec.startsWith('.') || spec.startsWith('/')) continue
  fail(`index.js imports "${spec}" — the Host half stays free of package imports so a link: install cannot go inactive`)
}

// 5b — every shipped JavaScript file parses under the package's own module type
//
// `node --check` only learned to parse ES modules in Node 22, while `engines.node` declares 18.17: on
// 18–21 both halves would be read as CommonJS and reported as "Cannot use import statement outside a
// module", turning `npm run check` red on a runtime the manifest claims to support. Below 22 this is
// reported as skipped, never as a parse verdict.
const parseSupported = Number(process.versions.node.split('.')[0]) >= 22
let parseSkipped = false
for (const file of ['index.js', 'client.js']) {
  if (!parseSupported) {
    parseSkipped = true
    continue
  }
  const args = ['--check', path.join(ROOT, file)]
  let check = spawnSync(process.execPath, args, { encoding: 'utf8' })
  if (check.error) {
    // Pipes are unavailable here, but a file is not a pipe: redirecting the streams keeps the parse
    // diagnostic instead of degrading to a bare exit code — this is the environment a maintainer is
    // most likely to be debugging in.
    const errPath = path.join(os.tmpdir(), `dsh-hs-parse-${process.pid}-${path.basename(file)}.err`)
    const outPath = `${errPath}.out`
    let outFd
    let errFd
    let retried
    let detail = ''
    try {
      outFd = fs.openSync(outPath, 'w')
      errFd = fs.openSync(errPath, 'w')
      retried = spawnSync(process.execPath, args, { stdio: ['ignore', outFd, errFd] })
      detail = `${fs.readFileSync(errPath, 'utf8')}${fs.readFileSync(outPath, 'utf8')}`.trim()
    } catch {
      // The same restricted sandbox that forbids pipes can forbid a temp file. Nothing about this file can
      // be verified here, and a green "valid" would be a lie — report it as skipped, like Node < 22.
      parseSkipped = true
      continue
    } finally {
      for (const fd of [outFd, errFd]) {
        try {
          if (fd !== undefined) fs.closeSync(fd)
        } catch {
          // Already closed by the child exiting; nothing to do.
        }
      }
      for (const leftover of [errPath, outPath]) {
        try {
          fs.rmSync(leftover, { force: true })
        } catch {
          // A temp file that will not delete is not a verdict about the package.
        }
      }
    }
    check = { ...retried, noPipes: true, detail }
  }
  if (check.error) fail(`${file}: could not run \`node --check\` (${check.error.code ?? check.error.message})`)
  else if (check.status !== 0) {
    const detail = check.noPipes ? String(check.detail ?? '') : (check.stderr || check.stdout || '').trim()
    fail(`${file} does not parse: ${detail.split('\n').slice(0, 3).join(' | ') || `node --check exited ${check.status}`}`)
  }
  // Two spawn shapes on purpose: the piped one yields the parse error text, but a sandbox that refuses
  // pipe creation fails it with EPERM before `node` even starts (measured inside a DSH tool session,
  // where `status` is null and both streams are undefined). A spawn that never ran is reported as such
  // — never as "does not parse".
}

// 6 — Client half declares the slots and the row key
const client = read('client.js')
if (!client.includes('window.__ModuleLoader__.load(')) fail('client.js: no window.__ModuleLoader__.load( call')
if (!client.includes(`id: '${pkg.name}'`)) fail(`client.js: module id is not the package name ${pkg.name}`)
for (const slot of ['plugins.row.config', 'plugins.detail.section']) {
  if (!client.includes(`'${slot}'`)) fail(`client.js: slot ${slot} is not registered`)
}
if (!client.includes("ROW_KEY = PKG + '#' + ROW_ID")) fail("client.js: row key is not built as `PKG + '#' + ROW_ID`")
if (!client.includes('subject.pkg.name !== PKG')) fail('client.js: the detail section does not filter by package name')
if (!client.includes("subject.kind === 'item'")) fail('client.js: the detail section does not exclude item subjects')
for (const lang of LANGS) {
  if (!client.includes(`'${lang}'`)) fail(`client.js: locale ${lang} is not registered`)
}
// 6b — a client half may require a Harness module only when it declares that module in
// `dsh.client.inject`; anything else is a dependency the loader will never provide, and the failure
// would only show up at render time. Using the Host's own controls needs one such require.
const declaredInject = pkg.dsh?.client?.inject ?? []
const requiredHarness = [...client.matchAll(/\brequire\(\s*['"](@deepseek-ai\/[^'"]+)['"]\s*\)/g)].map((m) => m[1])
for (const name of new Set(requiredHarness)) {
  if (!declaredInject.includes(name)) fail(`client.js requires ${name}, which is not declared in dsh.client.inject`)
}
if (!client.includes('--dsw-alias-')) fail('client.js: no theme token used, styles are not host-themed')

// 7 — the declared range must admit the kernel this machine actually runs.
// 0.9.0 shipped `>=0.2.3-alpha.1 <0.3.0-0`; the desktop shell then moved to kernel 0.3.0-rc.1 and the
// Host skipped the whole bundle at startup (`bundle.skipped` … `incompatible-version`) while every gate
// stayed green. The range is a claim about the host, and no gate read the host — so this one does, when
// an installation is discoverable. Absent installation (CI, a bare checkout) is a *notice*, never a red:
// a gate that fails on a missing input is a gate people switch off.
const versionOf = (value) => {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(value).trim())
  if (match === null) return null
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.'),
  }
}
// SemVer 11.4 precedence: a prerelease sorts below its release, numeric identifiers compare as numbers,
// alphanumeric ones bytewise, and a shorter identifier list sorts first.
const compareVersions = (left, right) => {
  for (let i = 0; i < 3; i += 1) if (left.core[i] !== right.core[i]) return left.core[i] < right.core[i] ? -1 : 1
  if (left.pre.length === 0 || right.pre.length === 0) {
    return left.pre.length === right.pre.length ? 0 : left.pre.length === 0 ? 1 : -1
  }
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i += 1) {
    const a = left.pre[i]
    const b = right.pre[i]
    if (a === undefined) return -1
    if (b === undefined) return 1
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
      if (Number(a) !== Number(b)) return Number(a) < Number(b) ? -1 : 1
      continue
    }
    if (a === b) continue
    if (/^\d+$/.test(a)) return -1
    if (/^\d+$/.test(b)) return 1
    return a < b ? -1 : 1
  }
  return 0
}
// `includePrerelease` is exactly why the plain comparison is the whole rule: the Host calls
// `semver.satisfies(version, range, { includePrerelease: true })`, so a prerelease endpoint admits
// prerelease candidates instead of only its own tuple. A range shaped differently returns null —
// "cannot judge", never "passes".
const admits = (range, version) => {
  const lower = /^>=\s*(\S+)/.exec(String(range))
  const upper = /<\s*(\S+)/.exec(String(range))
  if (lower === null || upper === null) return null
  const parsed = versionOf(version)
  const low = versionOf(lower[1])
  const high = versionOf(upper[1])
  if (parsed === null || low === null || high === null) return null
  return compareVersions(parsed, low) >= 0 && compareVersions(parsed, high) < 0
}
// A packed `desktop-runtime.json` can be read without Electron's patched `fs` straight from the asar
// header: [8-byte size pickle][header pickle: payload size, string length, JSON index]. File data
// begins at 8 + header pickle size, and each entry's offset is relative to that base.
const readPacked = (asarPath, inner) => {
  const fd = fs.openSync(asarPath, 'r')
  try {
    const head = Buffer.alloc(8)
    if (fs.readSync(fd, head, 0, 8, 0) < 8) return null
    const headerPickleSize = head.readUInt32LE(4)
    const header = Buffer.alloc(headerPickleSize)
    if (fs.readSync(fd, header, 0, headerPickleSize, 8) !== headerPickleSize) return null
    const jsonLength = header.readUInt32LE(4)
    const index = JSON.parse(header.subarray(8, 8 + jsonLength).toString('utf8'))
    let node = index
    for (const segment of inner.split('/')) {
      if (node?.files === undefined || node.files[segment] === undefined) return null
      node = node.files[segment]
    }
    if (node.unpacked === true || typeof node.offset !== 'string') return null
    const data = Buffer.alloc(Number(node.size))
    const from = 8 + headerPickleSize + Number(node.offset)
    if (data.length === 0 || fs.readSync(fd, data, 0, data.length, from) !== data.length) return null
    return data.toString('utf8')
  } finally {
    fs.closeSync(fd)
  }
}
const asarFrom = (candidate) => {
  if (typeof candidate !== 'string' || candidate.trim() === '') return null
  const base = path.basename(candidate)
  if (base === 'app.asar') return candidate
  if (base === 'resources') return path.join(candidate, 'app.asar')
  return path.join(candidate, 'resources', 'app.asar')
}
const installedKernel = () => {
  const localAppData = process.env.LOCALAPPDATA
  const programFiles = process.env.ProgramFiles
  const candidates = [
    asarFrom(process.env.DSH_INSTALL_DIR),
    asarFrom(process.env.DSH_APP_DIR),
    asarFrom(localAppData === undefined ? undefined : path.join(localAppData, 'Programs', 'DSH NEXT')),
    asarFrom(programFiles === undefined ? undefined : path.join(programFiles, 'DSH NEXT')),
  ].filter((candidate) => candidate !== null && fs.existsSync(candidate))
  for (const asar of candidates) {
    try {
      const runtime = JSON.parse(readPacked(asar, 'desktop-runtime.json'))
      const version = runtime?.release?.dshVersion ?? runtime?.dshVersion
      if (typeof version === 'string' && versionOf(version) !== null) return { asar, version }
    } catch {
      // A truncated or unreadable archive says nothing about our manifest: try the next candidate.
    }
  }
  return null
}
const installed = installedKernel()
if (installed === null) {
  notes.push('host kernel not checked: no DSH installation found (set DSH_INSTALL_DIR to enable check 7)')
} else {
  const verdict = admits(engine, installed.version)
  if (verdict === null) {
    fail(`package.json: engines.dsh "${engine}" cannot be judged against kernel ${installed.version}; the range must read ">=<lower> <upper>"`)
  } else if (verdict === false) {
    fail(`package.json: engines.dsh "${engine}" does not admit the installed kernel ${installed.version} (${installed.asar}) — the Host skips the whole bundle; widen the cap, or record the proven break in docs/reference/compatibility.md`)
  }
  const verified = pkg.dsh?.verifiedAgainst
  if (typeof verified !== 'string' || versionOf(verified) === null) fail('package.json: dsh.verifiedAgainst is missing or not a version')
  else if (admits(engine, verified) === false) fail(`package.json: dsh.verifiedAgainst "${verified}" is outside engines.dsh "${engine}"`)
}

if (errors.length > 0) {
  console.error(`check-manifest: ${errors.length} problem(s)`)
  for (const error of errors) console.error('  ' + error)
  process.exit(1)
}
console.log(`check-manifest: manifest, patch, locales, icon, Host and Client halves all valid${parseSkipped ? ' (syntax parse skipped: node --check needs 22+)' : ''}${installed === null ? '' : `; kernel ${installed.version} admitted`}`)
for (const note of notes) console.log(`check-manifest: ${note}`)
