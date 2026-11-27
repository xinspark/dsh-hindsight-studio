#!/usr/bin/env node
/**
 * The fifth gate: the lists this plugin keeps by hand must still describe the same fields.
 *
 * Everything here is a *cross-file* assertion, which is the class the other four gates cannot make:
 * `check-manifest` reads the patch row for its row id only, `check-service` imports the Host half but
 * never opens the patch file, and `check-client` sees neither. So a field could exist in the settings
 * schema, be missing from the factory defaults, and be unreachable from every screen without one gate
 * turning red — which is exactly what `embedding.batchSize` did.
 *
 * What has to agree with `Config`:
 *
 *   1. `cordis.patch.yml`'s `config:` tree — the factory values the settings form starts from
 *   2. `ROW_WRITABLE` — the keys `/hindsight/row-config` will rewrite
 *   3. `DRIFT_FIELDS` — page path → daemon field, used by both the status card and the settings page
 *
 * `EFFECTIVE_KEYS` is checked in one direction only: every `DRIFT_FIELDS` entry must name a field it
 * actually holds, or the comparison silently reads `undefined`. The reverse is deliberately not
 * required — the daemon knows fields the page must not offer (an embedding provider that is always
 * `openai`, reranking's `enabled`), and its group is called `llm` where the page calls it `model`.
 *
 * Run: node tools/check-consistency.mjs
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { Config } from '../index.js'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const errors = []
const fail = (message) => errors.push(message)
/** LF-normalised on purpose: the sources are CRLF and every slice below counts `\n`. */
const read = (name) => readFileSync(join(root, name), 'utf8').replace(/\r\n/g, '\n')

// --- 1. the schema, flattened -------------------------------------------------
const schemaLeaves = new Set()
const schemaGroups = new Set()

const walk = (node, prefix) => {
  const json = typeof node.toJSON === 'function' ? node.toJSON() : node
  if (json.type === 'object') {
    if (prefix !== '') schemaGroups.add(prefix.split('.')[0])
    for (const [key, child] of Object.entries(node.dict ?? {})) {
      walk(child, prefix === '' ? key : `${prefix}.${key}`)
    }
    return
  }
  // Both Host gates matter: a leaf without `meta.volatile` is filtered out by `volatileForm`, so it never
  // reaches a form — the same "field nobody can see" class this gate exists to catch.
  if (node.meta?.volatile !== true) fail(`${prefix}: leaf is not volatile, so the settings form will not project it`)
  schemaLeaves.add(prefix)
}

if (!('toJSON' in Config)) fail('Config has no toJSON, so settings cannot project a form at all')
if (Config.dict === undefined || Object.keys(Config.dict).length === 0) fail('Config declares no fields')
for (const [key, child] of Object.entries(Config.dict ?? {})) walk(child, key)
if (schemaLeaves.size === 0) fail('Config flattened to zero leaves')

// --- 2. the factory row -------------------------------------------------------
// Two levels only: `group:` at 8 spaces, `leaf: value` at 10. A shape this reader does not recognise is
// a hard failure rather than a silently empty comparison.
const patchLeaves = new Set()
const patchGroups = new Set()
let inConfig = false
let group

for (const line of read('cordis.patch.yml').split('\n')) {
  if (line.trim() === '' || line.trim().startsWith('#')) continue
  const match = /^(\s*)([A-Za-z0-9_.-]+):[ \t]*(.*)$/.exec(line)
  if (match === null) continue
  const indent = match[1].length
  if (indent === 6 && match[2] === 'config') { inConfig = true; continue }
  if (indent <= 6) { inConfig = false; group = undefined; continue }
  if (!inConfig) continue
  if (indent === 8) { group = match[2]; patchGroups.add(group); continue }
  if (indent === 10 && group !== undefined) patchLeaves.add(`${group}.${match[2]}`)
}

if (patchGroups.size === 0) fail('the patch row declares no config groups')

for (const path of [...schemaLeaves].filter((p) => !patchLeaves.has(p)).sort()) {
  fail(`Config declares "${path}" but the patch row has no default for it`)
}
for (const path of [...patchLeaves].filter((p) => !schemaLeaves.has(p)).sort()) {
  fail(`the patch row sets "${path}" but Config does not declare it`)
}
for (const name of [...schemaGroups].filter((g) => !patchGroups.has(g))) {
  fail(`Config group "${name}" is absent from the patch row`)
}
for (const name of [...patchGroups].filter((g) => !schemaGroups.has(g))) {
  fail(`the patch row has group "${name}" which Config does not declare`)
}

// --- 3. the hand-maintained tables -------------------------------------------
const host = read('index.js')

/** One `const NAME = { … }` block, sliced by brace depth on a comment/string-masked copy. */
const blockOf = (name) => {
  const start = host.indexOf(`const ${name} = {`)
  if (start < 0) {
    fail(`index.js no longer declares ${name}, so this gate cannot check it`)
    return ''
  }
  // Depth, not "the first line that is exactly `}`": a nested literal closing at column 0 (or a reformat
  // that indents the closing brace) used to truncate the slice silently. Masking strings and comments
  // first keeps a brace inside a value or an inline comment from doing the same.
  // Masking order matters: strings first, then comments. Doing comments first deleted the closing quote of
  // any string containing `//` (a URL), which shifted every later quote pair by one and made the brace
  // count start inside the wrong literal — the slice then covered a thousand lines and still reported green.
  const masked = host
    .replace(/'[^'\n]*'/g, (text) => ' '.repeat(text.length))
    .replace(/"[^"\n]*"/g, (text) => ' '.repeat(text.length))
    .replace(/`[^`]*`/g, (text) => ' '.repeat(text.length))
    .replace(/\/\*[\s\S]*?\*\//g, (text) => ' '.repeat(text.length))
    .replace(/\/\/.*$/gm, (text) => ' '.repeat(text.length))
  let depth = 0
  for (let i = masked.indexOf('{', start); i < masked.length; i += 1) {
    if (masked[i] === '{') depth += 1
    else if (masked[i] === '}') {
      depth -= 1
      if (depth === 0) return host.slice(start, i + 1)
    }
  }
  fail(`${name}: the literal never closes`)
  return ''
}

const rows = blockOf('ROW_WRITABLE')
const writable = [...rows.matchAll(/^\s{2}'([\w.]+)':/gm)].map((m) => m[1])
if (writable.length === 0) fail('ROW_WRITABLE parsed as an empty table — the literal shape changed')
for (const path of writable) {
  if (!schemaLeaves.has(path)) fail(`ROW_WRITABLE mentions "${path}", which Config does not declare`)
}

const drift = blockOf('DRIFT_FIELDS')
const driftPairs = [...drift.matchAll(/^\s{2}'([\w.]+)':\s*\[\s*'(\w+)',\s*'(\w+)'\s*\]/gm)]
  .map((m) => ({ path: m[1], group: m[2], field: m[3] }))
if (driftPairs.length === 0) fail('DRIFT_FIELDS parsed as an empty table — the literal shape changed')
for (const { path } of driftPairs) {
  if (!schemaLeaves.has(path)) fail(`DRIFT_FIELDS mentions "${path}", which Config does not declare`)
}

// --- 4. every drift path must be readable on the effective side ---------------
const effective = blockOf('EFFECTIVE_KEYS')
const effectiveKeys = new Set()
let currentGroup
for (const line of effective.split('\n')) {
  const open = /^\s{2}(\w+):\s*\{/.exec(line)
  if (open !== null) { currentGroup = open[1]; continue }
  const leaf = /^\s{4}(\w+):\s*'([A-Z0-9_]+)'/.exec(line)
  if (leaf === null || currentGroup === undefined) continue
  effectiveKeys.add(`${currentGroup}.${leaf[1]}`)
}
if (effectiveKeys.size === 0) fail('EFFECTIVE_KEYS parsed as an empty table — the literal shape changed')

/**
 * Fields `DRIFT_FIELDS` compares that `EFFECTIVE_KEYS` cannot name, because `effectiveConfig()` derives
 * them instead of reading an environment key. Each one carries the exact source text that proves the
 * derivation, so deleting it from that function turns this gate red rather than leaving a disagreement
 * on screen that no Apply can clear.
 */
const DERIVED_IN_EFFECTIVE = [
  { path: 'rerank.mode', evidence: 'mode: rerankModeOf(' },
]

const derived = []
for (const { path, group, field } of driftPairs) {
  if (effectiveKeys.has(`${group}.${field}`)) continue
  const known = DERIVED_IN_EFFECTIVE.find((entry) => entry.path === path)
  if (known !== undefined) {
    if (!host.includes(known.evidence)) {
      fail(`"${path}" is listed as derived in effectiveConfig, but "${known.evidence}" is gone from index.js`)
      continue
    }
    derived.push(path)
    continue
  }
  fail(`DRIFT_FIELDS maps "${path}" to ${group}.${field}, which EFFECTIVE_KEYS does not read and effectiveConfig does not derive`)
}

// --- 5. every code the Host can emit must exist in the Client dictionary ------
// `prereqLine` looks its key up from Host data, so no literal `t('pre.…')` exists for the older gates to
// see. That makes this pairing invisible to them: the Host could rename a code and the page would silently
// print the code itself (or the Host's Chinese fallback) forever.
const client = read('client.js')

/**
 * The source with comments removed and strings kept.
 *
 * The `pre.` scans below look for string literals, so they cannot reuse `blockOf`'s masking; scanning the raw
 * text instead let a code quoted in a comment become a mandatory dictionary key (and a renamed code hide
 * behind the old string still present in a comment).
 */
const stripComments = (text) => {
  let out = ''
  let index = 0
  let mode = 'code'
  while (index < text.length) {
    const char = text[index]
    const next = text[index + 1]
    if (mode === 'code') {
      if (char === '/' && next === '/') { mode = 'line'; index += 2; continue }
      if (char === '/' && next === '*') { mode = 'block'; index += 2; continue }
      if (char === "'") mode = 'single'
      else if (char === '"') mode = 'double'
      else if (char === '`') mode = 'template'
      out += char
      index += 1
      continue
    }
    if (mode === 'line') {
      if (char === '\n') { mode = 'code'; out += char }
      index += 1
      continue
    }
    if (mode === 'block') {
      if (char === '*' && next === '/') { mode = 'code'; index += 2; continue }
      if (char === '\n') out += char
      index += 1
      continue
    }
    out += char
    if (char === '\\') { out += text[index + 1] ?? ''; index += 2; continue }
    if ((mode === 'single' && char === "'") || (mode === 'double' && char === '"') || (mode === 'template' && char === '`')) mode = 'code'
    index += 1
  }
  return out
}
const hostCode = stripComments(host)
const clientCode = stripComments(client)
const emitted = new Set([...hostCode.matchAll(/'((?:pre)\.[\w.]+)'/g)].map((m) => m[1]))
if (emitted.size === 0) fail('index.js emits no prerequisite codes, so this check proves nothing')
for (const code of [...emitted].sort()) {
  if (!clientCode.includes(`'${code}':`)) fail(`index.js emits "${code}" but client.js has no copy for it`)
}
const defined = [...clientCode.matchAll(/'(pre\.[\w.]+)':/g)].map((m) => m[1])
for (const key of [...new Set(defined)].sort()) {
  if (!emitted.has(key)) fail(`client.js defines "${key}" but no Host row ever emits it`)
}

// --- 6. the documents state the same version the manifest does ----------------
// The status blocks in README and MAINTAINING are prose: no earlier gate reads them, so they said
// 0.8.58 and 0.4.0 while package.json said 0.8.70 and every gate stayed green. Only the blocks that
// *state* a version are compared — each README's status line and MAINTAINING's current-state section
// — and a block this reader cannot find is a failure, not a pass.
const pkgVersion = JSON.parse(read('package.json')).version
const statedVersion = (label, text) => {
  if (text === undefined) return fail(`${label}: the status block is gone (marker not found)`)
  // Every semantic version in the slice, not the first one: these blocks also name neighbouring
  // versions (a `verifiedAgainst`, a PostgreSQL or Node minimum), and picking the first hit let a stale
  // plugin version pass on the strength of someone else's number.
  const found = [...new Set([...text.matchAll(/\b\d+\.\d+\.\d+\b/g)].map((match) => match[0]))]
  if (found.length === 0) return fail(`${label}: no version in its status block — the wording moved`)
  if (found.length > 1) {
    return fail(`${label}: names several versions (${found.join(', ')}); the gate cannot tell which is the plugin's`)
  }
  if (found[0] !== pkgVersion) fail(`${label}: says ${found[0]}, package.json says ${pkgVersion}`)
}
const sliceFrom = (text, marker) => {
  // `readMaybe` returns undefined for a renamed document; dereferencing it here crashed the gate with a
  // TypeError instead of reporting the missing block.
  if (text === undefined) return undefined
  const at = text.indexOf(marker)
  return at === -1 ? undefined : text.slice(at, at + 400)
}
// A renamed or missing document is a `fail(...)` about the block, not an ENOENT that kills the gate.
const readMaybe = (name) => {
  try {
    return read(name)
  } catch {
    return undefined
  }
}
statedVersion('README.md', sliceFrom(readMaybe('README.md'), '状态：'))
statedVersion('README.en.md', sliceFrom(readMaybe('README.en.md'), 'Status:'))
statedVersion('MAINTAINING.md', sliceFrom(readMaybe('MAINTAINING.md'), '## 7. 当前状态'))

const patchText = read('cordis.patch.yml')

// --- 7. factory values that must agree with a code constant -------------------
// The lists above check *names* only, so the 9539-vs-9077 class of drift was invisible: the row shipped
// one port while `DEFAULT_API_PORT` (and the field's placeholder) said another, and every gate stayed
// green. These three values carry meaning in code, so they are pinned here.
const defaultPort = /\bconst DEFAULT_API_PORT = (\d+)/.exec(host)
if (defaultPort === null) fail('index.js no longer declares DEFAULT_API_PORT, so its factory value cannot be pinned')
else {
  const patchPort = /^\s{10}apiPort:\s*(\d+)/m.exec(patchText)
  if (patchPort === null) fail('cordis.patch.yml: service.apiPort has no numeric factory value')
  else if (patchPort[1] !== defaultPort[1]) fail(`cordis.patch.yml: service.apiPort is ${patchPort[1]}, DEFAULT_API_PORT is ${defaultPort[1]}`)
}
const numericSentinels = [
  ['uiPort', '0', 'the console port'],
  ['controlPort', '0', 'the control-center port'],
  ['batchSize', '0', 'the vendor-safe batch size'],
]
for (const [key, want, what] of numericSentinels) {
  const hit = new RegExp(`^\\s{10}${key}:\\s*(\\S+)`, 'm').exec(patchText)
  if (hit === null) fail(`cordis.patch.yml: ${key} has no factory value`)
  else if (hit[1] !== want) fail(`cordis.patch.yml: ${key} must ship ${want} (${what}), found ${hit[1]}`)
}

// --- 8. the spawn environment is scrubbed for every verb ---------------------
// `console|control start` calls `ensure_daemon_running()` internally, so every group can start the daemon;
// a `spec.group === 'daemon' ?` here would hand the other two the Host's `HINDSIGHT_API_*` values, which
// outrank the profile `.env` and silently undo every Apply. Source-level on purpose: the gate spawns nothing.
if (/spec\.group\s*===\s*'daemon'\s*\?/.test(hostCode)) {
  fail('serviceSpawn must pass daemonEnv() to every group — ui/control start the daemon too')
}
if (!/serviceSpawn[\s\S]{0,4000}?\.\.\.\(await daemonEnv\(\)\)/.test(hostCode)) {
  fail('serviceSpawn no longer builds its environment from daemonEnv()')
}

// --- report ------------------------------------------------------------------
if (errors.length > 0) {
  console.error(`check-consistency: ${errors.length} problem(s)`)
  for (const error of errors) console.error(`  ${error}`)
  process.exit(1)
}
console.log(
  `check-consistency: ${schemaLeaves.size} schema leaves, ${patchLeaves.size} patch defaults, `
  + `${writable.length} writable paths and ${driftPairs.length} drift fields all agree`
  + (derived.length === 0 ? '' : ` (${derived.join(', ')} derived)`)
  + `; ${emitted.size} Host codes all have copy`,
)
