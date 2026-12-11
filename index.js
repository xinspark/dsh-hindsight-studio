/**
 * Host half of dsh-hindsight-studio.
 *
 * Two routes under one prefix:
 *   GET /hindsight/status      → the four-layer snapshot the status card renders (M1 data plane)
 *   ANY /hindsight/daemon/<p>  → reverse proxy to the local Hindsight daemon (the daemon sends no
 *                                CORS headers, so the browser must talk to it same-origin)
 *
 * `node:` builtins only. The rule this plugin keeps is **no upstream package imports**, so a
 * `link:` installation cannot leave the Host half inactive for lack of a parent-directory
 * dependency; Node builtins always resolve.
 */
import { existsSync, statfsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { delimiter, dirname } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { connect } from 'node:net'

export const name = 'dsh-hindsight-studio'

/** Declared soft: a profile without a Web carrier must still load this plugin. */
export const inject = []

/**
 * The row's configuration.
 *
 * The host only projects a form for a Config that looks like a schemastery schema, and only for
 * fields marked volatile:
 *
 *   const schema = entry.fiber?.runtime?.Config        // dsh-settings/src/index.ts
 *   if (!('toJSON' in schema)) return []               // 1st gate: schemastery shape
 *   const form = volatileForm(schema)                  // 2nd gate: needs meta.volatile
 *   if (form === undefined) return []                  //   → no namespace, no props.form
 *
 * Both gates are measured facts (docs/testing.md, "Config 实验"). This object carries the minimal
 * schemastery surface — `type` / `dict` / `meta.volatile` / `toJSON()` — without importing
 * `@deepseek-ai/schemastery`, so the Host half stays free of package imports and a `link:` install
 * cannot go inactive. `~standard` stays for validation; M2 replaces the placeholder field with the
 * real five groups.
 */
/**
 * One leaf and one group of the configuration schema.
 *
 * `dsh-settings` only projects a form for a Config that looks like a schemastery schema
 * (`'toJSON' in schema`) and only for nodes that are volatile; it also calls `toJSON()` on
 * **children**, so every node carries its own.
 *
 * The field names are the labels on the page on purpose: this is the technical half of the console
 * (M5 localizes it), and a field whose name is `model.reasoningEffort` needs no translation.
 */
const leaf = (type, json = { type }) => ({
  type,
  meta: { volatile: true },
  toJSON() {
    return json
  },
})

const node = (dict) => ({
  type: 'object',
  meta: {},
  dict,
  toJSON() {
    return {
      type: 'object',
      properties: Object.fromEntries(Object.entries(dict).map(([key, child]) => [key, child.toJSON()])),
    }
  },
})

export const Config = Object.assign(
  node({
    storage: node({ root: leaf('string') }),
    model: node({
      preset: leaf('string'),
      provider: leaf('string'),
      baseUrl: leaf('string'),
      model: leaf('string'),
      reasoningEffort: leaf('string'),
      strictSchema: leaf('boolean'),
      jsonMode: leaf('boolean'),
    }),
    embedding: node({ baseUrl: leaf('string'), model: leaf('string'), batchSize: leaf('number') }),
    rerank: node({ mode: leaf('string'), baseUrl: leaf('string'), model: leaf('string') }),
    // Where the upstream memory plugin should record to. `local` is the default and means this
    // machine's daemon; `cloud` and `custom` exist because "use the cloud" is a legitimate choice this
    // page must not silently reverse.
    plugin: node({ target: leaf('string'), url: leaf('string') }),
    service: node({
      autoStart: leaf('boolean'),
      profile: leaf('string'),
      apiPort: leaf('number'),
      // The console and the control center take `--port` on the command line; empty means the CLI's own
      // default (daemon + 10000 and 7878). They live beside `apiPort` because all three are the ports
      // this plugin can actually set.
      uiPort: leaf('number'),
      controlPort: leaf('number'),
      embedVersion: leaf('string'),
    }),
  }),
  {
    '~standard': {
      version: 1,
      vendor: 'dsh-hindsight-studio',
      validate(value) {
        return { value: value !== null && typeof value === 'object' ? value : {} }
      },
    },
  },
)

export const ROUTE_PREFIX = '/hindsight'

/** The official memory plugin this console belongs to. */
const OFFICIAL = '@vectorize-io/hindsight-coding-agents'
const DEFAULT_API_PORT = 9077
/**
 * The daemon profile this plugin manages when nothing else says otherwise.
 *
 * It is the plugin's own name, not the official plugin's `coding-agent`, because that is what the
 * `.env` hint on the page promises and what a person would look for under `~/.hindsight/profiles/`.
 */
const DEFAULT_PROFILE = 'dsh-hindsight'
/**
 * Embedding batch size written to the `.env` when the page leaves it empty.
 *
 * Vendors cap inputs per request and an oversized batch fails the whole call with 400 (measured:
 * `batch size is invalid, it should not be larger than 20`). 20 is Bailian's ceiling and OpenAI
 * accepts it too, so it is the default that cannot be wrong; a 100-only endpoint can raise it.
 */
const DEFAULT_BATCH_SIZE = 20
const PROBE_TIMEOUT_MS = 1500
const LOG_FRESH_MS = 5 * 60 * 1000

const homeDir = () => process.env.USERPROFILE ?? process.env.HOME ?? ''

/**
 * The running profile's directory.
 *
 * The Host passes it as one of its own arguments (`… lib/host.js <asar> <profileDir> <runtime>`).
 * `DSH_PROFILE_DIR` is only a fallback: a Host started from a shell that already has that variable
 * inherits the *caller's* profile, so a session in another instance would make this plugin inspect
 * the wrong profile (observed: the official plugin read as "not installed").
 */
function profileDir() {
  for (const argument of [...process.argv].reverse()) {
    if (typeof argument === 'string' && /[\\/]profiles[\\/][^\\/]+$/.test(argument)) return argument
  }
  return process.env.DSH_PROFILE_DIR
}

async function readText(file) {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return undefined
  }
}

async function readJson(file) {
  const text = await readText(file)
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function portOf(value) {
  if (typeof value !== 'string' || value === '') return undefined
  try {
    const url = new URL(value)
    if (url.port !== '') return Number(url.port)
    return url.protocol === 'https:' ? 443 : 80
  } catch {
    return undefined
  }
}

function envPort(name) {
  const raw = process.env[name]
  if (raw === undefined || raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

/** One HTTP probe that never throws: a refused connection is a result, not an exception. */
async function probe(url) {
  const started = Date.now()
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    })
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      body = undefined
    }
    return { state: response.ok ? 'ok' : 'down', status: response.status, ms: Date.now() - started, body }
  } catch (error) {
    return { state: 'down', ms: Date.now() - started, error: String(error?.message ?? error) }
  }
}

/** ① Plugin layer: is the official plugin installed *and* mounted? Services can be green while this is false. */
async function pluginLayer() {
  const dir = profileDir()
  if (dir === undefined) return { state: 'unknown', note: 'profile-dir-unavailable' }
  const manifest = await readJson(`${dir}/package.json`)
  const declared = manifest?.dependencies?.[OFFICIAL] ?? manifest?.devDependencies?.[OFFICIAL]
  const installedManifest = await readJson(`${dir}/node_modules/${OFFICIAL}/package.json`)
  const bundles = manifest?.dsh?.profile?.bundles ?? []
  const mounted = bundles.includes(OFFICIAL)
  return {
    state: mounted && installedManifest !== undefined ? 'ok' : 'down',
    declared: declared !== undefined,
    installed: installedManifest !== undefined,
    mounted,
    version: installedManifest?.version,
  }
}

/**
 * The daemon profile this plugin manages.
 *
 * The row's `service.profile` wins — it is the field the page shows and edits — then the official
 * plugin's own `coding-agent.json`, then the shipped default. One resolver for every call site, so
 * the `.env` this page writes and the `-p` the CLI receives cannot disagree.
 */
/** A profile name becomes a path component: `profiles/<name>.env` and `pg0/instances/hindsight-embed-<name>`. */
const PROFILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * The configured profile name that was refused, if any.
 *
 * The clamp below keeps every path inside its root, but a silent substitution would leave the page saying
 * one profile while the daemon reads another. The refused value is kept so the status payload can name it.
 */
let PROFILE_REJECTED

async function resolveProfile() {
  const config = await patchRowConfig()
  const official = await readJson(`${homeDir()}/.hindsight/coding-agent.json`)
  const candidates = [
    String(config?.service?.profile ?? '').trim(),
    typeof official?.daemonProfile === 'string' ? official.daemonProfile.trim() : '',
  ]
  // A name carrying a separator or `..` escapes both homes it is used as a path component under:
  // `removeTree(pgInstanceDir(...))` could delete the storage root on a PostgreSQL update, and the daemon
  // `.env` would be written outside `~/.hindsight/profiles`. A plain name is the only accepted form.
  const valid = candidates.find((name) => name !== '' && PROFILE_NAME.test(name) && !name.includes('..'))
  if (valid !== undefined) {
    PROFILE_REJECTED = undefined
    return valid
  }
  PROFILE_REJECTED = candidates.find((name) => name !== '')
  return DEFAULT_PROFILE
}

/**
 * The two components the panel manages: the Hindsight engine (a Python payload uv installs into the
 * storage root) and PostgreSQL (the pg0 bundle).
 *
 * Each one answers four questions: is it installed, which version, where, and is there a newer one.
 * "Installed" and "where" are filesystem facts — the page must not guess either.
 */
/**
 * The engine's version inside a uv cache, or undefined when it is not there.
 *
 * uv unpacks each resolved environment into `archive-v0/<hash>/`, so the engine is "installed" when
 * one of those holds the `hindsight_api` package. The version comes from the distribution metadata
 * (`hindsight_api-1.2.1.dist-info`) first, because that directory name is data, not a guess; an
 * archive without metadata falls back to the module's own `__version__`. Reading only
 * `hindsight_api/version.py` reported 「未检测到」 on a machine whose engine was fully installed and
 * whose daemon had already booted from it — that file simply does not exist in the wheel.
 */
export async function detectEngineVersion(cacheDir) {
  const archive = `${cacheDir}/archive-v0`
  let entries
  try {
    entries = await readdir(archive, { withFileTypes: true })
  } catch {
    return undefined
  }
  // uv keeps one archive per cached wheel set, so an engine upgrade leaves the old archive beside the new
  // one. Returning whichever `readdir` lists first made this non-deterministic — and `attachUpstream()`
  // pins the answer into `coding-agent.json.embedVersion`, so "first" could pin the *older* engine and make
  // the next `daemon start` ask uvx for a version that is not the one on disk. Collect, then take the newest.
  const found = []
  let sawUnknown = false
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const site = await sitePackagesIn(`${archive}/${entry.name}`)
    if (site === undefined) continue // Nothing Python-shaped in this archive.
    // One reader for both callers: this function and `pg0Binary()` must agree on which archive is "the
    // engine", or the pg0 they pick can belong to a different engine than the version shown.
    const engine = await engineInArchive(site)
    if (engine === undefined) continue
    if (engine.version === undefined) sawUnknown = true
    else found.push(engine.version)
  }
  if (found.length > 0) return found.sort(compareVersion).at(-1)
  return sawUnknown ? 'unknown' : undefined
}

export async function componentState() {
  const layout = await storageLayout()
  const patch = await patchRowConfig()
  const wanted = String(patch?.service?.embedVersion ?? '').trim()

  // Engine: the package uv unpacked into the storage root's cache.
  const engineVersion = await detectEngineVersion(layout.uvCache)

  // PostgreSQL: pg0 unpacks one directory per server version.
  let pgVersion
  try {
    const versions = (await readdir(layout.pgInstall, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    pgVersion = newestInstalled(versions)
  } catch {
    pgVersion = undefined
  }

  // The three "is there something newer" lookups are independent and each can wait out its 4 s timeout
  // on a firewalled machine; run them together instead of leaving the components axis dark for ~12 s.
  const [pluginLatest, engineLatest, pg0Latest] = await Promise.all([
    latestNpmVersion(OFFICIAL),
    latestEngineVersion(),
    latestPyPiVersion('pg0-embedded'),
  ])

  return {
    at: new Date().toISOString(),
    root: layout.root,
    configuredRoot: layout.configured,
    // The guided dialog has no settings document, so the warm-up switch it shows has to be read from
    // the same place the Host itself reads when it decides to warm up: this plugin's own patch row.
    flags: { autoStart: await autoStartEnabled() },
    plugin: await (async () => {
      const layer = await pluginLayer()
      return {
        id: 'plugin',
        label: 'Hindsight插件',
        installed: layer.installed === true,
        version: layer.version,
        wanted: undefined,
        latest: pluginLatest,
        // Whether the profile mounts it is a second fact: an installed-but-unmounted plugin loads
        // nothing, and that is exactly the state a person needs to see here.
        mounted: layer.mounted === true,
        // And a third: does it know where the local daemon is? Missing that, a fully running stack
        // records nothing because the plugin is still talking to the cloud.
        connection: await upstreamConnection(),
        path: undefined,
      }
    })(),
    engine: {
      id: 'engine',
      label: 'Hindsight引擎',
      installed: engineVersion !== undefined,
      version: engineVersion,
      wanted: wanted === '' ? undefined : wanted,
      // A pinned version used to suppress 「可更新」 outright, on the theory that a hand-typed version is a
      // decision rather than a pending update. That made the pin a trap: it hid the only notice that says a
      // newer engine exists, and the notice is exactly how someone learns the engine they pinned has a bug.
      // The pin still means something — the update verb now rewrites it — so it is reported, not obeyed.
      pinned: wanted !== '',
      latest: engineLatest,
      // Computed here, not in the Client half: `latest !== version` is not "newer", and `compareVersion`
      // lives on this side. `undefined` (registry unreachable, nothing installed) is "cannot tell".
      outdated: isOutdated(engineLatest, engineVersion),
      path: layout.uvCache,
    },
    postgres: {
      id: 'postgres',
      label: 'PostgreSQL',
      installed: pgVersion !== undefined,
      version: pgVersion,
      // What the engine's own pg0 would unpack. Different from `version` means the engine was upgraded
      // and PostgreSQL did not come along — the case this row exists to make visible.
      wanted: await detectPgBundledVersion(layout.uvCache),
      latest: undefined,
      // PostgreSQL has no independent release the page can chase: pg0 unpacks the server it was built
      // against, so the closest thing to "is there something newer" is the pg0 package's own version.
      // It is reported, never offered as a one-click update — changing it repacks the data directory.
      pg0: await detectPg0Version(layout.uvCache),
      pg0Latest,
      path: layout.pgInstall,
      // Installed and running are two facts: the row used to offer only "install", so a server started by
      // anything else looked stopped and the only visible verb was the destructive one.
      running: await pgRunning(layout, await resolveProfile()),
    },
  }
}

/**
 * The PostgreSQL version a pg0 build would unpack, read from the binary itself.
 *
 * `pg0 start --help` prints `-V, --version <VERSION>  PostgreSQL version (must match bundled version)
 * [default: 18.1.0]`. That default is the only honest answer to "which server does this engine expect":
 * pg0 ships exactly one distribution per release, and the version is not declared anywhere else — not
 * in its Python files, not in a manifest. Spawning one short-lived process is cheaper than guessing.
 */
export function parseBundledVersion(helpText) {
  const hit = /\[default:\s*(\d+(?:\.\d+)*)\]/.exec(String(helpText ?? ''))
  return hit === null ? undefined : hit[1]
}

/** Where the cached pg0 binary lives, if an engine is installed in this cache. */
/**
 * Numeric order for on-disk PostgreSQL directory names.
 *
 * `readdir` order is arbitrary and string order puts "9.6.0" above "18.1.0", which picks the wrong
 * server and — through the major-version comparison — wipes a data directory whose major never changed.
 */
const compareVersion = (a, b) => {
  const core = (value) => String(value).match(/^\d+(?:\.\d+)*/)?.[0] ?? '0'
  const suffix = (value) => String(value).slice(core(value).length)
  const split = (value) => core(value).split('.').map((part) => Number.parseInt(part, 10) || 0)
  const left = split(a)
  const right = split(b)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const delta = (left[i] ?? 0) - (right[i] ?? 0)
    if (delta !== 0) return delta
  }
  // Suffixes do not all rank below the release. PEP 440 puts `rc`/`a`/`b`/`dev` before it and `.postN` /
  // `+local` after it; treating every suffix as a pre-release made `1.2.1.post1` sort below `1.2.1`, so a
  // cache holding both reported the older engine and the pg0 that ships with it.
  const rank = (value) => {
    if (value === '') return 0
    const text = value.toLowerCase()
    return text.startsWith('.post') || text.startsWith('+') ? 1 : -1
  }
  const leftSuffix = suffix(a)
  const rightSuffix = suffix(b)
  const leftRank = rank(leftSuffix)
  const rightRank = rank(rightSuffix)
  if (leftRank !== rightRank) return leftRank - rightRank
  return leftSuffix.localeCompare(rightSuffix)
}

/** The newest unpacked version on disk, or undefined when nothing is unpacked. */
const newestInstalled = (names) => (names.length === 0 ? undefined : names.slice().sort(compareVersion).at(-1))

/**
 * Whether a published version is newer than the one on disk.
 *
 * Three answers, not two: `undefined` means "cannot tell" and must never read as "up to date". An offline
 * machine cannot reach the registry, and claiming everything is current is the one failure a person has no
 * way to notice. `false` is reserved for an answer that was actually computed.
 *
 * Strictly "newer", not "different": a local build ahead of the registry (a checkout, a rollback, a yanked
 * release) would otherwise advertise an update that is really a downgrade.
 */
export function isOutdated(latest, version) {
  if (typeof latest !== 'string' || latest === '') return undefined
  if (typeof version !== 'string' || version === '' || version === 'unknown') return undefined
  return compareVersion(latest, version) > 0
}

/**
 * The `site-packages` directory inside one uv archive entry.
 *
 * uv lays a venv out as `Lib/site-packages` on Windows and `lib/python3.x/site-packages` on POSIX. The
 * Windows path alone made every reader (engine version, bundled pg0, pg0 binary) answer "not installed"
 * on macOS and Linux, on a completely healthy install — the rows said 「未检测到」 and the warm-up
 * refused with `not-installed`.
 */
async function sitePackagesIn(entryDir) {
  const candidates = [`${entryDir}/Lib/site-packages`]
  try {
    for (const sub of await readdir(`${entryDir}/lib`, { withFileTypes: true })) {
      if (sub.isDirectory() && sub.name.startsWith('python')) candidates.push(`${entryDir}/lib/${sub.name}/site-packages`)
    }
  } catch {
    // No `lib/` on Windows; the first candidate is the only one.
  }
  for (const candidate of candidates) {
    try {
      if ((await readdir(candidate, { withFileTypes: true })).length > 0) return candidate
    } catch {
      // Try the next layout.
    }
  }
  return undefined
}

/**
 * What one uv archive holds: the engine version, or `version: undefined` when it holds an engine whose
 * version cannot be read. `undefined` from this function means "not an engine archive at all".
 */
async function engineInArchive(site) {
  let packages
  try {
    packages = await readdir(site, { withFileTypes: true })
  } catch {
    return undefined
  }
  const metadata = packages.find((item) => item.isDirectory() && /^hindsight_api-\d/.test(item.name))
  if (metadata !== undefined) {
    const hit = /^hindsight_api-([^-]+)\.dist-info$/.exec(metadata.name)
    if (hit !== null) return { version: hit[1] }
  }
  const module = packages.find((item) => item.isDirectory() && item.name === 'hindsight_api')
  if (module === undefined) return undefined
  for (const file of ['version.py', '__init__.py']) {
    const text = await readText(`${site}/hindsight_api/${file}`)
    const hit = text === undefined ? null : /__version__\s*=\s*['"]([^'"]+)['"]/.exec(text)
    if (hit !== null) return { version: hit[1] }
  }
  return { version: undefined }
}

/** The `pg0_embedded-<version>` this archive ships, if it has one. */
async function pg0PackageVersion(site) {
  try {
    const packages = await readdir(site, { withFileTypes: true })
    const metadata = packages.find((item) => item.isDirectory() && /^pg0_embedded-/.test(item.name))
    if (metadata === undefined) return undefined
    const hit = /^pg0_embedded-([^-]+)\.dist-info$/.exec(metadata.name)
    return hit === null ? undefined : hit[1]
  } catch {
    return undefined
  }
}

async function pg0Binary(cacheDir) {
  const archive = `${cacheDir}/archive-v0`
  let entries
  try {
    entries = await readdir(archive, { withFileTypes: true })
  } catch {
    return undefined
  }
  // An engine upgrade leaves the old archive beside the new one, so "first `readdir` entry" can hand back
  // the *other* engine's pg0 — and its version decides whether a PostgreSQL update wipes the data
  // directory. The pg0 that ships with the newest engine is the one an update actually unpacks.
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const site = await sitePackagesIn(`${archive}/${entry.name}`)
    if (site === undefined) continue
    let binary
    for (const name of ['pg0.exe', 'pg0']) {
      const candidate = `${site}/pg0/bin/${name}`
      if (existsSync(candidate)) {
        binary = candidate
        break
      }
    }
    if (binary === undefined) continue
    const engine = await engineInArchive(site)
    candidates.push({ binary, version: engine?.version ?? '', pg0: (await pg0PackageVersion(site)) ?? '' })
  }
  if (candidates.length === 0) return undefined
  // Two levels, both explicit. An unreadable engine (`''`) must not win a stable sort by readdir order, and
  // two archives of the same engine are ordered by the pg0 they ship — `wanted` and `wipeData` both hang
  // off this value.
  const sorted = candidates.slice().sort((a, b) => {
    const byEngine = compareVersion(a.version, b.version)
    return byEngine !== 0 ? byEngine : compareVersion(a.pg0, b.pg0)
  })
  return sorted.at(-1).binary
}

/** Cached per cache directory: the answer only changes when the engine is reinstalled. */
const BUNDLED_PG = new Map()

async function detectPgBundledVersion(cacheDir) {
  // The memo is keyed on the engine the cache currently holds, not just on the directory: an engine
  // install/upgrade/uninstall changes what pg0 ships, and a cache keyed only by the path kept answering
  // with the pre-upgrade version — which the PostgreSQL update branch turns into "the major changed" and
  // therefore into a wiped data directory.
  const engine = await detectEngineVersion(cacheDir)
  const key = `${cacheDir}::${engine ?? ''}`
  if (BUNDLED_PG.has(key)) return BUNDLED_PG.get(key)
  const binary = await pg0Binary(cacheDir)
  let version
  if (binary !== undefined) {
    try {
      // `--help` is a read: it starts nothing and writes nothing.
      const text = execFileSync(binary, ['start', '--help'], { encoding: 'utf8', timeout: 15_000, windowsHide: true })
      version = parseBundledVersion(text)
    } catch {
      version = undefined
    }
  }
  // A miss is not an answer worth remembering: caching `undefined` made the status card report 「未检测到」
  // for the rest of the process after the engine was installed, and `postgres update` answered
  // `no-bundled-version` forever on a fresh install. Only a real version is memoised.
  if (version !== undefined) BUNDLED_PG.set(key, version)
  return version
}

/**
 * Whether the upstream memory plugin knows about this machine's daemon.
 *
 * That plugin reads `~/.hindsight/coding-agent.json` and **defaults to `serverMode: "cloud"`**, in which
 * case it talks to `https://api.hindsight.vectorize.io` and never touches the local daemon — a fully
 * running stack would then record nothing. `self-hosted` plus an `apiUrl` (or `daemon` plus `apiPort`)
 * is what points it here. This plugin owns the daemon lifecycle, so `self-hosted` is the honest mode:
 * two managers starting and stopping the same process is how a port gets fought over.
 */
/** What the page's `plugin.target` / `plugin.url` say the upstream should point at. */
async function configuredUpstream() {
  const patch = (await patchRowConfig()) ?? {}
  const target = String(patch.plugin?.target ?? '').trim().toLowerCase() || 'local'
  const custom = String(patch.plugin?.url ?? '').trim()
  if (target === 'cloud') return { target, mode: 'cloud', url: 'https://api.hindsight.vectorize.io' }
  if (target === 'custom' && custom !== '') return { target, mode: 'self-hosted', url: custom }
  const ports = await configuredPorts()
  return { target: 'local', mode: 'self-hosted', url: `http://127.0.0.1:${ports.daemon}` }
}

async function upstreamConnection() {
  const file = `${homeDir()}/.hindsight/coding-agent.json`
  const raw = await readJson(file)
  const envMode = process.env.HINDSIGHT_SERVER_MODE
  const envUrl = process.env.HINDSIGHT_API_URL
  const mode = String(envMode ?? raw?.serverMode ?? 'cloud')
  const url = String(envUrl ?? raw?.apiUrl ?? (mode === 'daemon' ? `http://127.0.0.1:${raw?.apiPort ?? DEFAULT_API_PORT}` : 'https://api.hindsight.vectorize.io'))
  const want = await configuredUpstream()
  const port = portOf(url)
  // Matches means "the file says what the configuration asks for": cloud for cloud, the same host+port
  // otherwise. `attached` is the narrower question — does it actually reach the local daemon.
  const matches = want.mode === 'cloud'
    ? mode === 'cloud'
    : raw !== undefined && mode !== 'cloud' && url === want.url
  const ports = await configuredPorts()
  return {
    file,
    present: raw !== undefined,
    mode,
    url,
    port,
    target: want.target,
    expected: want,
    matches,
    attached: raw !== undefined && mode !== 'cloud' && port === ports.daemon,
  }
}

/**
 * Point the upstream plugin at this machine's daemon, merging instead of overwriting.
 *
 * The file holds the operator's own choices — bank template, which pages to seed, autoUpdate — and this
 * function must not quietly drop any of them. One backup is kept before the first edit.
 *
 * `auto` is the difference between "the consequence of an action we just took" and "changing a
 * preference". An automatic call fills in a file that is **missing** or refreshes one that already
 * points at this machine with a stale port; it never overwrites an explicit `cloud` or `self-hosted`
 * pointing somewhere else, because that is a decision this page has no business reversing.
 */
export async function attachUpstream(options = {}) {
  const file = `${homeDir()}/.hindsight/coding-agent.json`
  const raw = await readJson(file)
  const current = raw ?? {}
  const mode = String(current.serverMode ?? 'cloud')
  const want = await configuredUpstream()
  if (options.auto === true) {
    const ports = await configuredPorts()
    const port = portOf(current.apiUrl)
    // Automatic calls only complete *this plugin's own* consequences: file missing, or a local target
    // whose recorded port has gone stale because we changed it. A configured cloud/custom target is a
    // decision, and it is the person's to make.
    if (want.target !== 'local') return { ok: true, id: 'plugin', action: 'attach', skipped: 'configured-target' }
    const stale = raw !== undefined && mode !== 'cloud' && port !== undefined && port !== ports.daemon
    if (raw !== undefined && !stale) {
      return { ok: true, id: 'plugin', action: 'attach', skipped: mode === 'cloud' ? 'foreign-target' : 'already-attached' }
    }
  }
  const next = { ...current, serverMode: want.mode }
  if (want.mode === 'cloud') delete next.apiUrl
  else next.apiUrl = want.url
  // A stale `apiPort` would win over the URL in `daemon` mode and shadow the truth in a diff.
  delete next.apiPort
  // Pin the version we actually have, so the plugin cannot ask uv to fetch a different engine.
  const layout = await storageLayout()
  const engine = await detectEngineVersion(layout.uvCache)
  if (engine !== undefined && engine !== 'unknown') next.embedVersion = engine
  const backup = `${file}.bak-before-studio-attach`
  if (existsSync(file) && !existsSync(backup)) {
    try {
      await copyFile(file, backup)
    } catch {
      // A backup is a courtesy; the edit below is what the caller asked for.
    }
  }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return { ok: true, id: 'plugin', action: 'attach', file, target: want.target, wrote: next }
}

/**
 * Keep the daemon's rerank base pointing at the adapter that is actually running.
 *
 * The `.env` records a port, and the adapter's port belongs to this Host process. If the Host restarted
 * and the port moved, the daemon would keep posting to a dead socket while every row on the page says
 * 「已启用」 — measured exactly once: `.env` said 3997, nothing listened there, and rerank failed
 * silently for three minutes. Rewriting the line is this plugin completing its own consequence; a
 * running daemon has to be restarted for it to take effect, so that is done here too, once.
 */
async function selfHealRerankAdapter(say) {
  if (rerankShimPort === undefined) return
  const { file } = await profileEnvPath()
  const text = await readText(file)
  if (text === undefined) return
  const upstream = /^HINDSIGHT_RERANK_UPSTREAM=(.+)$/m.exec(text)
  if (upstream === null || upstream[1].trim() === '') return
  const base = /^HINDSIGHT_API_RERANKER_COHERE_BASE_URL=(.+)$/m.exec(text)
  const recorded = base === null ? undefined : Number((/:(\d+)/.exec(base[1]) ?? [])[1])
  if (recorded === rerankShimPort) return
  const wanted = rerankEndpoint(`http://127.0.0.1:${rerankShimPort}`)
  const next = base === null
    ? `${text.trimEnd()}\nHINDSIGHT_API_RERANKER_COHERE_BASE_URL=${wanted}\n`
    : text.replace(/^HINDSIGHT_API_RERANKER_COHERE_BASE_URL=.+$/m, `HINDSIGHT_API_RERANKER_COHERE_BASE_URL=${wanted}`)
  await writeFile(file, next, 'utf8')
  say('info', `rerank adapter moved to :${rerankShimPort}; rewrote the daemon .env (was :${recorded ?? 'unset'})`)
  // The daemon read the old value at start; without a restart the file edit is inert.
  if (await daemonIsUp()) {
    await serviceAction('daemon', 'stop')
    await serviceAction('daemon', 'start')
    say('info', 'daemon restarted so the new rerank base takes effect')
  }
}

/** The row keys this plugin will rewrite in `cordis.patch.yml`, and where they live. */
const ROW_WRITABLE = {
  'storage.root': ['storage', 'root'],
  // Written by Apply when it repairs a vendor root (`/api/v1` → `/compatible-mode/v1`): the daemon reads
  // the corrected address, so the intent has to move with it or the drift rule reports one permanent
  // disagreement between two addresses that will never meet.
  'embedding.baseUrl': ['embedding', 'baseUrl'],
  'service.autoStart': ['service', 'autoStart'],
  'plugin.target': ['plugin', 'target'],
  'plugin.url': ['plugin', 'url'],
  // Written by the engine update verb after a successful install. Without this the field keeps naming the
  // version the operator typed, `resolveEngineVersion` prefers it on every later plain start, and the engine
  // silently falls back to the older release the moment the daemon is restarted.
  'service.embedVersion': ['service', 'embedVersion'],
}

/**
 * One value as a YAML scalar.
 *
 * Writing the raw string lets the file change meaning: `E:/a#b` becomes `E:/a` with a comment, `yes` and
 * `no` become booleans under YAML 1.1, and a value with `: ` in it becomes a mapping. Numbers and
 * booleans stay bare so the schema still sees their type; everything else is single-quoted, which is the
 * one quoting style that needs no backslash escaping (only `'` doubled). `patchRowConfig` strips the
 * quotes back off, so what goes in is what comes out.
 */
/** One YAML scalar as the text it stands for, undoing the quoting `yamlScalar()` writes. */
function parseYamlScalar(rest) {
  const text = String(rest ?? '').trim()
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'")
  }
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1).replace(/\\"/g, '"')
  }
  return text
}

const yamlScalar = (raw) => {
  if (raw === undefined || raw === null) return "''"
  const text = String(raw)
  if (text === '') return "''"
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return text
  if (text === 'true' || text === 'false') return text
  return `'${text.replace(/'/g, "''")}'`
}

/**
 * Rewrite a few known scalar keys of **this plugin's own row** in the profile's `cordis.patch.yml`.
 *
 * The status card has no settings document (a detail section is handed `subject` only), so the guided
 * setup cannot use the settings form the configuration page uses. Rather than write YAML in the dark,
 * this does the narrowest possible edit — flat `group: key: value` lines inside the row whose id is
 * ours — then re-reads the file with the same parser and **restores the backup if the value did not
 * come back**. An unparseable result is never left on disk.
 */
export async function writeRowConfig(entries) {
  const dir = profileDir()
  if (typeof dir !== 'string' || dir === '') return { ok: false, error: 'no-profile-dir' }
  const file = `${dir}/cordis.patch.yml`
  const text = await readText(file)
  if (text === undefined) return { ok: false, error: 'no-patch-file' }

  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((line) => /^\s*-\s*id:\s*hindsight-studio\s*$/.test(line))
  if (start < 0) return { ok: false, error: 'no-row' }
  const base = (lines[start].match(/^\s*/) ?? [''])[0].length
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if ((line.match(/^\s*/) ?? [''])[0].length <= base) {
      end = i
      break
    }
  }

  // `patchRowConfig` only collects groups inside a `config:` block, so a row without one produces a write
  // that passes and a read-back that finds nothing — reported as `verify-failed`, with no hint why.
  // Any `config:` inside the row counts as one: at the expected indent it is used as-is, at another depth
  // (hand-edited, or written by another tool) this refuses instead of splicing in a second mapping key —
  // the read-back keeps the last block it saw, so a duplicate would pass its own verify.
  let configIndent = -1
  for (let index = start + 1; index < end; index += 1) {
    const trimmed = lines[index].trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    if (trimmed.startsWith('config:')) {
      configIndent = (lines[index].match(/^\s*/) ?? [''])[0].length
      break
    }
  }
  if (configIndent === -1) {
    lines.splice(end, 0, `${' '.repeat(base + 2)}config:`)
    end += 1
  } else if (configIndent !== base + 2) {
    return { ok: false, error: 'config-indent', indent: configIndent, expected: base + 2, file }
  }

  const written = []
  for (const [path, raw] of Object.entries(entries ?? {})) {
    const spec = ROW_WRITABLE[path]
    if (spec === undefined) continue
    const [group, key] = spec
    const value = yamlScalar(raw)
    const groupPad = ' '.repeat(base + 4)
    const leafPad = ' '.repeat(base + 6)

    let groupIndex = -1
    for (let i = start + 1; i < end; i += 1) {
      const line = lines[i]
      if (line.trim() === '' || line.trim().startsWith('#')) continue
      const match = /^(\s*)([A-Za-z0-9_.-]+):[ \t]*(.*)$/.exec(line)
      if (match !== null && match[1].length === base + 4 && match[2] === group) {
        groupIndex = i
        break
      }
    }
    if (groupIndex < 0) {
      // One splice, one bound advance. The two lines that used to be written again afterwards were the
      // very strings the splice had already inserted.
      lines.splice(end, 0, `${groupPad}${group}:`, `${leafPad}${key}: ${value}`)
      end += 2
      written.push(path)
      continue
    }
    let keyIndex = -1
    let groupEnd = end
    for (let i = groupIndex + 1; i < end; i += 1) {
      const line = lines[i]
      if (line.trim() === '' || line.trim().startsWith('#')) continue
      if ((line.match(/^\s*/) ?? [''])[0].length <= base + 4) {
        groupEnd = i
        break
      }
      const match = /^(\s*)([A-Za-z0-9_.-]+):[ \t]*(.*)$/.exec(line)
      if (match !== null && match[1].length === base + 6 && match[2] === key) {
        keyIndex = i
        break
      }
    }
    if (keyIndex >= 0) lines[keyIndex] = `${leafPad}${key}: ${value}`
    else {
      lines.splice(groupEnd, 0, `${leafPad}${key}: ${value}`)
      end += 1
    }
    written.push(path)
  }

  if (written.length === 0) return { ok: false, error: 'nothing-to-write' }
  const backup = `${file}.bak-before-studio-row`
  // Overwritten every time on purpose: keeping the first backup forever means the rollback target is a
  // file from weeks ago, while the state worth returning to is the one just before this write.
  try {
    await copyFile(file, backup)
  } catch {
    // A backup is a courtesy; the verify step below is what protects the file.
  }
  await writeFile(file, lines.join('\n'), 'utf8')

  const check = await patchRowConfig()
  const bad = written.filter((path) => {
    const [group, key] = ROW_WRITABLE[path]
    const want = entries[path] === undefined || entries[path] === null ? '' : String(entries[path])
    return String(check?.[group]?.[key] ?? '') !== want
  })
  if (bad.length > 0) {
    try {
      if (existsSync(backup)) await copyFile(backup, file)
    } catch {
      // Nothing else to do; the error below says the write did not take.
    }
    return { ok: false, error: 'verify-failed', paths: bad }
  }
  return { ok: true, written, file }
}

/** The newest published version of one PyPI package, or undefined when the registry cannot be reached. */
async function latestPyPiVersion(name) {
  try {
    const response = await fetch(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, {
      signal: AbortSignal.timeout(4000),
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return undefined
    const body = await response.json()
    const version = body?.info?.version
    return typeof version === 'string' && version !== '' ? version : undefined
  } catch {
    return undefined
  }
}

/** The pg0 version that unpacked the PostgreSQL binaries, read from the same cache as the engine. */
async function detectPg0Version(cacheDir) {
  const archive = `${cacheDir}/archive-v0`
  let entries
  try {
    entries = await readdir(archive, { withFileTypes: true })
  } catch {
    return undefined
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const site = await sitePackagesIn(`${archive}/${entry.name}`)
    if (site === undefined) continue
    let packages
    try {
      packages = await readdir(site, { withFileTypes: true })
    } catch {
      continue
    }
    const metadata = packages.find((item) => item.isDirectory() && /^pg0_embedded-/.test(item.name))
    if (metadata === undefined) continue
    const hit = /^pg0_embedded-([^-]+)\.dist-info$/.exec(metadata.name)
    if (hit !== null) return hit[1]
  }
  return undefined
}

/**
 * The newest published `hindsight-embed`, or undefined when the registry cannot be reached.
 *
 * A missing answer must read as "unknown", never as "up to date": the page derives 「可更新」 from a
 * comparison, and an offline machine would otherwise claim everything is current.
 */
async function latestEngineVersion() {
  return await latestPyPiVersion('hindsight-embed')
}

/** Run one short-lived command, collecting its output. Used by the component verbs. */
function runCommand(file, args, onOutput, timeoutMs) {
  return new Promise((resolve) => {
    let output = ''
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }
    let child
    try {
      child = spawn(file, args, { windowsHide: true })
    } catch (error) {
      finish({ ok: false, error: String(error?.message ?? error) })
      return
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* already gone */ }
      finish({ ok: false, error: 'timeout', output: output.slice(-2000) })
    }, timeoutMs)
    const read = (chunk) => {
      const text = String(chunk)
      output += text
      if (typeof onOutput === 'function') onOutput(text)
    }
    child.stdout?.on('data', read)
    child.stderr?.on('data', read)
    child.on('error', (error) => {
      clearTimeout(timer)
      finish({ ok: false, error: String(error?.message ?? error), output: output.slice(-2000) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      finish({ ok: code === 0, code, output: output.slice(-4000) })
    })
  })
}

/** Resolved once at activation from whichever Host service provides plugin management. */
let pluginManagerService

/**
 * Everything a daemon cannot boot without, as `{ group, key }` rows.
 *
 * Only presence is read, never a value. The list is the install gate: `daemon start` validates the
 * model config before it reaches the engine or pg0, so an install without it can only fail after the
 * download — the caller refuses instead of waiting.
 */
const CONFIG_GATE = [
  // Only the keys are required. The page documents an empty base URL and an empty model id as "the engine
  // default" (`f.apiBaseUrlPlaceholder`, `f.modelIdPlaceholder`), and `applyWrites()` removes those lines
  // for an empty value — so requiring them made a configuration the UI calls valid unable to pass this
  // gate, i.e. installs and starts refused forever.
  { group: 'llm', env: ['HINDSIGHT_API_LLM_API_KEY'] },
  {
    group: 'embedding',
    env: [
      'HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY',
    ],
  },
]

async function configGate() {
  const { file } = await profileEnvPath()
  const env = parseEnvFile(await readText(file))
  const missing = []
  for (const spec of CONFIG_GATE) {
    for (const key of spec.env) {
      if (String(env.get(key) ?? '').trim() === '') missing.push({ group: spec.group, key })
    }
  }
  // Reranking switched off needs nothing; left on it has to have an address to send hits to.
  const off = String(env.get('HINDSIGHT_API_ENABLE_RERANKING') ?? '').toLowerCase() === 'false'
  // `rrf` fuses inside the daemon and therefore has no address to send hits to: an empty Cohere base
  // is the *correct* state for it, not a missing one. Asking for an address there made every install
  // and every start refuse with `config-incomplete` the moment the page chose that mode — and the
  // same rule made the config row of the prerequisites card permanently warn.
  const local = String(env.get('HINDSIGHT_API_RERANKER_PROVIDER') ?? '').trim().toLowerCase() === 'rrf'
  if (!off && !local && String(env.get('HINDSIGHT_API_RERANKER_COHERE_BASE_URL') ?? '').trim() === '') {
    missing.push({ group: 'rerank', key: 'HINDSIGHT_API_RERANKER_COHERE_BASE_URL' })
  }
  return missing
}

/**
 * `service.autoStart`: warm the daemon once the Host is up.
 *
 * This switch has been in the schema and on the page from the start and **nothing ever read it**, so
 * flipping it changed nothing. Running it from several DSH instances at once is safe: the CLI
 * serialises starts on the profile's flock and re-checks liveness inside the lock, so the second
 * caller finds the first one's daemon — nothing here needs a lock of its own. Skipped while the model
 * config is incomplete, because a start would then fail on the key after the whole download.
 */
/**
 * `service.autoStart` — 「启动时预热引擎」.
 *
 * The switch means exactly what its description says: after DSH starts, run this plugin's 「启动全部」
 * once. That is the three CLI groups in dependency order (daemon → console → control), each skipped
 * when it is already answering. The CLI's own `ensure_running()` and per-profile flock make this safe
 * from several DSH instances at once, so nothing here needs a lock. An incomplete model config stops it
 * before any download, because a start would then fail on the key.
 */
/**
 * Is 「启动时预热引擎」 on?
 *
 * One source of truth: this plugin's own patch row. The Host asks before warming up, and the guided
 * dialog asks to draw the switch — reading it twice from two places is how a switch ends up showing
 * 「开」 while nothing starts.
 */
async function autoStartEnabled() {
  const value = (await patchRowConfig())?.service?.autoStart
  return value === true || value === 'true'
}

async function warmUpAll() {
  if (!(await autoStartEnabled())) return { ok: true, skipped: 'disabled' }
  // A missing model config is a state, not a failure: nothing is started and the page says which boxes
  // are empty. Reporting it as a failure made the log print `autoStart failed at ?: unknown`.
  if ((await configGate()).length > 0) return { ok: true, skipped: 'config-incomplete' }

  // "Warm up" means starting what is already on disk. A first install is 204 packages and about 1.8 GB,
  // and it belongs to the Components grid, where the progress is visible — not to a switch called
  // 「warm up the engine on start」 that also fires every time this row is reloaded by a config edit.
  // Measured: editing the profile patch re-activated this row and silently downloaded the whole engine.
  const layout = await storageLayout()
  const engineReady = (await detectEngineVersion(layout.uvCache)) !== undefined
  const pgReady = await hasSubdirectory(layout.pgInstall)
  if (!engineReady || !pgReady) return { ok: true, skipped: 'not-installed' }

  const contract = await contractLayer()
  const livePort = liveApiPort(contract)
  const services = await serviceLayer(livePort)
  const started = []
  for (const id of ['daemon', 'console', 'control']) {
    const service_ = services.find((entry) => entry.id === id)
    if (service_ !== undefined && service_.state === 'ok') continue
    const result = await serviceSpawn(id, 'start', () => {})
    if (result?.ok !== true) {
      // A non-zero exit names itself only through the code and the last line the child printed. Passing
      // bare `error` (undefined for a non-zero exit) is what made the log say "unknown" for a verb that
      // had actually left a working server behind.
      return {
        ok: false,
        id,
        error: result?.error ?? (result?.code === undefined ? 'no-result' : `exit ${result.code}`),
        tail: lastOutputLine(result?.output),
        started,
      }
    }
    started.push(id)
  }
  return { ok: true, skipped: started.length === 0 ? 'already-running' : undefined, started }
}

/**
 * Is the daemon already answering?
 *
 * The CLI's own `ensure_running()` probes `/health` before spawning and `_start_daemon()` serialises
 * concurrent starts on a per-profile flock, so a second call can never create a second daemon. This
 * probe is therefore about *speed and honesty*, not safety: asking here answers in 20 ms instead of
 * paying for a `uvx` process that would immediately short-circuit, and it lets the page say 「已运行」
 * rather than pretending it just did something.
 */
async function daemonIsUp() {
  const ports = await configuredPorts()
  const result = await probe(`http://127.0.0.1:${ports.daemon}/health`)
  return result.state === 'ok'
}

/**
 * One component verb.
 *
 * `install` runs a single `daemon start`: that is what pulls both halves — uv fetches the engine into
 * the storage root's cache, then pg0 unpacks PostgreSQL beside it. `uninstall` deletes only that
 * component's own directory, because the two are independent (removing PostgreSQL must not throw the
 * engine cache away, and the reverse). Start/stop map to the process that actually runs them: the
 * engine lives inside the daemon, PostgreSQL has its own `pg_ctl`.
 */
export async function componentAction(target, action, onOutput, options = {}) {
  const layout = await storageLayout()
  // Uninstall and update delete directories derived from `storage.root`; a root that is relative or
  // climbs with `..` is refused before anything is removed.
  if (layout.rootInvalid !== undefined && (action === 'uninstall' || action === 'update')) {
    return { ok: false, id: target, action, error: 'invalid-root', detail: layout.rootInvalid, root: layout.root }
  }

  if (target === 'plugin') {
    // Pointing the upstream plugin at this daemon is a file edit, not a package operation, so it must
    // not require a plugin manager.
    if (action === 'attach') return await attachUpstream()
    // The upstream plugin is DSH's own business: this page never writes `package.json` or the bundle
    // list, it asks the manager. A Host that exposes no manager gets a clear refusal instead of a
    // button that half-works.
    const manager = pluginManagerService
    if (manager === undefined || manager === null) {
      return { ok: false, id: target, action, error: 'no-plugin-manager' }
    }
    try {
      if (action === 'install') {
        const result = await manager.installBundle(OFFICIAL, {})
        // Installing it is a statement that it should work here, so the link is completed in the same
        // action rather than left as a red row the person has to notice afterwards.
        const attached = await attachUpstream({ auto: true })
        return { ok: true, id: target, action, result, attached: attached.skipped === undefined }
      }
      const remove = manager.removeBundle ?? manager.uninstallBundle ?? manager.uninstall
      if (typeof remove !== 'function') return { ok: false, id: target, action, error: 'no-remove-entry' }
      const result = await remove.call(manager, OFFICIAL, {})
      return { ok: true, id: target, action, result }
    } catch (error) {
      return { ok: false, id: target, action, error: String(error?.message ?? error) }
    }
  }

  if (target === 'engine') {
    // An incomplete model config is not a reason to spend two minutes downloading 1.8 GB that then
    // cannot boot: `daemon start` validates the model config before it ever reaches the engine, so
    // the answer is the same list the config page is asking for, delivered before the wait.
    if (action === 'install') {
      const missing = await configGate()
      if (missing.length > 0) return { ok: false, id: target, action, error: 'config-incomplete', missing }
      // A running daemon is using the engine that is about to be replaced, and `daemon start` would
      // short-circuit with `already-running` — the update would report success and change nothing. Refuse
      // with a sentence the page can show instead; one Stop on the same row is the way forward.
      if (await daemonIsUp()) return { ok: false, id: target, action, error: 'daemon-running' }
      // This verb means "fetch the newest engine", so neither record of the old one may short-circuit it:
      // `preferLatest` steps over the pin `attachUpstream()` writes, and `ignoreRow` steps over the page's
      // own 「引擎版本」 field, which otherwise wins outright and turned this verb into a reinstal of the
      // version it was asked to replace.
      const started = await serviceSpawn('daemon', 'start', onOutput, { preferLatest: true, ignoreRow: true })
      if (started.ok !== true) return started
      // …and then both records have to follow what was just installed, or the *next* plain start rebuilds
      // the old engine. The pin alone was half the rule: the page field is the one `resolveEngineVersion`
      // prefers, so leaving it naming the old version downgraded the engine silently on the next start.
      // Both outcomes are returned; a write that did not take is an answer, never something to swallow.
      const pin = await pinEngineVersion()
      const installed = pin !== null && typeof pin === 'object' && typeof pin.embedVersion === 'string'
        ? pin.embedVersion
        : undefined
      const row = installed === undefined
        ? { ok: false, error: 'unknown-engine' }
        : await writeRowConfig({ 'service.embedVersion': installed })
      return { ...started, pin, row }
    }
    if (action === 'start') {
      const missing = await configGate()
      if (missing.length > 0) return { ok: false, id: target, action, error: 'config-incomplete', missing }
      // A plain start honours the pin: that is the whole reason it exists.
      if (await daemonIsUp()) return { ok: true, id: target, action, skipped: 'already-running' }
      return serviceSpawn('daemon', 'start', onOutput)
    }
    if (action === 'stop') return serviceSpawn('daemon', 'stop', onOutput)
    if (action === 'uninstall') {
      // The engine cache can be held open by a running interpreter or scanner, so this asks in the same
      // shape the PostgreSQL path does rather than letting a raw EPERM escape.
      const removed = await removeTree(layout.uvCache)
      if (!removed.ok) return { ok: false, id: target, action, error: removed.error, path: layout.uvCache, detail: removed.detail }
      return { ok: true, id: target, action, removed: layout.uvCache }
    }
    return { ok: false, id: target, action, error: 'unknown-action' }
  }

  if (target === 'postgres') {
    // `update`: bring the server binaries up to what the installed engine's pg0 ships. pg0 only ever
    // bundles one distribution per release, so this is "unpack the new one" — and when the major
    // version moves, the data directory cannot be read by the new server and is rebuilt (that is what
    // `wipedData` reports; the page says so before the click).
    if (action === 'update') {
      let installedDirs = []
      try {
        installedDirs = (await readdir(layout.pgInstall, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
      } catch {
        installedDirs = []
      }
      // With two unpacked versions on disk (an interrupted update) the newest is the one that counts:
      // `readdir` order is not a version order, and the major-version check below hangs off this value.
      const installed = newestInstalled(installedDirs)
      const bundled = await detectPgBundledVersion(layout.uvCache)
      if (bundled === undefined) return { ok: false, id: target, action, error: 'no-bundled-version' }
      if (installed === bundled) return { ok: true, id: target, action, changed: false, version: installed }
      const keys = await configGate()
      if (keys.length > 0) return { ok: false, id: target, action, error: 'config-incomplete', missing: keys }
      // The server is usually running when someone presses 「可更新」 (the daemon owns pg0), and Windows
      // refuses to delete mapped DLLs: a bare `rm` then throws EPERM mid-list and leaves a half-removed
      // installation. The uninstall branch already refuses while the server lives; this one now does the
      // same, and deletes through `removeTree`, which reports which file is in use.
      const updateProfile = await resolveProfile()
      const live = await pgRunning(layout, updateProfile)
      if (live !== undefined) return { ok: false, id: target, action, error: 'pg-running', pid: live }
      // Nothing installed is not "the major version changed": `''` compared against `18` said it was,
      // and the branch below deletes the data directory.
      const wipeData = installed !== undefined && String(installed).split('.')[0] !== String(bundled).split('.')[0]
      // The confirmation is checked **before** anything is deleted. Deleting the instance directory
      // removes `data/` — every bank and every fact — and an unconfirmed request must leave the disk
      // exactly as it found it, or the refusal would destroy the binaries and make the confirmed retry
      // impossible (the second run sees nothing installed, so `wipeData` is false and the old data
      // directory would then be paired with the new server).
      if (wipeData && options?.confirm !== true) {
        return { ok: false, id: target, action, error: 'wipe-confirm-required', installed, wanted: bundled }
      }
      for (const name of installedDirs) {
        const removed = await removeTree(`${layout.pgInstall}/${name}`)
        if (!removed.ok) return { ok: false, id: target, action, error: removed.error, path: `${layout.pgInstall}/${name}`, detail: removed.detail }
      }
      if (wipeData) {
        await removeTree(pgInstanceDir(layout, updateProfile))
      }
      const started = await serviceSpawn('daemon', 'start', onOutput)
      return { ...started, id: target, action, changed: true, version: bundled, wipedData: wipeData }
    }
    if (action === 'install') {
      const missing = await configGate()
      if (missing.length > 0) return { ok: false, id: target, action, error: 'config-incomplete', missing }
      return serviceSpawn('daemon', 'start', onOutput)
    }
    if (action === 'uninstall') {
      // A live server maps its own DLLs and Windows will not unlink a mapped file. Deleting anyway left a
      // half-removed installation (pg_ctl gone, postgres.exe still holding icuuc77.dll) and printed the
      // errno at the reader. The pid is the only thing that turns this into an action.
      const profile = await resolveProfile()
      const live = await pgRunning(layout, profile)
      if (live !== undefined) return { ok: false, id: target, action, error: 'pg-running', pid: live }
      const removed = await removeTree(layout.pgInstall)
      if (!removed.ok) return { ok: false, id: target, action, error: removed.error, path: layout.pgInstall, detail: removed.detail }
      return { ok: true, id: target, action, removed: layout.pgInstall }
    }
    if (action === 'start' || action === 'stop') {
      let version
      try {
        // Same rule as the update branch: the newest unpacked server, never raw `readdir` order.
        version = newestInstalled((await readdir(layout.pgInstall, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name))
      } catch {
        version = undefined
      }
      if (version === undefined) return { ok: false, id: target, action, error: 'not-installed' }
      const profile = await resolveProfile()
      // pg0 unpacks the same tool under two names: `pg_ctl` everywhere and `pg_ctl.exe` on Windows.
      // Naming only the Windows one made `postgres start|stop` answer `no-instance` on every other
      // platform, for a server that was installed and running.
      const pgCtl = [
        `${layout.pgInstall}/${version}/bin/pg_ctl`,
        `${layout.pgInstall}/${version}/bin/pg_ctl.exe`,
      ].find((candidate) => existsSync(candidate))
      const dataDir = `${pgInstanceDir(layout, profile)}/data`
      if (action === 'stop') {
        // `pg_ctl` is the polite way to stop a server — and it is also one of the files this plugin can
        // delete. When it is gone but the server still runs, stopping must still be possible, or the page
        // offers no way out of exactly the state a failed uninstall leaves behind.
        const live = await pgRunning(layout, profile)
        if (live !== undefined && pgCtl === undefined) {
          const stopped = await stopByPid(live, onOutput)
          if (stopped.ok) return { ok: true, id: target, action, stopped: live, via: 'pid' }
          return { ok: false, id: target, action, error: 'stop-failed', pid: live, detail: stopped.detail }
        }
      }
      if (pgCtl === undefined || !existsSync(dataDir)) {
        return { ok: false, id: target, action, error: 'no-instance' }
      }
      const verb = action === 'start' ? ['start', '-D', dataDir, '-l', `${dataDir}/startup.log`, '-w'] : ['stop', '-D', dataDir, '-m', 'fast', '-w']
      return await runCommand(pgCtl, verb, onOutput, action === 'start' ? 120000 : 60000)
    }
    return { ok: false, id: target, action, error: 'unknown-action' }
  }

  return { ok: false, id: target, action, error: 'unknown-component' }
}

/** The newest published version of one npm package, or undefined when the registry cannot be reached. */
async function latestNpmVersion(name) {
  try {
    const response = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name).replace('%40', '@')}/latest`, {
      signal: AbortSignal.timeout(4000),
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return undefined
    const body = await response.json()
    const version = body?.version
    return typeof version === 'string' && version !== '' ? version : undefined
  } catch {
    return undefined
  }
}

/** ② Contract layer: where does the official plugin think the service is? */
async function contractLayer() {
  const home = homeDir()
  const configPath = `${home}/.hindsight/coding-agent.json`
  const config = await readJson(configPath)
  const daemonProfile = await resolveProfile()
  const envText = await readText(`${home}/.hindsight/profiles/${daemonProfile}.env`)
  const envMatch = envText === undefined ? undefined : /^HINDSIGHT_API_PORT=(\d+)/m.exec(envText)
  const jsonPort = typeof config?.apiPort === 'number' ? config.apiPort : undefined
  const envPortValue = envMatch === null || envMatch === undefined ? undefined : Number(envMatch[1])
  // The row's own field is what the page shows and what Apply writes into the `.env`, so it is the
  // first source. Reading it last made the page claim 9539 while every probe used 9077.
  const patch = await patchRowConfig()
  const patchPortValue = Number(patch?.service?.apiPort)
  const patchPort = Number.isFinite(patchPortValue) && patchPortValue > 0 ? Math.trunc(patchPortValue) : undefined
  const apiPort = patchPort ?? jsonPort ?? envPortValue ?? DEFAULT_API_PORT
  const known = [patchPort, jsonPort, envPortValue].filter((value) => value !== undefined)
  const mismatched = new Set(known).size > 1
  const logText = await readText(`${home}/.hindsight/coding-agents-logs/plugin.log`)
  return {
    state: mismatched ? 'degraded' : 'ok',
    serverMode: config?.serverMode,
    jsonPort,
    envPort: envPortValue,
    apiPort,
    daemonProfile,
    // Present only when the configured name was refused (it would have escaped the storage root or the
    // profiles directory). The page can then say which value was ignored instead of pretending it applied.
    profileRejected: PROFILE_REJECTED,
    configPath,
    mismatched,
    pluginLogPresent: logText !== undefined,
  }
}

/**
 * The three ports this plugin can actually set, with their defaults.
 *
 * `daemon` reaches the CLI through the profile `.env` (`HINDSIGHT_API_PORT`); the console and the
 * control center take `--port` on the command line, and their defaults are the CLI's own
 * (`daemon + 10000`, `7878`). Empty in the page means "use the default", never "0".
 */
async function configuredPorts() {
  const contract = await contractLayer()
  const liveDaemon = liveApiPort(contract)
  const patch = (await patchRowConfig())?.service ?? {}
  const pick = (value) => {
    const number = Number(value)
    return Number.isFinite(number) && number > 0 ? Math.trunc(number) : undefined
  }
  return {
    daemon: liveDaemon,
    intentDaemon: contract.apiPort,
    ui: pick(patch.uiPort) ?? liveDaemon + 10000,
    control: pick(patch.controlPort) ?? envPort('HINDSIGHT_EMBED_CONTROL_PORT') ?? 7878,
    uiConfigured: pick(patch.uiPort),
    controlConfigured: pick(patch.controlPort),
  }
}

/**
 * The port a page actually answers on.
 *
 * `configuredPorts()` derives the console as `daemon + 10000` (or the configured value), which is what
 * the CLI uses **only while that port is free** — when it is not, the CLI moves up and every row on
 * screen keeps naming the dead number, which is what "the address changed and nothing noticed" was.
 * So the derivation became a guess that gets confirmed: the preferred number is probed, and a miss is
 * searched upward before it is reported. A refused connection costs about a millisecond locally, so the
 * search is cheap; only a real answer counts as found, and the derived number comes back unchanged when
 * nothing answers at all — "not running" must still name the port a person configured.
 */
async function confirmedPort(preferred, path) {
  const first = await probe(`http://127.0.0.1:${preferred}${path}`)
  if (first.state === 'ok') return { port: preferred, probe: first }
  // The upward search is worth doing, but not one round trip at a time: on a host that drops packets
  // each unanswered probe costs the full 1.5 s timeout, so 20 of them in series blocked the status card
  // (and the console panel's 8 s re-read) for ~30 s per service. Parallel, then take the lowest that
  // answered so the result stays stable between calls.
  const offsets = Array.from({ length: 20 }, (_, index) => index + 1)
  const hits = await Promise.all(offsets.map(async (offset) => {
    const port = preferred + offset
    const hit = await probe(`http://127.0.0.1:${port}${path}`)
    return hit.state === 'ok' ? { offset, port, probe: hit } : undefined
  }))
  const found = hits.filter((hit) => hit !== undefined).sort((a, b) => a.offset - b.offset)[0]
  return found === undefined ? { port: preferred, probe: first } : { port: found.port, probe: found.probe }
}

/** ③ Service layer: the processes, each probed on the path it actually answers. */
/**
 * Whether something is listening on a loopback port: `busy`, `free`, or `unknown`.
 *
 * A health probe cannot answer this — a foreign server on the port fails the same way a closed port does,
 * so 「已被占用」 was never reported and the reader only found out when `daemon start` failed. Only a
 * refused connection proves the port is free; a timeout is *not* proof of anything (a firewall may drop
 * instead of refuse), so it gets its own answer rather than being reported as either.
 */
function portInUse(port, timeoutMs = 700) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    let settled = false
    const done = (verdict) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(verdict)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done('busy'))
    socket.once('timeout', () => done('unknown'))
    socket.once('error', (error) => done(error?.code === 'ECONNREFUSED' ? 'free' : 'unknown'))
  })
}

async function serviceLayer(apiPort) {
  const ports = await configuredPorts()
  // The two addresses this plugin can be wrong about, so they are searched instead of assumed. The
  // external proxies are read from the daemon's `.env` — the Host environment has those keys stripped
  // (`daemonEnv` removes every `HINDSIGHT_API_*`), so reading `process.env` here named port 9020 no
  // matter what the person configured. The shim's own port wins when it is listening.
  const liveTargets = await connectionTargets()
  // A vendor address is not a local process. Deriving port 443 from `https://vendor/…` and probing
  // `127.0.0.1:443` reported the whole stack as `down` while every process was healthy — the one
  // false alarm the four-layer card must never make. A local (or unset) base is still probed; a
  // remote base becomes its own state, which is a fact to read rather than a fault to fix.
  const llmBase = String(liveTargets.llm.base ?? '').trim()
  // Empty is the engine's own default endpoint — a vendor on the internet — not a local proxy. Treating it
  // as local probed `127.0.0.1:9020` and reported a healthy default install as `down`.
  const llmLocal = llmBase !== '' && isLocalUrl(llmBase)
  const llmPort = portOf(llmBase) ?? 9020
  // The adapter is this plugin’s own process, not a foreign one. `rerankShimPort` is the only truth
  // about where it listens; with no socket there is nothing to probe, and saying so beats probing
  // port 0 and reporting a connection error nobody can act on.
  // Same locality rule as the LLM row: our own adapter always lives on this machine, a recorded vendor
  // URL does not. Deriving port 443 from `https://vendor/…` and probing `127.0.0.1:443` reported a
  // failed adapter as a local connection error nobody could act on.
  const rerankBase = String(liveTargets.rerank.base ?? '').trim()
  const rerankLocal = rerankShimPort !== undefined || rerankBase === '' || isLocalUrl(rerankBase)
  const rerankPort = rerankShimPort ?? (rerankLocal ? (portOf(rerankBase) ?? 0) : 0)
  const [consolePort, controlPort, daemon, llm, rerank] = await Promise.all([
    confirmedPort(ports.ui, '/dashboard'),
    confirmedPort(ports.control, '/'),
    probe(`http://127.0.0.1:${apiPort}/health`),
    llmLocal
      ? probe(`http://127.0.0.1:${llmPort}/health`)
      : Promise.resolve({ state: 'remote', host: hostOfUrl(llmBase) || 'engine default' }),
    rerankPort > 0
      ? probe(`http://127.0.0.1:${rerankPort}/health`)
      : (rerankLocal ? { state: 'down', error: 'not-listening' } : { state: 'remote', host: hostOfUrl(rerankBase) }),
  ])
  return [
    // The `ui` group serves the console page and the control-plane API on one port, from one process.
    // Only the console is reported: a second row for the same process said the same thing twice and
    // doubled every failure.
    { id: 'console', label: 'memory console', port: consolePort.port, path: '/dashboard', managed: 'cli', controllable: true, ...consolePort.probe },
    { id: 'control', label: 'control center', port: controlPort.port, path: '/', managed: 'cli', controllable: true, ...controlPort.probe },
    { id: 'daemon', label: 'Hindsight daemon', port: apiPort, path: '/health', managed: 'cli', controllable: true, ...daemon },
    // A remote vendor has a host, not one of our ports: `port` stays undefined so the row cannot
    // pretend a number on this machine belongs to it.
    { id: 'llm', label: 'LLM proxy', port: llmLocal ? llmPort : undefined, path: '/health', managed: 'external', controllable: false, ...llm },
    // Internal, not controllable: it starts with the plugin and stops with it. `controllable: false` is what
    // keeps a Start/Stop button off a row whose lifecycle belongs to activation.
    { id: 'rerank', label: 'rerank adapter', port: rerankPort > 0 ? rerankPort : undefined, path: '/health', managed: 'plugin', controllable: false, ...rerank },
  ]
}

/** ④ Data layer: can the bank be read, and how much does it hold? */
/**
 * What the queue has been doing, and what it failed on.
 *
 * A memory service that silently drops retains looks identical to a healthy one on the outside: the
 * fact count simply stops growing. The daemon keeps the record (`/operations`), so the status card can
 * report failures the operator would otherwise only find by grepping a megabyte of log — which is
 * exactly how the embedding batch-size fault surfaced.
 */
async function operationSummary(apiPort, bankIds) {
  const totals = { completed: 0, failed: 0, pending: 0, running: 0, other: 0, total: 0, scanned: 0 }
  /** One row per (type, first line of error) so 22 copies of the same 400 read as `×22`. */
  const groups = new Map()
  const results = await Promise.all(bankIds.slice(0, 5).map((bankId) =>
    probe(`http://127.0.0.1:${apiPort}/v1/default/banks/${encodeURIComponent(bankId)}/operations?limit=50`)))
  for (const result of results) {
    if (result.state !== 'ok') continue
    totals.scanned += 1
    const operations = Array.isArray(result.body?.operations) ? result.body.operations : []
    for (const operation of operations) {
      totals.total += 1
      const status = String(operation?.status ?? '').toLowerCase()
      if (status === 'completed' || status === 'failed' || status === 'pending' || status === 'running') totals[status] += 1
      else totals.other += 1
      if (status !== 'failed') continue
      // The message carries a full provider stack; the first line is the part a person acts on.
      const error = String(operation?.error_message ?? '').split('\n')[0].trim().slice(0, 180)
      const type = String(operation?.operation_type ?? operation?.task_type ?? '?')
      const key = `${type}|${error.slice(0, 90)}`
      const seen = groups.get(key)
      if (seen === undefined) groups.set(key, { type, error, count: 1, at: operation?.updated_at })
      else seen.count += 1
    }
  }
  const recent = [...groups.values()]
    .sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')))
    .slice(0, 3)
  return { ...totals, recent }
}

/**
 * Re-queue every failed operation so the worker picks it up again.
 *
 * A failed retain is recoverable — the content is still in the operation's payload — so reporting the
 * number without offering the fix leaves the operator hand-calling the API. `exclude_parents` matters:
 * one batch retain produces a parent and a child row with the same error, and retrying both would run
 * the same work twice.
 */
/**
 * What has to exist before a daemon can run, and what is missing.
 *
 * The wizard's job is not to download anything — `hindsight-embed daemon start` does that itself — but
 * to say which prerequisite is absent *before* the operator waits through a two-minute start that was
 * never going to work. Every row here has a cheap, deterministic check.
 */
export async function prerequisites() {
  const home = homeDir()
  const layout = await storageLayout()
  const installDir = layout !== undefined ? layout.pgInstall : `${home}/.pg0/installation`
  const diskDir = layout !== undefined ? layout.root : home
  const items = []
  // A row states its facts twice: as a ready-made sentence (the fallback every consumer can print) and
  // as a code plus arguments, because this half has no dictionary and the sentence used to be Chinese
  // no matter which language the page was in.
  const add = (id, state, detail, hint, extra) => items.push({ id, state, detail, hint, ...(extra ?? {}) })

  // `uv` installs the same launcher under two names: `uvx` on POSIX and `uvx.exe` on Windows.
  const uvxLocal = [`${home}/.local/bin/uvx`, `${home}/.local/bin/uvx.exe`]
    .find((candidate) => existsSync(candidate))
  // Forward slashes work on every platform Node supports, and they keep the escaping honest.
  const onPath = (process.env.PATH ?? '')
    .split(delimiter)
    .filter((entry) => entry !== '')
    .some((entry) => {
      const base = entry.replace(/[\\/]+$/, '')
      return existsSync(`${base}/uvx`) || existsSync(`${base}/uvx.exe`)
    })
  const hasUv = uvxLocal !== undefined || onPath
  add(
    'uv',
    hasUv ? 'ok' : 'missing',
    // `uvx` is the machine's own uv (a host tool, not this plugin's data), so the row says which binary
    // is actually used and which version it is — 「uvx」 alone invites exactly the question 「这是谁的」.
    // A version and a path are values, not prose, so they join without translation.
    hasUv
      ? [uvVersion(), uvxLocal === undefined ? 'PATH' : uvxLocal.replace(home, '~')].filter(Boolean).join(' · ')
      : '未安装 uvx',
    '先安装 uv（https://docs.astral.sh/uv/），再刷新本页。',
    { detailCode: hasUv ? undefined : 'pre.uv.missing', hintCode: 'pre.uv.hint' },
  )

  // PostgreSQL: pg0 unpacks one directory per server version (18.1.0 here, 162 MB on disk). Its
  // absence is the one step that needs a real download. The location follows `storage.root` when one
  // is set — checking `~/.pg0` on a machine that asked for another root would report a false missing.
  let pgVersions = []
  try {
    pgVersions = (await readdir(installDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
  } catch {
    pgVersions = []
  }
  add(
    'postgres',
    pgVersions.length > 0 ? 'ok' : 'missing',
    pgVersions.length > 0 ? pgVersions.join(', ') : '未安装',
    '首次启动会下载并解包 PostgreSQL 18（约 162 MB）到上面这个目录。',
    {
      detailCode: pgVersions.length > 0 ? undefined : 'pre.pg.missing',
      detailArgs: { path: layout !== undefined ? layout.pgInstall : `${home}/.pg0/installation` },
      hintCode: 'pre.pg.hint',
    },
  )

  // Configuration: `daemon start` validates the whole model config before it reaches the engine or
  // pg0, so this row asks for the same list the install gate asks for. Only presence is checked —
  // a page must never read the values back.
  const { profile, file } = await profileEnvPath()
  const envText = await readText(file)
  const gate = envText === undefined ? [] : await configGate()
  // "no file yet" and "file with empty values" look the same to `dotenv` and need different fixes.
  add(
    'config',
    envText === undefined ? 'missing' : gate.length === 0 ? 'ok' : 'warn',
    envText === undefined
      ? `没有 ${profile}.env`
      : gate.length === 0
        ? `${profile}.env`
        : `${profile}.env 缺 ${gate.map((item) => item.key).join(', ')}`,
    '把三张模型卡的 API 地址、模型 ID、API KEY 填齐（保存密钥），再点「应用到服务」。',
    {
      detailCode: envText === undefined ? 'pre.config.noFile'
        : gate.length === 0 ? undefined
          : 'pre.config.missingKeys',
      detailArgs: {
        profile,
        keys: gate.map((item) => item.key).join(', '),
      },
      hintCode: 'pre.config.hint',
    },
  )

  // Port: a healthy answer means a daemon is already up, which is a state, not a fault. The probe
  // goes to the port the daemon was started with (the `.env`), because that is the number that is
  // either busy or free — the row's value only becomes that port after an Apply.
  const contract = await contractLayer()
  const livePort = liveApiPort(contract)
  const portState = await portInUse(livePort)
  add(
    'port',
    portState === 'busy' ? 'ok' : portState === 'free' ? 'idle' : 'warn',
    portState === 'busy' ? `${livePort} 已被占用`
      : portState === 'free' ? `${livePort} 空闲`
        : `${livePort} 无法确认（连接超时）`,
    livePort === contract.apiPort
      ? '端口被别的程序占用时，换一个「默认服务端口」。'
      : `${contract.apiPort} 是页面上填的值，还没「应用到服务」；现在守护进程用的是 ${livePort}。`,
    {
      detailCode: portState === 'busy' ? 'pre.port.busy'
        : portState === 'free' ? 'pre.port.free' : 'pre.port.unknown',
      detailArgs: { port: livePort },
      hintCode: livePort === contract.apiPort ? 'pre.port.hint' : 'pre.port.intent',
      hintArgs: { intent: contract.apiPort, live: livePort },
    },
  )

  // The engine cache moves with the storage root; without one it is whatever uv already uses (this
  // machine redirects it to E:). Reporting the path turns "5 GB vanished" into a fact.
  const cacheDir = layout !== undefined
    ? layout.uvCache
    : (process.env.UV_CACHE_DIR
      ?? (process.platform === 'win32' ? `${home}/AppData/Local/uv/cache` : `${home}/.cache/uv`))
  add(
    'cache',
    existsSync(cacheDir) ? 'ok' : 'idle',
    cacheDir,
    layout !== undefined
      ? '存储根下的引擎缓存；首个 daemon start 会在这里建出来。'
      : '引擎与解释器缓存在这里；填了存储根就改到根下。',
    {
      hintCode: layout !== undefined ? 'pre.cache.hint.root' : 'pre.cache.hint.home',
      hintArgs: { root: layout !== undefined ? layout.root : '' },
    },
  )

  // The engine: the Python payload `uvx hindsight-embed` installs into the cache. Its presence is
  // what a first start spends two minutes on, so the panel reports it as a component next to
  // PostgreSQL rather than hiding it inside the cache row.
  const engineVersion = String((await patchRowConfig())?.service?.embedVersion ?? '').trim()
  // The same detector the component grid uses: "any archive exists" was true for a cache holding a
  // single unrelated tool, so the two places disagreed about whether the engine was installed.
  const detected = await detectEngineVersion(cacheDir)
  const engineCached = detected !== undefined
  add(
    'engine',
    engineCached ? 'ok' : 'idle',
    engineCached
      ? `${detected === 'unknown' ? '已安装' : 'v' + detected}（已缓存）`
      : `${engineVersion === '' ? '默认版本' : engineVersion}（未缓存）`,
    engineCached
      ? '引擎包已在缓存里，启动 daemon 不再下载。'
      : '首次启动会下载引擎（204 个包，约 1.8 GB 缓存）。',
    {
      detailCode: engineCached
        ? (detected === 'unknown' ? 'pre.engine.cachedUnknown' : 'pre.engine.cached')
        : (engineVersion === '' ? 'pre.engine.uncachedDefault' : 'pre.engine.uncached'),
      detailArgs: { version: detected === undefined ? '' : 'v' + detected },
      hintCode: engineCached ? 'pre.engine.hint.cached' : 'pre.engine.hint.uncached',
    },
  )

  // Disk: PostgreSQL grows; a full volume fails in the middle of a write, not at startup. With a
  // storage root configured the relevant volume is that one — and when it does not exist yet the
  // parent is what has to have room, so fall back to the home volume instead of reporting nothing.
  let freeGb
  const volumes = layout !== undefined ? [diskDir, home] : [home]
  for (const volume of volumes) {
    try {
      const stats = statfsSync(volume)
      freeGb = (stats.bavail * stats.bsize) / 1024 ** 3
      break
    } catch {
      freeGb = undefined
    }
  }
  add(
    'disk',
    freeGb === undefined ? 'unknown' : freeGb >= 1 ? 'ok' : 'warn',
    freeGb === undefined ? '读不到' : `可用 ${freeGb.toFixed(1)} GB`,
    layout !== undefined
      ? `存储根所在卷（${layout.root}）至少要留 1 GB。`
      : '至少留 1 GB 给数据库与预写日志（WAL）。',
    {
      detailCode: freeGb === undefined ? 'pre.disk.unreadable' : 'pre.disk.free',
      detailArgs: { gb: freeGb === undefined ? '' : freeGb.toFixed(1) },
      hintCode: layout !== undefined ? 'pre.disk.hint.root' : 'pre.disk.hint',
      hintArgs: { root: layout !== undefined ? layout.root : '' },
    },
  )

  return { at: new Date().toISOString(), ok: items.every((item) => item.state === 'ok'), profile, items }
}

export async function retryFailedOperations() {
  const contract = await contractLayer()
  // The live port, not the intent: after an edit without Apply the intent port has no daemon, and the
  // answer was `no-bank` on a service that was holding failed retains the whole time.
  const port = liveApiPort(contract)
  const banksResult = await probe(`http://127.0.0.1:${port}/v1/default/banks`)
  const banks = (banksResult.body?.banks ?? [])
    .map((bank) => bank?.bank_id)
    .filter((id) => typeof id === 'string' && id !== '')
    .slice(0, 5)
  if (banks.length === 0) return { ok: false, error: 'no-bank', attempted: 0, attempts: [] }

  const attempts = []
  for (const bankId of banks) {
    const base = `http://127.0.0.1:${port}/v1/default/banks/${encodeURIComponent(bankId)}/operations`
    const list = await probe(`${base}?status=failed&limit=20&exclude_parents=true`)
    for (const operation of list.body?.operations ?? []) {
      const id = operation?.id
      if (typeof id !== 'string' || id === '') continue
      try {
        const response = await fetch(`${base}/${encodeURIComponent(id)}/retry`, {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
        })
        attempts.push({ bank: bankId, operationId: id, type: operation?.operation_type ?? operation?.task_type, ok: response.ok, status: response.status })
      } catch (error) {
        attempts.push({ bank: bankId, operationId: id, type: operation?.operation_type, ok: false, error: String(error?.message ?? error) })
      }
    }
  }
  return {
    ok: attempts.length > 0 && attempts.every((attempt) => attempt.ok),
    banks,
    attempted: attempts.length,
    queued: attempts.filter((attempt) => attempt.ok).length,
    attempts: attempts.slice(0, 12),
  }
}

async function dataLayer(apiPort) {
  const result = await probe(`http://127.0.0.1:${apiPort}/v1/default/banks`)
  const banks = Array.isArray(result.body?.banks) ? result.body.banks : undefined
  if (result.state !== 'ok' || banks === undefined) {
    return { state: 'down', error: result.error ?? `HTTP ${result.status ?? 'refused'}` }
  }
  const facts = banks.reduce((sum, bank) => sum + (typeof bank?.fact_count === 'number' ? bank.fact_count : 0), 0)
  const writes = banks.map((bank) => bank?.last_write_at).filter((value) => typeof value === 'string').sort()
  const bankIds = banks.map((bank) => bank?.bank_id).filter((id) => typeof id === 'string' && id !== '')
  const operations = bankIds.length === 0 ? undefined : await operationSummary(apiPort, bankIds)
  return {
    state: 'ok',
    banks: banks.length,
    facts,
    names: bankIds.slice(0, 5),
    lastWriteAt: writes.length === 0 ? undefined : writes[writes.length - 1],
    operations,
  }
}

/** Parse a profile `.env` into a map; comments and blank lines are skipped. */
function parseEnvFile(text) {
  const values = new Map()
  if (text === undefined) return values
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    values.set(trimmed.slice(0, index).trim(), trimmed.slice(index + 1).trim())
  }
  return values
}

/**
 * The connection targets the four-step test exercises.
 *
 * `overrides` carries the page's draft (`{ llm:{base,model}, embedding:{base,model}, rerank:{base,model} }`),
 * so "edit the model → test it" works before saving. A draft address keeps the key from the same
 * layer it came from: address and key are never mixed (mixing produced a real 401).
 */
async function connectionTargets(overrides = {}) {
  const home = homeDir()
  const daemonProfile = await resolveProfile()
  const env = parseEnvFile(await readText(`${home}/.hindsight/profiles/${daemonProfile}.env`))
  const live = (name) => {
    const value = process.env[name]
    return value !== undefined && value !== '' ? value : undefined
  }
  const stored = (name) => {
    const value = env.get(name)
    return value !== undefined && value !== '' ? value : undefined
  }

  /** Pick one whole group from a single source, so address, model and key always belong together. */
  const group = (spec) => {
    const fromFile = spec.every((name) => stored(name) !== undefined)
    if (fromFile) {
      return { source: 'profile-env', ...Object.fromEntries(spec.map((name) => [spec.field(name), stored(name)])) }
    }
    const fromEnv = spec.every((name) => live(name) !== undefined)
    if (fromEnv) {
      return { source: 'env', ...Object.fromEntries(spec.map((name) => [spec.field(name), live(name)])) }
    }
    return {
      source: 'partial',
      ...Object.fromEntries(spec.map((name) => [spec.field(name), live(name) ?? stored(name)])),
    }
  }

  const llmSpec = Object.assign(
    ['HINDSIGHT_API_LLM_BASE_URL', 'HINDSIGHT_API_LLM_MODEL', 'HINDSIGHT_API_LLM_API_KEY'],
    { field: (name) => (name.endsWith('BASE_URL') ? 'base' : name.endsWith('MODEL') ? 'model' : 'key') },
  )
  const embedSpec = Object.assign(
    ['HINDSIGHT_API_EMBEDDINGS_OPENAI_BASE_URL', 'HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL', 'HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY'],
    { field: (name) => (name.endsWith('BASE_URL') ? 'base' : name.endsWith('MODEL') ? 'model' : 'key') },
  )

  const llm = group(llmSpec)
  const embedding = group(embedSpec)
  // The adapter forwards the model name verbatim, so a Cohere default (rerank-english-v3.0) reaches
  // an upstream that only knows vendor models and 404s. HINDSIGHT_QWEN_RERANK_MODEL — written by the
  // settings page via push() in the tiered-config writer — overrides the inbound name; leave it
  // unset when the upstream really is Cohere. Its three values may come from either layer.
  const rerank = {
    base: live('HINDSIGHT_API_RERANKER_COHERE_BASE_URL') ?? stored('HINDSIGHT_API_RERANKER_COHERE_BASE_URL'),
    model: live('HINDSIGHT_QWEN_RERANK_MODEL') ?? stored('HINDSIGHT_QWEN_RERANK_MODEL') ?? 'rerank',
    key: stored('HINDSIGHT_API_RERANKER_COHERE_API_KEY') ?? 'local-shim',
    source: 'either',
  }

  /** A draft replaces the address, model and key; every value is trimmed (a trailing space in a URL
   *  becomes `/v1%20/models` and looks like a 404 from the provider). */
  const clean = (value) => (typeof value === 'string' ? value.trim() : value)
  const tidy = (current) => ({ ...current, base: clean(current.base), model: clean(current.model), key: clean(current.key) })
  const apply = (current, draft) => {
    if (draft === null || typeof draft !== 'object') return current
    const base = clean(draft.base) !== undefined && clean(draft.base) !== '' ? clean(draft.base) : current.base
    const model = clean(draft.model) !== undefined && clean(draft.model) !== '' ? clean(draft.model) : current.model
    const key = clean(draft.key) !== undefined && clean(draft.key) !== '' ? clean(draft.key) : current.key
    if (base === current.base && model === current.model && key === current.key) return current
    return { ...current, base, model, key, source: 'draft' }
  }

  return {
    llm: apply(tidy(llm), overrides.llm),
    embedding: apply(tidy(embedding), overrides.embedding),
    rerank: apply(tidy(rerank), overrides.rerank),
    daemonProfile,
  }
}

async function callJson(url, init, timeoutMs) {
  const started = Date.now()
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
    const text = await response.text()
    let body
    try {
      body = JSON.parse(text)
    } catch {
      body = undefined
    }
    return { ok: response.ok, status: response.status, ms: Date.now() - started, body, text }
  } catch (error) {
    return { ok: false, ms: Date.now() - started, error: String(error?.cause?.code ?? error?.message ?? error) }
  }
}

const shortList = (items) => (items.length > 4 ? items.slice(0, 4).join(', ') + ' …' : items.join(', '))

/**
 * The ids in a model list that end with the configured name.
 *
 * A gateway often publishes namespaced ids (`deepseek/deepseek-v4.1-flash-fast`) while the model is
 * known by its bare name (`deepseek-v4.1-flash-fast`), so `configured model missing` alone sends the
 * operator hunting through 98 entries for a prefix they cannot guess.
 */
const nearMisses = (ids, wanted) => {
  const tail = String(wanted ?? '').trim().toLowerCase()
  if (tail === '') return []
  const bare = tail.slice(tail.lastIndexOf('/') + 1)
  return ids.filter((id) => String(id).toLowerCase().endsWith(bare)).slice(0, 3)
}

/**
 * Which URL to POST a Cohere-shaped rerank to.
 *
 * The address may already be the endpoint: Cohere's own shape ends in `/v2/rerank`, and a vendor's
 * native shape ends in `/text-rerank/text-rerank`. Appending `/v2/rerank` to either produces a path
 * the server answers with `No static resource …`, which reads like a routing bug rather than a
 * malformed concatenation.
 */
const rerankEndpoint = (base) => {
  const clean = String(base).replace(/\/+$/, '')
  return /[-/]rerank$/i.test(clean) ? clean : `${clean}/v2/rerank`
}

// ---------------------------------------------------------------------------------------------
// The rerank adapter.
//
// Hindsight's `cohere` provider posts a Cohere body (`{query, documents, top_n}`) to `/v2/rerank`.
// Most vendors publish a native shape instead (`{input:{query, documents}, parameters:{top_n}}`,
// measured on /api/v1/services/rerank/text-rerank/text-rerank). Asking a person to translate between
// the two — or to "put a shim in front of it, or switch the mode to rrf" — is asking them to solve a
// problem this plugin created, so the plugin runs the adapter itself:
//
//   config page: the vendor URL, four fields, nothing else
//   .env:        HINDSIGHT_API_RERANKER_COHERE_BASE_URL=http://127.0.0.1:<shim>/v2/rerank
//                HINDSIGHT_RERANK_UPSTREAM=<the vendor URL the person typed>
//
// The adapter sends the native body first and, if the upstream refuses it, retries with the original
// Cohere body — so an upstream that already speaks Cohere works through the same door.
// ---------------------------------------------------------------------------------------------

/** The listening port of the adapter, or undefined when it could not start. */
let rerankShimPort
// The adapter is a service the page can start and stop, so its lifecycle cannot live inside the effect
// that happens to create it. `rerankStop` closes the listener; `rerankSay` is the logger it writes to.
let rerankStop
let rerankSay = () => {}

const isLocalUrl = (value) => /^(?:https?:\/\/)?(?:127\.0\.0\.1|localhost|\[::1\])(?::|\/|$)/i.test(String(value ?? ''))

/** The host of a URL, or the value itself when it is not one — a row has to name what it points at. */
const hostOfUrl = (value) => {
  try {
    return new URL(String(value)).host || String(value)
  } catch {
    return String(value ?? '')
  }
}

/** Turn one Cohere-shaped call into whatever the upstream accepts, and answer in Cohere's shape. */
async function forwardRerank(body, upstreamArg, keyArg) {
  const { file } = await profileEnvPath()
  const env = parseEnvFile(await readText(file))
  const upstream = String(upstreamArg ?? env.get('HINDSIGHT_RERANK_UPSTREAM') ?? '').trim()
  const key = String(keyArg ?? env.get('HINDSIGHT_API_RERANKER_COHERE_API_KEY') ?? '').trim()
  if (upstream === '') return { ok: false, error: 'no-rerank-upstream' }

  /**
   * The model name is forwarded verbatim, and the daemon sends Cohere's default
   * (`rerank-english-v3.0`). An upstream that only knows vendor models (Bailian:
   * qwen3.7-text-rerank / qwen3-rerank / gte-rerank-v2) answers 404 "Model not exist.",
   * which this adapter wraps as 502 and the whole recall path dies.
   *
   * `HINDSIGHT_QWEN_RERANK_MODEL` — already written by the settings page (push() below) but
   * previously only read by the Python shim, never by this adapter — overrides the inbound
   * name. Unset means the inbound name wins, so a real Cohere backend is unaffected.
   */
  const preferredModel = String(env.get('HINDSIGHT_QWEN_RERANK_MODEL') ?? '').trim()

  const native = {
    model: preferredModel || body?.model,
    input: { query: body?.query, documents: body?.documents },
    parameters: { top_n: body?.top_n ?? body?.topN ?? 5, return_documents: false },
  }
  const send = async (payload) => {
    const response = await fetch(upstream, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    })
    return { response, text: await response.text() }
  }

  let attempt = await send(native)
  // An upstream that already speaks Cohere answers the native body with a parameter error; one
  // retry with the body it was given settles which shape it wants.
  if (!attempt.response.ok) {
    const retry = await send(body)
    if (retry.response.ok) attempt = retry
  }
  if (!attempt.response.ok) {
    return { ok: false, error: `upstream HTTP ${attempt.response.status}`, detail: attempt.text.slice(-300) }
  }
  let parsed
  try {
    parsed = JSON.parse(attempt.text)
  } catch {
    return { ok: false, error: 'upstream-not-json', detail: attempt.text.slice(-300) }
  }
  // Native answers nest the rows under `output.results`; Cohere puts them at `results`.
  const rows = Array.isArray(parsed?.results) ? parsed.results : Array.isArray(parsed?.output?.results) ? parsed.output.results : []
  return {
    ok: true,
    body: {
      results: rows.map((row) => ({
        index: row?.index ?? row?.document_index ?? 0,
        relevance_score: row?.relevance_score ?? row?.score ?? 0,
      })),
    },
  }
}

/** Start the adapter on an ephemeral loopback port. Returns a disposer. */
function startRerankShim(say, preferred = []) {
  const server = createServer(async (req, res) => {
    const reply = (status, payload) => {
      const text = JSON.stringify(payload)
      res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) })
      res.end(text)
    }
    // Every service row is probed on one path. The adapter used to accept POST only, so a perfectly
    // healthy one answered 405 to the probe and the page reported it as 「未启动」 — measured twice.
    if ((req.method ?? 'GET').toUpperCase() === 'GET' && (req.url ?? '').split('?')[0] === '/health') {
      reply(200, { ok: true, service: 'rerank-adapter' })
      return
    }
    if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
      reply(405, { error: 'method-not-allowed' })
      return
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    let body = {}
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      if (parsed !== null && typeof parsed === 'object') body = parsed
    } catch {
      reply(400, { error: 'unreadable-body' })
      return
    }
    try {
      const result = await forwardRerank(body)
      if (result.ok !== true) {
        reply(502, { error: result.error, detail: result.detail })
        return
      }
      reply(200, result.body)
    } catch (error) {
      reply(502, { error: String(error?.message ?? error) })
    }
  })
  // A stable port matters: this number is written into the daemon's `.env`, and an ephemeral port
  // changes on every Host restart, leaving the daemon pointed at a corpse (measured: 3997 refused
  // connections while every row on the page said 「已启用」). Preferred ports first, ephemeral last.
  const candidates = [...preferred, 0]
  let attempt = 0
  server.on('error', (error) => {
    attempt += 1
    if (attempt < candidates.length) {
      server.listen(candidates[attempt], '127.0.0.1')
      return
    }
    say('warn', `rerank adapter failed: ${String(error?.message ?? error)}`)
  })
  server.listen(candidates[0], '127.0.0.1', () => {
    rerankShimPort = server.address().port
    say('info', `rerank adapter listening on 127.0.0.1:${rerankShimPort}`)
  })
  return () => {
    rerankShimPort = undefined
    try {
      server.close()
    } catch {
      // Already closed.
    }
  }
}

/**
 * Wait for the adapter socket to report its port, or give up.
 *
 * `server.listen` reports asynchronously, so a `start` that returned before this settled would tell the
 * page 「started」 while `rerankShimPort` is still undefined — and the row would then read as down.
 */
async function waitForShimPort(budgetMs = 3000) {
  const deadline = Date.now() + budgetMs
  while (Date.now() < deadline) {
    if (rerankShimPort !== undefined) return rerankShimPort
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return undefined
}

/**
 * Start the adapter if it is not listening.
 *
 * A closed listener cannot be re-listened, so stopping throws the server away and starting builds a new
 * one — that is what `startRerankShim` returning a disposer means.
 */
async function rerankStart() {
  if (rerankShimPort !== undefined) {
    return { ok: true, id: 'rerank', action: 'start', skipped: 'already-running', port: rerankShimPort }
  }
  const ports = await configuredPorts()
  const preferred = Array.from({ length: 9 }, (_, index) => ports.daemon + 1 + index)
  rerankStop = startRerankShim(rerankSay, preferred)
  const port = await waitForShimPort()
  if (port === undefined) return { ok: false, id: 'rerank', action: 'start', error: 'listen-failed' }
  return { ok: true, id: 'rerank', action: 'start', port }
}


/**
 * The embedding base a call actually works against.
 *
 * Vendor docs publish the *SDK* root (`…/api/v1`), but embeddings live on the OpenAI-compatible
 * prefix (`…/compatible-mode/v1`) — a base copied from the snippet 404s while looking perfectly
 * right. The typed value is tried first; only when it does not answer are its own derived prefixes
 * tried, so a working address is never overwritten.
 */
async function embeddingsAnswers(base) {
  if (String(base ?? '') === '') return false
  try {
    const response = await fetch(`${String(base).replace(/\/+$/, '')}/embeddings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'probe', input: ['ping'] }),
      signal: AbortSignal.timeout(4000),
    })
    // 400/401/403 all prove a route is there; only "no such resource" and a dead host do not.
    return response.status !== 404 && response.status < 500
  } catch {
    return false
  }
}

async function resolveEmbeddingBase(base) {
  const clean = String(base ?? '').trim().replace(/\/+$/, '')
  if (clean === '') return { base: clean, corrected: false }
  const derived = []
  for (const suffix of ['/api/v1', '/api']) {
    if (!clean.endsWith(suffix)) continue
    const origin = clean.slice(0, -suffix.length)
    derived.push(`${origin}/compatible-mode/v1`, `${origin}/v1`)
  }
  if (derived.length === 0) return { base: clean, corrected: false }
  if (await embeddingsAnswers(clean)) return { base: clean, corrected: false }
  for (const candidate of derived) {
    if (await embeddingsAnswers(candidate)) return { base: candidate, corrected: true }
  }
  return { base: clean, corrected: false }
}
/**
 * Which services this plugin can start and stop.
 *
 * Only the three Hindsight components that ship a CLI verb are managed here; the LLM proxy and the
 * rerank shim are the operator's own scripts, so they are reported as `external` and get no control —
 * the plugin must not guess a command line for a process it did not start.
 */
const SERVICE_GROUPS = {
  // The console and the control plane are the same CLI group (`ui`); two rows, one process.
  console: { group: 'ui', label: 'memory console' },
  control: { group: 'control', label: 'control center' },
  plane: { group: 'ui', label: 'control plane' },
  daemon: { group: 'daemon', label: 'Hindsight daemon' },
}

/** Which profile `.env` key holds each service's secret. */
const SECRET_KEYS = {
  llm: 'HINDSIGHT_API_LLM_API_KEY',
  embedding: 'HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY',
  rerank: 'HINDSIGHT_API_RERANKER_COHERE_API_KEY',
}

/** Where the daemon's environment file lives, and what it currently holds (never the values). */
export async function secretStatus() {
  const home = homeDir()
  const profile = await resolveProfile()
  const file = `${home}/.hindsight/profiles/${profile}.env`
  const env = parseEnvFile(await readText(file))
  const targets = {}
  for (const [target, key] of Object.entries(SECRET_KEYS)) {
    const value = env.get(key) ?? ''
    targets[target] = { key, configured: value !== '', length: value.length }
  }
  return { profile, file, targets }
}

/**
 * Write one secret into the daemon's `.env`.
 *
 * That file is what the daemon actually reads (the Host process cannot: DSH scrubs `*_API_KEY` out of
 * its environment), so this is the one place a key can be stored and still take effect. The file is
 * backed up once before the first edit, and only the one line is replaced.
 */
export async function saveSecret(target, value) {
  const key = SECRET_KEYS[target]
  if (key === undefined) return { ok: false, error: 'unknown-target' }
  const trimmed = String(value ?? '').trim()
  if (trimmed === '') return { ok: false, error: 'empty-value' }
  // `.env` is one assignment per line: a pasted multi-line key would not set this variable, it would
  // append whatever followed the newline as extra variables in the daemon's environment.
  if (/[\r\n]/.test(trimmed)) return { ok: false, error: 'invalid-value' }

  const ensured = await ensureProfileEnv()
  const file = ensured.file
  const text = ensured.text
  const profile = (await profileEnvPath()).profile

  const backup = `${file}.bak-before-credential`
  if (!existsSync(backup)) {
    try {
      await copyFile(file, backup)
    } catch {
      // A backup is a courtesy; the edit below is what the caller asked for.
    }
  }

  const lines = text.split(/\r?\n/)
  const index = lines.findIndex((line) => line.startsWith(`${key}=`))
  if (index >= 0) lines[index] = `${key}=${trimmed}`
  else lines.push(`${key}=${trimmed}`)
  await writeFile(file, lines.join('\n'), 'utf8')
  return { ok: true, target, key, length: trimmed.length, file, restarted: false }
}

/** Which daemon-side value each configuration path stands for. */
const DRIFT_FIELDS = {
  'model.provider': ['llm', 'provider'],
  'model.baseUrl': ['llm', 'baseUrl'],
  'model.model': ['llm', 'model'],
  'model.reasoningEffort': ['llm', 'reasoningEffort'],
  'embedding.baseUrl': ['embedding', 'baseUrl'],
  'embedding.model': ['embedding', 'model'],
  'embedding.batchSize': ['embedding', 'batchSize'],
  'rerank.mode': ['rerank', 'mode'],
  'rerank.baseUrl': ['rerank', 'baseUrl'],
}

const readPathOf = (value, path) =>
  path.split('.').reduce((node, key) => (node !== null && typeof node === 'object' ? node[key] : undefined), value)

/**
 * Where the saved intent and the daemon's file disagree.
 *
 * One rule, two readers: the status card renders this directly, and the configuration page compares
 * its in-form draft against `/hindsight/effective`. Keeping the path mapping here means the mapping
 * cannot drift between the two screens.
 *
 * An empty intent is "leave it alone", not "should be empty" — `.env` keeps whatever it had. `0` reads
 * the same way for a count field: the writer turns it into the default, so treating it as a value
 * reported a permanent 「1 处不一致」 (`页面=0 / daemon=20`) that no action could clear.
 */
const blankValue = (value) => {
  const text = String(value ?? '').trim()
  return text === '0' ? '' : text
}

export function configDrift(intent, effective) {
  if (intent === null || typeof intent !== 'object') return undefined
  if (effective === null || typeof effective !== 'object') return undefined
  const out = []
  for (const [path, [group, field]] of Object.entries(DRIFT_FIELDS)) {
    const want = blankValue(readPathOf(intent, path))
    if (want === '') continue
    // `effective` is the daemon's own view, not a copy of the page: `effectiveConfig()` folds
    // reranking's (provider, enabled) pair into the page's `mode` vocabulary there, so this reads a
    // field that always exists rather than re-deriving it and diverging from that function.
    const have = blankValue((effective[group] ?? {})[field])
    if (want === have) continue
    // Reranking's modes each make one field meaningless: `rrf`/`off` never write the Cohere base, and
    // `native` with no address is written as `rrf`. Comparing either against the daemon reported a
    // disagreement on a healthy stack that no Apply could clear.
    const rerankMode = blankValue(readPathOf(intent, 'rerank.mode')) || blankValue(effective.rerank?.mode)
    if (path === 'rerank.baseUrl') {
      if (rerankMode !== '' && rerankMode !== 'native') continue
      // With the adapter in place the daemon's base is a loopback port while the page keeps the vendor
      // URL; the address the person typed is recorded as the upstream, and equality is with that.
      if (blankValue(effective.rerank?.upstream) === want) continue
    }
    if (path === 'rerank.mode' && want === 'native' && have === 'rrf'
      && blankValue(readPathOf(intent, 'rerank.baseUrl')) === '') continue
    out.push({ path, want, have })
  }
  return out
}

/**
 * The values the daemon actually reads, i.e. its profile `.env`.
 *
 * The patch row is *intent*; this file is what the process was started with. Nothing forces the two
 * to agree — the settings page saves the intent and the daemon keeps running on the old file — so the
 * page has to be able to show the effective side instead of presenting intent as if it were live.
 */
const EFFECTIVE_KEYS = {
  llm: {
    provider: 'HINDSIGHT_API_LLM_PROVIDER',
    baseUrl: 'HINDSIGHT_API_LLM_BASE_URL',
    model: 'HINDSIGHT_API_LLM_MODEL',
    reasoningEffort: 'HINDSIGHT_API_LLM_REASONING_EFFORT',
  },
  embedding: {
    provider: 'HINDSIGHT_API_EMBEDDINGS_PROVIDER',
    baseUrl: 'HINDSIGHT_API_EMBEDDINGS_OPENAI_BASE_URL',
    model: 'HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL',
    batchSize: 'HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE',
  },
  rerank: {
    provider: 'HINDSIGHT_API_RERANKER_PROVIDER',
    baseUrl: 'HINDSIGHT_API_RERANKER_COHERE_BASE_URL',
    // The vendor URL this plugin's adapter forwards to. With an adapter in between, the daemon's base
    // is a loopback port, so this is the value the page's own address has to be compared against.
    upstream: 'HINDSIGHT_RERANK_UPSTREAM',
    enabled: 'HINDSIGHT_API_ENABLE_RERANKING',
  },
}

async function profileEnvPath() {
  const home = homeDir()
  const profile = await resolveProfile()
  return { profile, file: `${home}/.hindsight/profiles/${profile}.env` }
}

/** Which reranking rung a provider/enable pair stands for, in the page's own three-value vocabulary. */
function rerankModeOf(provider, enabled) {
  if (String(enabled ?? '').trim().toLowerCase() === 'false') return 'off'
  const name = String(provider ?? '').trim().toLowerCase()
  return name === 'rrf' ? 'rrf' : 'native'
}

/**
 * The configuration this plugin's row holds in the profile's `cordis.patch.yml`.
 *
 * The status card has no `form` props (a detail section is given `subject` only), so the intent side
 * has to be read from the file. This is a reader for **one** known shape — two-space indentation,
 * one level of groups — and it returns `undefined` rather than guessing when the file looks different.
 * A patch a human reformatted should hide the row, not report a false disagreement.
 */
export async function patchRowConfig() {
  const dir = profileDir()
  if (typeof dir !== 'string' || dir === '') return undefined
  const text = await readText(`${dir}/cordis.patch.yml`)
  if (text === undefined) return undefined

  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((line) => /^\s*-\s*id:\s*hindsight-studio\s*$/.test(line))
  if (start < 0) return undefined
  const base = (lines[start].match(/^\s*/) ?? [''])[0].length

  const config = {}
  let inConfig = false
  let currentGroup
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const indent = (line.match(/^\s*/) ?? [''])[0].length
    if (indent <= base) break
    const match = line.match(/^\s*([A-Za-z0-9_.-]+):[ \t]*(.*)$/)
    if (match === null) continue
    const [, key, rest] = match
    // The writer doubles a `'` inside a single-quoted scalar (YAML's own escaping), so the reader has to
    // undo that: without it a value containing an apostrophe read back one quote longer than it was
    // written, the row's own verify failed and the write rolled back — a path could never be stored.
    const value = parseYamlScalar(rest)
    // `name:` and `config:` sit at base+2; groups at base+4; leaves below that.
    if (indent === base + 2) {
      inConfig = key === 'config'
      currentGroup = undefined
      continue
    }
    if (indent === base + 4) {
      if (inConfig) {
        config[key] = {}
        currentGroup = key
      }
      continue
    }
    if (inConfig && currentGroup !== undefined) config[currentGroup][key] = value
  }
  return Object.keys(config).length === 0 ? undefined : config
}

/** Path separator for display: a Windows user should see one separator, not a mix of both. */
const SEP = process.platform === 'win32' ? '\\' : '/'

/** Memoised answer of `documentsDir()`; the registry value cannot change while DSH runs. */
let DOCUMENTS_DIR

/**
 * The user's Documents folder, as Windows reports it.
 *
 * `%USERPROFILE%\Documents` is only the default location and is routinely redirected to another
 * drive (this machine keeps it off the system drive), so asking the shell folder registry value
 * is the only way to land where Explorer actually opens Documents. An empty `Documents` left behind on
 * C: is exactly what makes the naive check wrong.
 */
function documentsDir() {
  // Memoised: this is a synchronous `reg query` (up to 3 s) and `storageLayout()` asks for it from every
  // status / prereqs / components / apply call, where it blocked the Host's event loop each time.
  if (DOCUMENTS_DIR !== undefined) return DOCUMENTS_DIR
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg', [
        'query',
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
        '/v',
        'Personal',
      ], { encoding: 'utf8', timeout: 3000, windowsHide: true })
      const hit = /Personal\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(out)
      if (hit !== null) {
        const raw = hit[1].replace(/%([^%]+)%/g, (whole, name) => process.env[name] ?? whole)
        const dir = raw.replace(/[\\/]+$/, '')
        if (dir !== '' && existsSync(dir)) {
          DOCUMENTS_DIR = dir
          return dir
        }
      }
    } catch {
      // No registry access: fall through to the profile-relative folders.
    }
  }
  const home = homeDir()
  const plain = `${home}${SEP}Documents`
  if (existsSync(plain)) {
    DOCUMENTS_DIR = plain
    return plain
  }
  const redirected = `${home}${SEP}OneDrive${SEP}Documents`
  if (existsSync(redirected)) {
    DOCUMENTS_DIR = redirected
    return redirected
  }
  DOCUMENTS_DIR = plain
  return plain
}

/**
 * Where the daemon's state lives.
 *
 * The default root is `Documents/Hindsight` — a folder a person can find without being told about
 * dot-directories in their profile. An explicit `storage.root` wins; an empty one is not "the
 * upstream default" any more, it is this folder.
 *
 * This is what makes the storage root a real move instead of a stored string. pg0 0.16+ reads
 * `PG0_HOME` (instance state: the database itself) and `PG0_INSTALLATION_DIR` (the unpacked
 * PostgreSQL binaries), and uv reads `UV_CACHE_DIR` / `UV_PYTHON_INSTALL_DIR`. Setting all four
 * lands the database, the binaries and the engine cache under one directory.
 *
 * A root that points somewhere new does **not** migrate existing data — a restart creates the state
 * in the new place, and the old directory is left alone.
 */
async function storageLayout() {
  const config = await patchRowConfig()
  const configured = String(config?.storage?.root ?? '').trim()
  const fallback = `${documentsDir()}${SEP}Hindsight`
  const chosen = (configured === '' ? fallback : configured).replace(/[\\/]+$/, '')
  // Every directory derived from this root is a delete target on uninstall (`removeTree`). A relative
  // path resolves against the Host's cwd and `..` climbs out of whatever was chosen, so both are refused
  // rather than silently aimed somewhere nobody selected.
  const absolute = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(chosen)
  const climbs = chosen.split(/[\\/]/).includes('..')
  const rootInvalid = configured !== '' && (!absolute || climbs)
    ? (absolute ? 'climbs-out' : 'not-absolute')
    : undefined
  // Windows accepts both separators and the page should not echo the one somebody happened to type.
  // On POSIX a backslash is a legal character in a name, so rewriting it would invent directories.
  // A UNC root keeps its leading double separator: collapsing `\\server\share` into `\server\share`
  // turns a network share into a path on the current drive, and every derived directory would move.
  const unc = /^[\\/]{2,}[^\\/]/.test(chosen)
  const normalized = process.platform === 'win32' ? chosen.replace(/[\\/]+/g, SEP) : chosen
  const root = process.platform === 'win32' && unc ? `${SEP}${normalized}` : normalized
  const at = (leaf) => `${root}${SEP}${leaf}`
  return {
    root,
    configured: configured !== '',
    defaultRoot: fallback,
    // Undefined when the configured root is usable; otherwise why it is not, so the destructive verbs can
    // refuse instead of deleting somewhere nobody chose.
    rootInvalid,
    pgHome: at('pg0'),
    pgInstall: at('pg0-installation'),
    uvCache: at('uv-cache'),
    uvPython: at('uv-python'),
    env: {
      PG0_HOME: at('pg0'),
      PG0_INSTALLATION_DIR: at('pg0-installation'),
      UV_CACHE_DIR: at('uv-cache'),
      UV_PYTHON_INSTALL_DIR: at('uv-python'),
    },
  }
}

/**
 * The pg0 instance directory for one profile.
 *
 * pg0 names an instance `hindsight-embed-<profile>`, not `<profile>`: the CLI creates it and the
 * prefix is its own. Deriving that path in two places instead of one is what made `postgres start`
 * look for `<profile>/data` while the wipe above it removed `hindsight-embed-<profile>` — so the
 * verb answered `no-instance` for a server that was installed and running.
 */
const pgInstanceDir = (layout, profile) => `${layout.pgHome}/instances/hindsight-embed-${profile}`

/**
 * The pid of a PostgreSQL server holding this data directory open, or undefined.
 *
 * `postmaster.pid` is written at startup and removed on a clean shutdown, so its presence is the cheap
 * question, and its first line is the pid. A crash leaves the file behind, so the answer is confirmed by
 * asking the OS whether that pid still exists — deleting a live installation’s DLLs, or stopping the
 * wrong process, are both worse than one extra `kill(pid, 0)`.
 */
async function pgRunning(layout, profile) {
  const text = await readText(`${pgInstanceDir(layout, profile)}/data/postmaster.pid`)
  if (text === undefined) return undefined
  const pid = Number(String(text).split(/\r?\n/)[0].trim())
  if (!Number.isFinite(pid) || pid <= 0) return undefined
  try {
    // Signal 0 asks whether the process exists without touching it.
    process.kill(pid, 0)
    return String(pid)
  } catch (error) {
    // EPERM means the process exists but belongs to another account — still a live server, and the
    // uninstall/update guard has to refuse. Swallowing it as "not running" let a POSIX `rm` delete the
    // binaries out from under another user's running PostgreSQL.
    return error?.code === 'EPERM' ? String(pid) : undefined
  }
}

/**
 * Delete a directory tree, answering instead of throwing.
 *
 * `fs.rm` with `force` ignores a *missing* path, not a busy one: on Windows a file mapped by a live
 * process fails with EPERM and all the caller gets is `operation not permitted, unlink '<path>'`. The
 * three outcomes that need different fixes get their own code, so the page can name the fix.
 */
async function removeTree(path) {
  try {
    await rm(path, { recursive: true, force: true })
    return { ok: true }
  } catch (error) {
    const code = String(error?.code ?? '')
    const detail = String(error?.message ?? error)
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { ok: false, error: 'files-in-use', detail }
    return { ok: false, error: 'remove-failed', detail }
  }
}

/**
 * Stop a server by pid, for the case where `pg_ctl` is no longer on disk.
 *
 * A half-finished uninstall can leave `postgres.exe` running while its own `pg_ctl` is gone — measured
 * exactly once, and it left the page with no way to stop anything. `taskkill` without `/F` sends the
 * console close that PostgreSQL treats as a fast shutdown; `/F` is the fallback, and WAL recovery covers
 * the difference.
 */
async function stopByPid(pid, onOutput) {
  // POSIX has no `taskkill`. SIGTERM is the same polite request — PostgreSQL shuts down cleanly on it,
  // and WAL recovery covers the difference if it does not.
  if (process.platform !== 'win32') {
    try {
      process.kill(pid, 'SIGTERM')
      return { ok: true }
    } catch (error) {
      return { ok: false, detail: String(error?.message ?? error) }
    }
  }
  const polite = await runCommand('taskkill', ['/PID', String(pid)], onOutput, 30_000)
  if (polite.ok) return { ok: true }
  const forced = await runCommand('taskkill', ['/F', '/PID', String(pid)], onOutput, 30_000)
  if (forced.ok) return { ok: true, forced: true }
  return { ok: false, detail: lastOutputLine(forced.output) ?? `taskkill exit ${forced.code ?? '?'}` }
}

export async function effectiveConfig() {
  const { profile, file } = await profileEnvPath()
  const env = parseEnvFile(await readText(file))
  const group = (spec) => {
    const out = {}
    for (const [field, key] of Object.entries(spec)) out[field] = env.get(key) ?? ''
    return out
  }
  const llm = group(EFFECTIVE_KEYS.llm)
  const embedding = group(EFFECTIVE_KEYS.embedding)
  const rerank = group(EFFECTIVE_KEYS.rerank)
  const layout = await storageLayout()
  return {
    at: new Date().toISOString(),
    profile,
    file,
    llm,
    embedding,
    rerank: { ...rerank, mode: rerankModeOf(rerank.provider, rerank.enabled) },
    // The page needs the default root to say what an empty box means, and the effective one to say
    // what the daemon will actually use.
    storage: {
      root: layout.root,
      defaultRoot: layout.defaultRoot,
      configured: layout.configured,
      pgInstall: layout.pgInstall,
      uvCache: layout.uvCache,
    },
  }
}

/**
 * The `.env` lines a patch configuration implies.
 *
 * `undefined` means "leave the file alone"; the empty string means "remove the line so the daemon
 * falls back to its own default" (writing `KEY=` and writing nothing are the same to Hindsight, but
 * only one of them survives a human reading the file).
 */
function applyWrites(config) {
  const pairs = []
  const push = (key, value) => {
    if (value === undefined || value === null) return
    pairs.push([key, String(value).trim()])
  }
  const model = config?.model ?? {}
  const embedding = config?.embedding ?? {}
  const rerank = config?.rerank ?? {}
  const service = config?.service ?? {}
  const mode = String(rerank.mode ?? 'native').trim().toLowerCase()

  // The port the page shows has to be the port the daemon binds, or every probe elsewhere on the
  // page is aimed at a number nobody configured.
  const apiPort = Number(service.apiPort)
  push('HINDSIGHT_API_PORT', Number.isFinite(apiPort) && apiPort > 0 ? String(Math.trunc(apiPort)) : undefined)

  push('HINDSIGHT_API_LLM_PROVIDER', model.provider)
  push('HINDSIGHT_API_LLM_BASE_URL', model.baseUrl)
  push('HINDSIGHT_API_LLM_MODEL', model.model)
  push('HINDSIGHT_API_LLM_REASONING_EFFORT', model.reasoningEffort)
  push('HINDSIGHT_API_LLM_STRICT_SCHEMA', model.strictSchema)
  push('HINDSIGHT_API_LLM_OPENAI_COMPATIBLE_JSON_MODE', model.jsonMode)

  // The plugin only offers an OpenAI-compatible embedding shape, so the provider is not a field.
  push('HINDSIGHT_API_EMBEDDINGS_PROVIDER', 'openai')
  push('HINDSIGHT_API_EMBEDDINGS_OPENAI_BASE_URL', embedding.baseUrl)
  push('HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL', embedding.model)
  // Vendors cap inputs per request (Bailian 20, OpenAI 100) and an oversized batch fails the whole
  // call with 400, so this is a run parameter, not a tuning knob. Empty or 0 means "the default",
  // and the default is the smallest vendor ceiling that every endpoint accepts.
  const batchSize = Number(embedding.batchSize)
  const batch = Number.isFinite(batchSize) && batchSize > 0 ? Math.trunc(batchSize) : DEFAULT_BATCH_SIZE
  push('HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE', String(batch))

  // The adapter forwards this name to the vendor and the connection test reads the same key back
  // (`HINDSIGHT_QWEN_RERANK_MODEL`), so not writing it made 「重排模型」 a field with no effect and the
  // test exercised a made-up name.
  const rerankModel = String(rerank.model ?? '').trim()
  const provider = (name) => {
    push('HINDSIGHT_API_RERANKER_PROVIDER', name)
    if (rerankModel !== '') push('HINDSIGHT_QWEN_RERANK_MODEL', rerankModel)
  }
  if (mode === 'off') {
    push('HINDSIGHT_API_ENABLE_RERANKING', 'false')
    push('HINDSIGHT_RERANK_UPSTREAM', '')
  } else {
    push('HINDSIGHT_API_ENABLE_RERANKING', 'true')
    const base = String(rerank.baseUrl ?? '').trim()
    if (mode === 'rrf' || base === '') {
      // Local fusion needs no model and no address: the honest default when nothing was typed.
      provider('rrf')
      push('HINDSIGHT_RERANK_UPSTREAM', '')
    } else if (isLocalUrl(base) || rerankShimPort === undefined) {
      // Already a local Cohere-shaped shim, or the adapter could not start: point at what was typed.
      provider('cohere')
      push('HINDSIGHT_API_RERANKER_COHERE_BASE_URL', base)
      push('HINDSIGHT_RERANK_UPSTREAM', '')
    } else {
      // A remote vendor URL: the adapter translates Cohere ↔ native, so the person keeps typing the
      // address from the vendor's documentation and nothing else changes.
      provider('cohere')
      // The documented `.env` shape is the endpoint (`…/v2/rerank`), not the bare origin. The adapter
      // answers a POST on any path, so both work — but the value a person reads in that file has to be
      // the same shape the comment above documents, or comparing it with `HINDSIGHT_RERANK_UPSTREAM`
      // says nothing.
      push('HINDSIGHT_API_RERANKER_COHERE_BASE_URL', rerankEndpoint(`http://127.0.0.1:${rerankShimPort}`))
      push('HINDSIGHT_RERANK_UPSTREAM', base)
    }
  }
  return pairs
}

/** Replace, append or delete single `KEY=value` lines, reporting which keys moved. */
function setEnvLines(text, pairs) {
  const lines = String(text).split(/\r?\n/)
  const changed = []
  const unchanged = []
  for (const [key, value] of pairs) {
    const index = lines.findIndex((line) => line.startsWith(`${key}=`))
    if (value === '') {
      if (index >= 0) {
        lines.splice(index, 1)
        changed.push(key)
      } else {
        unchanged.push(key)
      }
      continue
    }
    if (index >= 0) {
      const next = `${key}=${value}`
      if (lines[index] === next) {
        unchanged.push(key)
        continue
      }
      lines[index] = next
      changed.push(key)
      continue
    }
    lines.push(`${key}=${value}`)
    changed.push(key)
  }
  return { text: lines.join('\n'), changed, unchanged }
}

/**
 * Write the patch configuration into the daemon's `.env` — the one place a value can be stored and
 * still take effect, because the Host never sees the daemon's environment.
 */
/**
 * The profile `.env`, created when it does not exist yet.
 *
 * A clean install has no such file, and both "fill in your keys" and "apply" used to refuse with
 * `profile-env-missing` — which makes a fresh machine impossible to set up from the page. The skeleton
 * carries the API port, because the daemon would otherwise fall back to its own default (9077) while
 * every probe in this plugin watches the configured one.
 */
async function ensureProfileEnv() {
  const { file } = await profileEnvPath()
  const existing = await readText(file)
  if (existing !== undefined) return { file, text: existing, created: false }

  const config = await readJson(`${homeDir()}/.hindsight/coding-agent.json`)
  const port = Number(config?.apiPort)
  const skeleton = [
    '# Created by dsh-hindsight-studio. Hindsight reads this file at daemon start.',
    `HINDSIGHT_API_PORT=${Number.isFinite(port) && port > 0 ? port : DEFAULT_API_PORT}`,
    '',
  ].join('\n')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, skeleton, 'utf8')
  return { file, text: skeleton, created: true }
}

export async function applyConfig(config = {}) {
  const ensured = await ensureProfileEnv()
  const file = ensured.file
  const { profile } = await profileEnvPath()
  const text = ensured.text
  // A vendor root that has no `/embeddings` under it is the one address mistake this plugin can
  // detect and repair by itself, so the person does not have to learn about compatible-mode prefixes.
  const embedding = config?.embedding ?? {}
  const resolved = await resolveEmbeddingBase(embedding.baseUrl)
  const wanted = resolved.corrected
    ? { ...config, embedding: { ...embedding, baseUrl: resolved.base } }
    : config
  const pairs = applyWrites(wanted)
  if (pairs.length === 0) return { ok: false, error: 'nothing-to-apply', file }

  const next = setEnvLines(text, pairs)
  const corrected = resolved.corrected ? { embedding: { baseUrl: resolved.base } } : undefined
  // `writeRowConfig` resolves `{ ok: false }` — it does not throw — so the old try/catch reported nothing.
  // And the repair belongs on the no-change path too: that path *is* the second apply after a failed
  // intent write, which is the case that leaves the drift stuck.
  const repairIntent = async () => {
    if (corrected === undefined) return undefined
    const written = await writeRowConfig({ 'embedding.baseUrl': corrected.embedding.baseUrl })
    return written !== null && typeof written === 'object' ? written : { ok: false, error: 'no-result' }
  }
  if (next.changed.length === 0) {
    return { ok: true, profile, file, changed: [], unchanged: next.unchanged, written: false, corrected, intentWrite: await repairIntent() }
  }
  const backup = `${file}.bak-before-apply`
  // Always the state just before this write, for the same reason as the row backup above.
  try {
    await copyFile(file, backup)
  } catch {
    // A backup is a courtesy; the write below is what the caller asked for.
  }
  await writeFile(file, next.text, 'utf8')
  return {
    ok: true, profile, file, changed: next.changed, unchanged: next.unchanged, written: true, corrected,
    intentWrite: await repairIntent(),
  }
}

/** Wait until the daemon stops answering on its port, so a restart cannot start onto a live socket. */
/**
 * Wait until the daemon stops answering health.
 *
 * `/health`, not `/`: a daemon that is alive but busy can fail a root probe (that is exactly why the
 * CLI's own `stop()` decides by port ownership instead of by HTTP). Probing the wrong path made this
 * helper declare "closed" while the process was still shutting down, so the restart could race it.
 */
async function waitPortClosed(port, budgetMs = 30_000) {
  const deadline = Date.now() + budgetMs
  while (Date.now() < deadline) {
    try {
      // Any answer proves something still owns the port, including a 5xx: a daemon that is shutting
      // down answers 503 while it drains, and treating that as "closed" started the replacement onto a
      // socket the old process had not released yet. Only a refused connection means closed.
      await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1_000) })
    } catch {
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return false
}

/**
 * Apply the configuration and restart the daemon so it reads the new file.
 *
 * A `.env` edit is inert until the process is replaced; leaving that step to the operator is how the
 * page ends up showing a model the daemon never loaded.
 */
export async function applyAndRestart(config = {}) {
  // Read the port the daemon binds **before** the file is rewritten. `applyConfig` writes the new
  // `HINDSIGHT_API_PORT`, so every later `contractLayer()` reports the *new* number — and waiting for
  // a port nothing has ever listened on returns instantly, which is how this start raced the very
  // process it was meant to replace. `envPort` is what the running daemon was started with, the same
  // value every probe in this file prefers.
  const before = await contractLayer()
  const livePort = Number(before.envPort) > 0 ? Number(before.envPort) : before.apiPort
  const applied = await applyConfig(config)
  if (!applied.ok) return applied
  // The page owns where the upstream plugin points as well, so an apply completes that too — including
  // the run where `.env` did not change, because the pointing lives in another file. The strict form
  // is right here: pressing Apply *is* the decision, while the automatic path keeps its cautious rules
  // (it never reverses a target the person set by hand).
  // A no-op apply still completes the pointing, because that lives in another file and the run where
  // `.env` did not change is exactly the run that only fixes it.
  if (applied.changed.length === 0) {
    let attach
    try {
      attach = await attachUpstream()
    } catch (error) {
      attach = { ok: false, error: String(error?.message ?? error) }
    }
    return { ...applied, attach, restart: { skipped: 'nothing-changed' }, effective: await effectiveConfig() }
  }
  const stop = await serviceAction('daemon', 'stop')
  const closed = await waitPortClosed(livePort)
  // A first `daemon start` unpacks PostgreSQL (~162 MB) and can sit there for minutes inside one
  // HTTP request. When the component is not there yet the honest answer is that fact — installing a
  // component belongs to the component grid, which reports progress while it happens.
  const layout = await storageLayout()
  const pgReady = await hasSubdirectory(layout.pgInstall)
  // A start onto a socket the old process still owns is a coin flip: it may take the port and leave
  // two daemons running, or refuse outright. Waiting is what makes this a restart instead of a race.
  const start = !closed
    ? { ok: false, error: 'port-busy' }
    : pgReady ? await serviceAction('daemon', 'start') : { ok: false, error: 'postgres-missing' }
  // The port may just have changed, and the upstream plugin would then keep knocking on the old one —
  // a silent failure. Refreshing it here is completing this action's own consequence; a `cloud` or a
  // deliberately foreign target is left alone (see `attachUpstream`).
  // Only after the daemon is really back: the pointing names its port, so writing it before the
  // restart left `coding-agent.json` addressing a port nothing served whenever the start failed.
  let attach
  if (start.ok === true) {
    try {
      attach = await attachUpstream()
    } catch (error) {
      attach = { ok: false, error: String(error?.message ?? error) }
    }
  }
  // `output` is what explains a non-zero exit; dropping it left the page saying "the restart failed"
  // and nothing else.
  const pick = (result) => ({
    ok: result?.ok === true,
    code: result?.code,
    error: result?.error,
    tail: lastOutputLine(result?.output),
  })
  return {
    ...applied,
    attach,
    restart: { stop: pick(stop), portClosed: closed, start: pick(start) },
    effective: await effectiveConfig(),
  }
}

/** Whether a directory exists and holds at least one entry that could be an installation. */
async function hasSubdirectory(path) {
  try {
    return (await readdir(path, { withFileTypes: true })).some((entry) => entry.isDirectory())
  } catch {
    return false
  }
}

/** The last non-empty line of a command's output — the only part that says why it failed. */
function lastOutputLine(text) {
  const lines = String(text ?? '').split(/\r\n|\r|\n/).map((line) => line.trim()).filter((line) => line !== '')
  return lines.length === 0 ? undefined : lines[lines.length - 1].slice(0, 200)
}


function uvxPath() {
  // Same launcher, two names; `uvx` on PATH is the fallback when no local copy exists.
  const local = [`${homeDir()}/.local/bin/uvx`, `${homeDir()}/.local/bin/uvx.exe`]
    .find((candidate) => existsSync(candidate))
  return local ?? 'uvx'
}

/** The uv version behind `uvx`, cached for the life of the process (it does not change on its own). */
let UV_VERSION
function uvVersion() {
  if (UV_VERSION !== undefined) return UV_VERSION
  try {
    const text = execFileSync(uvxPath(), ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true })
    const hit = /(\d+\.\d+\.\d+\S*)/.exec(String(text))
    UV_VERSION = hit === null ? undefined : hit[1]
  } catch {
    UV_VERSION = undefined
  }
  return UV_VERSION
}

/**
 * The environment a daemon gets: the profile `.env`, and nothing inherited that could outrank it.
 *
 * DSH scrubs `*_API_KEY` from the Host environment but leaves the address variables, so a daemon
 * spawned from here would inherit `HINDSIGHT_API_LLM_BASE_URL` and friends — and an inherited value
 * wins over `.env` (measured: the daemon logged `base_url=http://127.0.0.1:9020/v1` while `.env` said
 * Bailian). Every `HINDSIGHT_API_*` key is therefore dropped and re-derived from the file, which makes
 * the file the single source of truth and the Apply button actually mean something.
 */
export async function daemonEnv() {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('HINDSIGHT_API_')) env[key] = value
  }
  const { file } = await profileEnvPath()
  const profile = parseEnvFile(await readText(file))
  for (const [key, value] of profile) {
    if (key.startsWith('HINDSIGHT_') && value !== '') env[key] = value
  }
  // A configured storage root overrides the machine defaults for everything that can move. Set after
  // the inherited environment so the page wins over a `UV_CACHE_DIR` the machine happens to export.
  const layout = await storageLayout()
  if (layout !== undefined) Object.assign(env, layout.env)
  return env
}

/**
 * The engine version an argv will ask uvx for.
 *
 * Extracted so the rule can be tested without spawning uvx. Order: the page's own field wins; an explicit
 * "get the newest" verb (`preferLatest`) beats the pin in `coding-agent.json`, because that pin is written
 * by `attachUpstream()` from the engine **already on disk** — honouring it in the update verb re-installs
 * exactly what is there and reports success.
 */
export function resolveEngineVersion({ rowVersion = '', configVersion = '', preferLatest = false, ignoreRow = false } = {}) {
  // The shape must accept what the detector can return: PEP 440 allows a no-separator pre-release
  // (`2.0.0rc1`), and rejecting it made a start of a perfectly installed engine fail with `invalid-version`.
  const pattern = /^\d+(?:\.\d+)*(?:[a-zA-Z][a-zA-Z0-9.]*|[.+-][0-9A-Za-z.-]+)?$/
  const row = String(rowVersion).trim()
  // `ignoreRow` is for the update verb alone, and it exists because of an ordering trap: the page field
  // wins over `preferLatest` below, so with `embedVersion: 1.2.1` in the row the update verb asked uvx for
  // 1.2.1, reinstalled it, and reported success — an update that changed nothing. The verb means "move to
  // the newest engine", so it is the one caller allowed to look past the field it is about to rewrite.
  // Deliberately NOT folded into `preferLatest`: that flag's precedence is asserted by this repository's
  // own gate (`rowVersion` beats `preferLatest`), and weakening it would let a plain start ignore the field.
  if (ignoreRow === true) return { version: 'latest' }
  // An explicit page value is the operator's decision — it wins over "latest" and over the pin.
  if (row !== '') return pattern.test(row) ? { version: row } : { version: 'latest', invalid: row }
  if (preferLatest === true) return { version: 'latest' }
  const pinned = String(configVersion).trim()
  // A pin that is not a version (a typo like `v1.2.3`) must not silently become an upgrade: it is refused
  // by the caller instead, so the person sees their own value being wrong.
  if (pinned === '') return { version: 'latest' }
  return pattern.test(pinned) ? { version: pinned } : { version: 'latest', invalid: pinned }
}

/**
 * Record the engine version actually installed into `coding-agent.json.embedVersion`.
 *
 * The engine install verb asks uvx for `latest`, so after it succeeds the pin still names the *previous*
 * engine — and every later plain start (the Start button, `warmUpAll`, `applyAndRestart`) rebuilds that
 * older one, silently downgrading the engine while the page reports the newest archive as installed.
 */
async function pinEngineVersion() {
  const file = `${homeDir()}/.hindsight/coding-agent.json`
  const current = (await readJson(file)) ?? {}
  const layout = await storageLayout()
  const engine = await detectEngineVersion(layout.uvCache)
  if (engine === undefined || engine === 'unknown') return { ok: false, error: 'unknown-engine' }
  if (current.embedVersion === engine) return { ok: true, unchanged: true, embedVersion: engine }
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify({ ...current, embedVersion: engine }, null, 2)}\n`, 'utf8')
  } catch (error) {
    return { ok: false, error: 'write-failed', detail: String(error?.message ?? error) }
  }
  return { ok: true, embedVersion: engine }
}

/**
 * Run one `<group> start|stop` through `hindsight-embed`.
 *
 * The CLI forks the real process and exits, so this waits for a short-lived command rather than
 * owning the service. Output is truncated to the tail: it is diagnostics for the page, not a log.
 */
/** Rolling record of long-running CLI work, so a two-minute first start can show progress. */
const JOBS = new Map()
const JOB_KEEP = 8

/**
 * Keep the newest `JOB_KEEP` records, never dropping one that is still running.
 *
 * Eviction used to be size-only and in insertion order, so a multi-minute first install could be
 * evicted mid-run: the page's poller then read `unknown-job` while the child kept unpacking.
 */
function evictJobs() {
  for (const [key, entry] of JOBS) {
    if (JOBS.size <= JOB_KEEP) break
    if (entry?.state === 'running') continue
    JOBS.delete(key)
  }
}

/**
 * Run one service verb, reporting output as it arrives.
 *
 * Split out from `serviceAction` because a first `daemon start` downloads and unpacks PostgreSQL and
 * the engine — minutes of work whose only evidence is this stream. The timeout is set per verb for the
 * same reason: 10 minutes for a start, one for a stop.
 */
async function serviceSpawn(id, action, onOutput, options = {}) {
  const spec = SERVICE_GROUPS[id]
  if (spec === undefined) return { ok: false, id, action, error: 'unknown-service' }
  if (action !== 'start' && action !== 'stop') return { ok: false, id, action, error: 'unknown-action' }

  const config = await readJson(`${homeDir()}/.hindsight/coding-agent.json`)
  // The page's own field is the request; `coding-agent.json` is only where the version is recorded after
  // a start. Reading the file first made 「引擎版本」 inert — the page said one number and uvx ran another.
  const rowVersion = String((await patchRowConfig())?.service?.embedVersion ?? '').trim()
  const resolved = resolveEngineVersion({
    rowVersion,
    configVersion: typeof config?.embedVersion === 'string' ? config.embedVersion : '',
    preferLatest: options?.preferLatest === true,
    ignoreRow: options?.ignoreRow === true,
  })
  // Not a version anywhere: refuse and name it, rather than quietly fetching `latest` because of a typo.
  if (resolved.invalid !== undefined) {
    return { ok: false, id, action, error: 'invalid-version', value: resolved.invalid }
  }
  const version = resolved.version
  const profile = await resolveProfile()
  const argv = [uvxPath(), `hindsight-embed@${version}`, '-p', profile, spec.group, action]
  if (spec.group === 'control' && action === 'start') argv.push('--no-open')
  // The console and the control center take their port as a flag; the daemon takes it from the profile
  // `.env`. Only pass a flag when the page asked for a non-default port, so an empty field keeps
  // whatever the CLI considers normal.
  if (action === 'start' && (spec.group === 'ui' || spec.group === 'control')) {
    const ports = await configuredPorts()
    const wanted = spec.group === 'ui' ? ports.uiConfigured : ports.controlConfigured
    if (wanted !== undefined) argv.push('--port', String(wanted))
  }
  // Only the daemon reads the model/embedding/reranker settings; the other verbs are short-lived.
  // The copy matters: the shared `process.env` must not gain these keys for every later child. And
  // the unbuffered pair is what makes progress arrive at all — a Python child writing to a pipe is
  // block-buffered, so a first install that prints its download steps stayed silent for minutes and
  // the page could only show a bare "engine install:" prefix.
  const env = {
    // Every verb gets the scrubbed environment, not only `daemon`: `hindsight-embed console|control start`
    // calls `ensure_daemon_running()` internally, so a daemon started from those buttons would otherwise
    // inherit the Host's `HINDSIGHT_API_*` addresses — and an inherited value outranks the profile `.env`,
    // which is exactly what `daemonEnv()` exists to prevent.
    ...(await daemonEnv()),
    PYTHONUNBUFFERED: '1',
    PYTHONIOENCODING: 'utf-8',
  }

  // The CLI prints the control center's URL with its access token; neither the page nor the log may
  // ever receive it.
  const redact = (text) =>
    text
      .replace(/([?&]token=)[^\s&"']+/gi, '$1***')
      .replace(/((?:api[_-]?key|apikey|authorization)\s*[:=]\s*)\S+/gi, '$1***')

  return await new Promise((resolve) => {
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve({ id, action, at: new Date().toISOString(), command: argv.slice(1).join(' '), ...result })
    }
    let child
    try {
      child = spawn(argv[0], argv.slice(1), {
        cwd: homeDir(),
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ ok: false, error: String(error?.message ?? error) })
      return
    }
    let output = ''
    const collect = (chunk) => {
      const text = redact(chunk.toString('utf8'))
      if (output.length < 16_000) output += text
      onOutput(text)
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    const budget = action === 'start' ? 600_000 : 60_000
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // The command already exited; nothing to stop.
      }
      finish({ ok: false, error: `timeout after ${Math.round(budget / 1000)}s`, output: output.slice(-2000) })
    }, budget)
    child.on('error', (error) => {
      clearTimeout(timer)
      finish({ ok: false, error: String(error?.message ?? error) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      finish({ ok: code === 0, code, output: output.slice(-2000).trim() })
    })
  })
}

/** Start or stop one service and wait for it — the shape the status card used before jobs existed. */
export async function serviceAction(id, action) {
  return await serviceSpawn(id, action, () => {})
}

/** Same work, answered immediately with a job id the page can poll. */
/** The component verbs as jobs, so a two-minute install has somewhere to report progress. */
export async function componentActionJob(target, action, options = {}) {
  const jobId = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const job = { id: jobId, component: target, action, state: 'running', output: '', startedAt: new Date().toISOString() }
  JOBS.set(jobId, job)
  evictJobs()

  componentAction(target, action, (text) => {
    job.output = (job.output + text).slice(-6000)
  }, options)
    .then((result) => {
      job.state = result.ok === true ? 'done' : 'failed'
      job.ok = result.ok === true
      job.code = result.code
      job.error = result.error
      // A refusal carries its own evidence (which config items are still empty) and the page phrases
      // the sentence, so the list has to survive the trip through the job record.
      job.keys = result.keys
      job.missing = result.missing
      job.wipedData = result.wipedData
      job.skipped = result.skipped
      // A refusal that names the blocker has to survive the trip through the job record, or the page can
      // only print the code.
      job.pid = result.pid
      job.path = result.path
      job.detail = result.detail
      job.finishedAt = new Date().toISOString()
    })
    .catch((error) => {
      job.state = 'failed'
      job.ok = false
      job.error = String(error?.message ?? error)
      job.finishedAt = new Date().toISOString()
    })

  return { ok: true, jobId }
}

export async function serviceActionJob(id, action) {
  if (SERVICE_GROUPS[id] === undefined) return { ok: false, error: 'unknown-service' }
  const jobId = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`
  const job = { id: jobId, service: id, action, state: 'running', output: '', startedAt: new Date().toISOString() }
  JOBS.set(jobId, job)
  evictJobs()

  serviceSpawn(id, action, (text) => {
    job.output = (job.output + text).slice(-6000)
  })
    .then((result) => {
      job.state = result.ok === true ? 'done' : 'failed'
      job.ok = result.ok === true
      job.code = result.code
      job.error = result.error
      job.finishedAt = new Date().toISOString()
    })
    .catch((error) => {
      job.state = 'failed'
      job.ok = false
      job.error = String(error?.message ?? error)
      job.finishedAt = new Date().toISOString()
    })
  return { ok: true, jobId }
}

export function jobState(jobId) {
  const job = JOBS.get(String(jobId ?? ''))
  return job === undefined ? { ok: false, error: 'unknown-job' } : { ok: true, job }
}

/**
 * Where a service's page actually lives, including the token some of them need.
 *
 * The control center prints its URL with an access token and refuses to serve without one, so a bare
 * `http://127.0.0.1:7878/` answers 「No access token yet」. The token is on disk (the CLI writes
 * `~/.hindsight/control.token`), and it is the Host — not the page — that reads it and answers with a
 * redirect: the browser gets the address it needs, the panel never sees the token, and neither does
 * any log this plugin writes.
 */
async function openTarget(id) {
  const ports = await configuredPorts()
  if (id === 'console') {
    // Three states a reader has to be able to tell apart, because they need three different actions:
    // no engine (go install it), engine but nothing listening (start it), and a live page. An address
    // alone collapses all three into one blank frame, which is what the panel used to show.
    const layout = await storageLayout()
    const engine = await detectEngineVersion(layout.uvCache)
    const found = await confirmedPort(ports.ui, '/dashboard')
    return {
      // The same search the status card does, so the frame and the row cannot name two different
      // ports: `running` is now true of the address the frame is actually given.
      url: `http://127.0.0.1:${found.port}/dashboard`,
      engine: engine !== undefined,
      running: found.probe.state === 'ok',
    }
  }
  if (id === 'control') {
    const token = String((await readText(`${homeDir()}/.hindsight/control.token`)) ?? '').trim()
    // The same confirmation the status row uses: the CLI moves up when its preferred port is taken, so
    // opening the derived number while the row names the confirmed one sends people to a dead address —
    // and the token makes that look like an access problem rather than a wrong port.
    const found = await confirmedPort(ports.control, '/')
    return { url: `http://127.0.0.1:${found.port}/${token === '' ? '' : `?token=${encodeURIComponent(token)}`}`, secret: true }
  }
  return undefined
}

/**
 * Hand a URL to the operating system's default browser.
 *
 * The renderer's `window.open` is answered by the shell's window-open handler, which drops it, so an
 * "open externally" click from the panel can only be honoured here. Detached on purpose: the launcher
 * must not become a child this plugin has to reap.
 */
function launchExternal(target) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { detached: true, stdio: 'ignore' }).unref()
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref()
    }
    return true
  } catch {
    return false
  }
}

/** The four-step connectivity test.
 *
 * Each step runs even when the previous one failed, because the point is a per-hop diagnosis, not a
 * stop-at-first-error check. Only the last 200 characters of an upstream error body are reported.
 */
export async function runConnectionTests(overrides = {}) {
  const targets = await connectionTargets(overrides)
  const steps = []

  // 1 — the model list: is the configured model name present at all?
  const llmBase = targets.llm.base
  const models = llmBase === undefined
    ? { ok: false, error: 'no LLM base URL configured' }
    : await callJson(`${llmBase.replace(/\/+$/, '')}/models`, {
        headers: { authorization: `Bearer ${targets.llm.key ?? ''}`, accept: 'application/json' },
      }, 10_000)
  const modelIds = Array.isArray(models.body?.data) ? models.body.data.map((item) => item?.id).filter(Boolean) : []
  // Cloudflare in front of some gateways rejects non-browser agents by user-agent fingerprint; the
  // body says `error code: 1010`, which looks like an auth failure but is not one.
  const cloudflareBanned = /error code:?\s*1010/i.test(models.text ?? '')
  steps.push({
    id: 'models',
    label: 'model list',
    // A reachable endpoint that lists no model by the configured name is not a working hop: the
    // address is right and the value is wrong, which is a different fix from an unreachable one.
    state: models.ok
      ? modelIds.length === 0 || modelIds.includes(targets.llm.model) ? 'ok' : 'warn'
      : 'down',
    detail: models.ok
      ? `[${targets.llm.source}] ${modelIds.length} model(s): ${shortList(modelIds)}${
        modelIds.includes(targets.llm.model)
          ? ' · configured model present'
          : (() => {
            const near = nearMisses(modelIds, targets.llm.model)
            return near.length === 0
              ? ' · configured model missing'
              : ` · configured model missing — the same name is published as ${near.join(', ')}`
          })()
      }`
      : cloudflareBanned
        ? `[${targets.llm.source}] HTTP ${models.status} · Cloudflare UA ban (error code 1010) — this gateway rejects non-browser agents; route the call through a local passthrough proxy`
        : `[${targets.llm.source}] ${models.error ?? `HTTP ${models.status} ${(models.text ?? '').slice(-200)}`}`,
    ms: models.ms,
  })

  // 2 — chat: 200 with content, and how much the model spent on reasoning (the "thinking eats the
  //     whole token budget" trap shows up here as empty content with reasoning tokens spent).
  //     When that happens the step probes the two accepted spellings of `reasoning_effort`
  //     (`off` on commandcode, `none` on Bailian) and reports which one produced content.
  const chatOnce = async (effort) => {
    if (llmBase === undefined) return { ok: false, error: 'no LLM base URL configured' }
    const payload = {
      model: targets.llm.model,
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 32,
      ...(effort === undefined ? {} : { reasoning_effort: effort }),
    }
    return callJson(`${llmBase.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${targets.llm.key ?? ''}`,
      },
      body: JSON.stringify(payload),
    }, 20_000)
  }
  const contentOf = (result) => {
    const text = result.body?.choices?.[0]?.message?.content
    return typeof text === 'string' ? text.trim() : ''
  }
  const reasoningOf = (result) =>
    result.body?.usage?.completion_tokens_details?.reasoning_tokens ?? result.body?.usage?.reasoning_tokens ?? 0

  let chat = await chatOnce(undefined)
  let acceptedEffort
  if (chat.ok && contentOf(chat) === '') {
    for (const effort of ['off', 'none']) {
      const retry = await chatOnce(effort)
      if (retry.ok && contentOf(retry) !== '') {
        chat = retry
        acceptedEffort = effort
        break
      }
    }
  }
  const content = contentOf(chat)
  const reasoning = reasoningOf(chat)
  steps.push({
    id: 'chat',
    label: 'chat completion',
    state: chat.ok && content !== '' ? 'ok' : 'down',
    detail: chat.ok
      ? content === ''
        ? `[${targets.llm.source}] empty content, reasoning tokens ${reasoning} — this endpoint ignores reasoning_effort=off/none; every token went to thinking`
        : `[${targets.llm.source}] content ${content.length} chars · reasoning tokens ${reasoning}${acceptedEffort === undefined ? '' : ` · reasoning_effort=${acceptedEffort} required`}`
      : `[${targets.llm.source}] ${chat.error ?? `HTTP ${chat.status} ${(chat.text ?? '').slice(-200)}`}`,
    ms: chat.ms,
  })

  // 3 — embeddings: the dimension is recorded because it is irreversible for the existing bank.
  const embedUrl = targets.embedding.base === undefined
    ? undefined
    : `${targets.embedding.base.replace(/\/+$/, '')}/embeddings`
  const embed = embedUrl === undefined
    ? { ok: false, error: 'no embedding base URL configured' }
    : await callJson(embedUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${targets.embedding.key ?? ''}`,
        },
        body: JSON.stringify({ model: targets.embedding.model, input: ['ping'] }),
      }, 20_000)
  const vector = Array.isArray(embed.body?.data) ? embed.body.data[0]?.embedding : undefined
  steps.push({
    id: 'embeddings',
    label: 'embeddings',
    state: embed.ok && Array.isArray(vector) ? 'ok' : 'down',
    detail: embed.ok
      ? `[${targets.embedding.source}] ${Array.isArray(vector) ? `dimension ${vector.length} · model ${targets.embedding.model ?? '(unset)'}` : 'no vector in the response'}`
      : [
          `[${targets.embedding.source}] ${embed.error ?? `HTTP ${embed.status}${
            String(embed.text ?? '').trim() === '' ? '' : ` ${String(embed.text).slice(-200).trim()}`
          }`}`,
          // The URL that was actually called is the only way to see the concatenation: a base ending
          // in `/api/v1` makes `<base>/embeddings` a route the vendor never published.
          embedUrl === undefined ? '' : `POST ${embedUrl}`,
          embed.status === 404
            ? '404 means this address has no /embeddings route: the field wants the OpenAI-compatible root (usually ending in /v1, Bailian: /compatible-mode/v1), not the vendor API root'
            : '',
        ].filter((part) => part !== '').join(' · '),
    ms: embed.ms,
  })

  // 4 — rerank: the shim speaks Cohere's `/v2/rerank` shape. `rrf` and `off` are the other two
  //     rungs of the same choice: rrf fuses locally and off disables reranking, so neither calls an
  //     external model — reporting them as a failed probe would be wrong.
  const rerankMode = String(overrides?.rerank?.mode ?? '').trim().toLowerCase()
  // `native` with no address is written as `rrf` by `applyWrites`, so there is no external call to probe:
  // reporting it as a failed step made the shipped default look broken on the first 「测试全部连接」.
  if (rerankMode === 'rrf' || rerankMode === 'off' || targets.rerank.base === undefined) {
    steps.push({
      id: 'rerank',
      label: 'rerank',
      state: 'ok',
      detail: rerankMode === 'off'
        ? 'rerank disabled: no external call'
        : rerankMode === 'rrf' || targets.rerank.base === undefined
          ? 'local fusion (rrf): no external rerank model involved — an address is the alternative'
          : '',
      ms: 0,
    })
    return { at: new Date().toISOString(), ok: steps.every((step) => step.state === 'ok'), steps }
  }

  // 4 — rerank: probe the path the daemon will actually take, not the address the page shows.
  //
  // When a remote vendor address is configured, the daemon talks to this plugin's adapter (that is
  // what `applyWrites` writes into the `.env`), so a test that posts the Cohere body straight at the
  // vendor reproduces a 400 the daemon never sees. The vendor URL and key are handed to the adapter
  // directly — same code the adapter runs, no extra hop, and a draft that has not been applied yet is
  // still tested against the address in the form.
  const rerankCohereBody = {
    model: targets.rerank.model,
    query: 'hindsight',
    documents: ['memory service', 'a cooking recipe', 'vector search'],
    top_n: 1,
  }
  const rerankViaAdapter = targets.rerank.base !== undefined
    && !isLocalUrl(targets.rerank.base)
    && rerankShimPort !== undefined
  const rerankUrl = targets.rerank.base === undefined
    ? undefined
    : rerankEndpoint(targets.rerank.base)
  // The address may be a vendor-native rerank endpoint rather than a Cohere-shaped shim: the URL is
  // then correct while the body shape is not, and the server reports it as a parameter error.
  const vendorNative = targets.rerank.base !== undefined && /-rerank(\/|$)/i.test(String(targets.rerank.base))
  const rerank = rerankViaAdapter
    ? (() => {
        const started = Date.now()
        return forwardRerank(rerankCohereBody, targets.rerank.base, targets.rerank.key).then((result) => ({
          ok: result.ok === true,
          status: 200,
          body: result.body,
          error: result.ok === true ? undefined : `${result.error}${result.detail === undefined ? '' : ` ${result.detail}`}`,
          ms: Date.now() - started,
        }))
      })()
    : rerankUrl === undefined
      ? { ok: false, error: 'no rerank base URL configured' }
      : await callJson(rerankUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${targets.rerank.key}`,
          },
          body: JSON.stringify(rerankCohereBody),
        }, 20_000)
  const rerankSettled = await rerank
  const results = Array.isArray(rerankSettled.body?.results) ? rerankSettled.body.results : []
  steps.push({
    id: 'rerank',
    label: 'rerank',
    state: rerankSettled.ok && results.length > 0 ? 'ok' : 'down',
    detail: rerankSettled.ok
      ? `${rerankViaAdapter ? '[adapter] ' : ''}${results.length} result(s) · top index ${results[0]?.index ?? '?'} score ${results[0]?.relevance_score ?? '?'}`
      : `${rerankSettled.error ?? `HTTP ${rerankSettled.status}${
        String(rerankSettled.text ?? '').trim() === '' ? '' : ` ${String(rerankSettled.text).slice(-200).trim()}`
      }`}${
        vendorNative && !rerankViaAdapter
          ? ` — ${rerankUrl} is a vendor-native rerank endpoint, not a Cohere /v2/rerank shim; Hindsight's cohere provider posts the Cohere body, so put a shim in front of it or switch rerank.mode to rrf`
          : ''
      }`,
    ms: rerankSettled.ms,
  })

  return {
    at: new Date().toISOString(),
    ok: steps.every((step) => step.state === 'ok'),
    steps,
  }
}

/**
 * The four-layer snapshot behind `GET /hindsight/status`.
 *
 * Exported so the same collection can be exercised without an HTTP client (`DSH_WEB_URL` needs a
 * token, and a token changes on every start): `import('…/index.js').then(m => m.collectSnapshot())`.
 */
/**
 * The port the daemon actually binds.
 *
 * `.env` wins over the page's intent: the two differ whenever the port was edited without an Apply,
 * and probing the intent reported every derived service as stopped while they were all running
 * (measured). Every reader uses this one function so no route can quietly pick the other number.
 */
const liveApiPort = (contract) =>
  (Number(contract?.envPort) > 0 ? Number(contract.envPort) : contract?.apiPort)

export async function collectSnapshot() {
  const contract = await contractLayer()
  // Probe the port the daemon actually binds, not the one the page would like it to bind. Those are
  // two different numbers whenever the configuration page was edited without an Apply, and probing
  // the intent reported every derived service as stopped while they were all running.
  const livePort = liveApiPort(contract)
  const [plugin, services, data, intent, effective] = await Promise.all([
    pluginLayer(),
    serviceLayer(livePort),
    dataLayer(livePort),
    // Both sides of "saved vs in effect", so the status card can report a disagreement without the
    // person having to open the configuration page to notice it.
    patchRowConfig(),
    effectiveConfig(),
  ])

  // `remote` is a fact, not a fault: a vendor address has nothing on this machine to probe, and
  // counting it as down made a fully healthy stack read as `overall: "down"`.
  const serviceDown = services.filter((service) => service.state !== 'ok' && service.state !== 'remote')
  let overall = 'ok'
  if (serviceDown.length > 0) overall = 'down'
  else if (plugin.state !== 'ok' || contract.state !== 'ok' || data.state !== 'ok') overall = 'degraded'

  return {
    at: new Date().toISOString(),
    overall,
    plugin,
    contract,
    services,
    data,
    intent,
    effective,
    drift: configDrift(intent, effective),
  }
}

/** Forward only what the daemon needs; never replay our own auth headers. */
function pickHeaders(headers) {
  const picked = {}
  for (const name of ['authorization', 'content-type', 'accept']) {
    const value = headers[name]
    if (typeof value === 'string') picked[name] = value
  }
  return picked
}

async function proxyDaemon(req, res, apiPort, pathname, search) {
  const method = req.method ?? 'GET'
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const target = `http://127.0.0.1:${apiPort}${pathname}${search}`
  try {
    const upstream = await fetch(target, {
      method,
      headers: pickHeaders(req.headers),
      body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
      signal: AbortSignal.timeout(20_000),
    })
    const body = Buffer.from(await upstream.arrayBuffer())
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
    })
    res.end(body)
  } catch (error) {
    res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: 'daemon-unreachable', detail: String(error?.message ?? error) }))
  }
}

/**
 * Whether a request came from this machine's own page.
 *
 * The `/api` prefix gets this from the connection layer: it checks `Host` against the `trustedHosts`
 * it was built with, uses `Sec-Fetch-Site` to catch a cross-site page, and requires a browser session.
 * A plugin route registered on `webServer.register` passes through none of that, so every endpoint on
 * this prefix — including `/apply`, `/credentials` and the `/daemon/*` proxy — was callable from any
 * page the machine happened to have open. These three checks restore the part that matters for a
 * loopback service: a request whose `Host` is somebody else's domain is either DNS rebinding or a
 * proxy, and a request the browser marks cross-site is a page that should not be talking to us.
 *
 * The session check the connection layer also does cannot be reproduced here, and deliberately so:
 * the memory console is opened from a panel that may have no Session at all.
 */
function requestTrust(scoped) {
  /** The host part of a `Host` header or an origin URL: `[::1]:80` -> `::1`, `a.b:1` -> `a.b`. */
  const hostName = (value) => {
    const text = String(value ?? '').trim().toLowerCase()
    if (text === '') return ''
    if (text.startsWith('[')) {
      const close = text.indexOf(']')
      return close < 0 ? text.slice(1) : text.slice(1, close)
    }
    return text.split(':')[0]
  }
  // `webServer` exposes `register` and `getOrigin()`, and nothing else (see
  // docs/reference/native-contracts.md §3), so its origin is the only evidence of what this server is
  // reachable as. Reading a `host` property that does not exist left `own` always empty, which made
  // the Host check below unreachable — a hole that looked like a rule.
  let ownHost = ''
  try {
    ownHost = new URL(String(scoped?.webServer?.getOrigin?.() ?? '')).host
  } catch {
    ownHost = ''
  }
  const ownName = hostName(ownHost)
  const knownOrigin = ownName !== ''
  const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1'])
  const portOfHost = (authority) => {
    const text = String(authority ?? '')
    const at = text.lastIndexOf(':')
    return at < 0 ? '' : text.slice(at + 1)
  }
  const ownPort = portOfHost(ownHost)
  const selfNames = new Set(['localhost', '127.0.0.1', '::1', ownName].filter((name) => name !== ''))
  return (req) => {
    const target = hostName(req.headers?.host)
    // `Sec-Fetch-Site` and `Origin` are what a browser sets; they are worth reading on every bind,
    // including the wildcard one. Skipping them wholesale under `openHost` made every credentialed
    // endpoint on this prefix callable from any page the machine had open.
    const site = String(req.headers?.['sec-fetch-site'] ?? '').toLowerCase()
    if (site === 'cross-site') return false
    const origin = req.headers?.origin
    if (typeof origin === 'string' && origin !== '') {
      let originAuthority = ''
      try {
        originAuthority = new URL(origin).host
      } catch {
        return false
      }
      const originName = hostName(originAuthority)
      const originPort = portOfHost(originAuthority)
      if (originName !== '') {
        if (knownOrigin) {
          // The **port** is part of the origin, and comparing names alone let any other page on this
          // machine through: `http://127.0.0.1:3000` has a loopback name and `same-site` fetch metadata,
          // so it could POST /apply, /credentials or a component uninstall. Same port and the same name
          // (or two loopback aliases, since the page may be open as `localhost`) is the real rule.
          const samePort = ownPort !== '' && originPort === ownPort
          const sameName = originName === ownName || (LOOPBACK.has(originName) && LOOPBACK.has(ownName))
          if (!samePort || !sameName) return false
        } else if (originName !== target) return false
      }
    }
    // A `Host` this server is not reachable as is either DNS rebinding or a proxy.
    if (target === '' || selfNames.has(target)) return true
    // `getOrigin()` returned nothing usable (an older Host, or a bind it cannot name). A request whose
    // `Host` and `Origin` are the same *foreign* name is exactly what a DNS-rebinding page sends, so it
    // cannot be admitted on that basis; only the loopback names above are trusted then. A LAN bind on a
    // Host that exposes no origin is the one configuration this refuses.
    return false
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/**
 * The first-party memory browser, served at `${ROUTE_PREFIX}/console`.
 *
 * Why a page of our own instead of the upstream control plane: the desktop shell cancels every subframe
 * navigation whose URL does not start with `dsh-app://app/` (its `will-frame-navigate` handler prevents
 * the navigation before a request is made — measured, see docs/reference/native-contracts.md §15), and it
 * forwards everything under that scheme to this Host. A page served from here therefore loads inside the
 * shell, while the control plane never can. Its data comes from `${ROUTE_PREFIX}/daemon/…`, the same-origin
 * proxy that exists because the daemon sends no CORS headers.
 *
 * Deliberately one file with no assets and no build step: the Host half imports nothing but `node:`
 * builtins, and a `link:` install must not depend on anything being compiled first. Everything that came
 * from the bank is written with `textContent`, never `innerHTML` — a remembered fact is arbitrary text and
 * must not be able to inject markup into this page.
 */
export function consolePageHtml() {
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>记忆控制台</title>
<style>
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;font:13px/1.6 "Microsoft YaHei","Segoe UI",sans-serif;background:Canvas;color:CanvasText}
.bar{display:flex;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid color-mix(in srgb,CanvasText 18%,transparent);flex-wrap:wrap}
.bar strong{font-size:13px}
select,input,button{font:inherit;color:inherit;background:Canvas;border:1px solid color-mix(in srgb,CanvasText 25%,transparent);border-radius:6px;padding:3px 6px}
input{min-width:200px;flex:1}
button{cursor:pointer}
.state{color:color-mix(in srgb,CanvasText 62%,transparent);font-size:12px;min-width:60px}
.wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:0;height:calc(100vh - 46px)}
section{min-width:0;overflow:auto;padding:8px 12px}
section+section{border-left:1px solid color-mix(in srgb,CanvasText 12%,transparent)}
h2{margin:4px 0 8px;font-size:12px;font-weight:600;color:color-mix(in srgb,CanvasText 70%,transparent)}
.n{font-weight:400}
ul{margin:0;padding:0;list-style:none}
li{padding:6px 0;border-top:1px solid color-mix(in srgb,CanvasText 8%,transparent);overflow-wrap:anywhere}
li:first-child{border-top:0}
.k{font-family:ui-monospace,Consolas,monospace;font-size:12px}
.m{color:color-mix(in srgb,CanvasText 60%,transparent);font-size:12px}
.err{color:#c0392b;white-space:pre-wrap}
</style>
<body>
<div class="bar">
  <strong>记忆控制台</strong>
  <select id="bank" title="记忆库"></select>
  <button id="reload" type="button">刷新文档</button>
  <input id="q" placeholder="检索这个库里的记忆…" />
  <button id="go" type="button">检索</button>
  <span id="state" class="state"></span>
</div>
<div class="wrap">
  <section><h2>文档 <span id="docsCount" class="n"></span></h2><ul id="docs"></ul></section>
  <section><h2>检索结果 <span id="resCount" class="n"></span></h2><ul id="res"></ul></section>
</div>
<script>
(function () {
  var API = '/hindsight/daemon'
  var bankSel = document.getElementById('bank')
  var docsList = document.getElementById('docs')
  var resList = document.getElementById('res')
  var docsCount = document.getElementById('docsCount')
  var resCount = document.getElementById('resCount')
  var stateEl = document.getElementById('state')
  var qEl = document.getElementById('q')

  function node(tag, cls, text) {
    var n = document.createElement(tag)
    if (cls) n.className = cls
    if (text !== undefined && text !== null) n.textContent = String(text)
    return n
  }
  function say(text) { stateEl.textContent = text || '' }
  function clear(list) { while (list.firstChild) list.removeChild(list.firstChild) }
  function line(list, title, meta, body) {
    var li = node('li')
    li.appendChild(node('div', 'k', title))
    if (meta) li.appendChild(node('div', 'm', meta))
    if (body) li.appendChild(node('div', '', body))
    list.appendChild(li)
  }
  function fail(what, error) {
    say(what + '失败')
    clear(docsList)
    var li = node('li')
    li.appendChild(node('div', 'err', what + '失败：' + String(error && error.message ? error.message : error)))
    docsList.appendChild(li)
  }
  function current() { return bankSel.value }

  function loadDocs() {
    var bank = current()
    if (!bank) return
    say('读取文档…')
    clear(docsList)
    docsCount.textContent = ''
    fetch(API + '/v1/default/banks/' + encodeURIComponent(bank) + '/documents?limit=50', { headers: { accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (d) {
        var items = (d && d.items) || []
        docsCount.textContent = '（' + items.length + ' / ' + (d && d.total !== undefined ? d.total : '?') + '）'
        say('')
        if (items.length === 0) { line(docsList, '这个库还没有文档', '', ''); return }
        items.forEach(function (doc) {
          var meta = '更新 ' + String(doc.updated_at || '').slice(0, 19).replace('T', ' ')
            + ' · ' + (doc.memory_unit_count !== undefined ? doc.memory_unit_count + ' 条' : '')
            + (doc.text_length !== undefined ? ' · ' + doc.text_length + ' 字符' : '')
          line(docsList, String(doc.id || ''), meta, '')
        })
      })
      .catch(function (error) { fail('读取文档', error) })
  }

  function search() {
    var bank = current()
    var query = String(qEl.value || '').trim()
    if (!bank || query === '') { say('先选库并输入关键词'); return }
    say('检索中…')
    clear(resList)
    resCount.textContent = ''
    fetch(API + '/v1/default/banks/' + encodeURIComponent(bank) + '/memories/recall', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ query: query }),
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (d) {
        var results = (d && d.results) || []
        resCount.textContent = '（' + results.length + '）'
        say('')
        if (results.length === 0) { line(resList, '没有命中', '', ''); return }
        results.forEach(function (item) {
          var meta = String(item.type || '') + (item.proof_count !== undefined ? ' · 证据 ' + item.proof_count : '')
          line(resList, meta, String(item.id || ''), String(item.text || ''))
        })
      })
      .catch(function (error) {
        say('检索失败')
        clear(resList)
        var li = node('li')
        li.appendChild(node('div', 'err', '检索失败：' + String(error && error.message ? error.message : error)))
        resList.appendChild(li)
      })
  }

  function loadBanks() {
    say('读取记忆库…')
    fetch(API + '/v1/default/banks', { headers: { accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(function (d) {
        var banks = (d && d.banks) || []
        clear(bankSel)
        banks.forEach(function (bank) {
          var option = document.createElement('option')
          option.value = bank.bank_id
          option.textContent = bank.bank_id + ' · ' + (bank.fact_count === undefined ? '?' : bank.fact_count) + ' 条'
          bankSel.appendChild(option)
        })
        say(banks.length === 0 ? '没有记忆库' : '')
        loadDocs()
      })
      .catch(function (error) {
        say('读取记忆库失败')
        clear(docsList)
        var li = node('li')
        li.appendChild(node('div', 'err', '读取记忆库失败：' + String(error && error.message ? error.message : error) + '（daemon 起来了吗？）'))
        docsList.appendChild(li)
      })
  }

  bankSel.addEventListener('change', loadDocs)
  document.getElementById('reload').addEventListener('click', loadDocs)
  document.getElementById('go').addEventListener('click', search)
  qEl.addEventListener('keydown', function (event) { if (event.key === 'Enter') search() })
  loadBanks()
})();
</script>
</body></html>`
}

/**
 * @param {import('cordis').Context} ctx
 * @param {Record<string, unknown>} _config
 */
export function apply(ctx, _config) {
  const say = (level, message) => {
    try {
      ctx.logger?.[level]?.('dsh-hindsight-studio: %s', message)
    } catch {
      // A logger is diagnostics, never a reason to fail activation.
    }
  }

  say('info', `host half active; mounting ${ROUTE_PREFIX}/status and ${ROUTE_PREFIX}/daemon`)

  // The rerank adapter lives for as long as the plugin does: it is the seam that lets the config page
  // ask for a vendor URL and nothing else. Its port is preferred to be stable (daemon port + 1..+9),
  // because that number is written into the daemon's `.env`.
  rerankSay = say
  ctx.effect(() => {
    void (async () => {
      const started = await rerankStart()
      if (started.ok !== true) say('warn', `rerank adapter setup failed: ${started.error ?? 'unknown'}`)
      await selfHealRerankAdapter(say)
    })().catch((error) => say('warn', `rerank adapter setup failed: ${String(error?.message ?? error)}`))
    return () => {
      if (typeof rerankStop === 'function') rerankStop()
      rerankStop = undefined
    }
  }, 'hindsight-studio: rerank adapter')

  // The plugin manager is what can install or remove the upstream plugin. An inject for a name this
  // Host does not provide simply never calls back, so the log line is the only way to tell "absent"
  // from "not yet ready".
  for (const candidate of ['pluginManager', 'plugins', 'bundleManager']) {
    try {
      ctx.inject([candidate], (scoped) => {
        const service = scoped[candidate]
        if (service !== undefined && service !== null && pluginManagerService === undefined) {
          pluginManagerService = service
          say('info', `plugin manager service resolved as "${candidate}"`)
        }
      })
    } catch (error) {
      say('warn', `plugin manager inject "${candidate}" failed: ${String(error?.message ?? error)}`)
    }
  }

  ctx.inject(['webServer'], (scoped) => {
    scoped.effect(
      () => {
        const trust = requestTrust(scoped)
        const dispose = scoped.webServer.register({
          kind: 'prefix',
          path: ROUTE_PREFIX,
          handler: async (req, res) => {
            if (!trust(req)) {
              sendJson(res, 403, { error: 'untrusted-request' })
              return
            }
            const url = new URL(req.url ?? ROUTE_PREFIX, 'http://127.0.0.1')
            const path = url.pathname.replace(/\/+$/, '') || '/'

            if (path === ROUTE_PREFIX || path === `${ROUTE_PREFIX}/health`) {
              sendJson(res, 200, { plugin: name, ok: true, route: path, at: new Date().toISOString() })
              return
            }

            if (path === `${ROUTE_PREFIX}/open`) {
              const id = String(url.searchParams.get('id') ?? 'console')
              const target = await openTarget(id)
              if (target === undefined) {
                sendJson(res, 404, { error: 'unknown-target' })
                return
              }
              // `launch=1`: the Host starts the OS browser itself. A renderer popup is denied by the
              // shell's window-open handler, so "open in an external browser" can only be honoured from
              // this side — and the answer stays `{ok}` so the token never travels back to the page.
              // `json=1`: answer with the address, so the Client half can put the page in the right
              // Sidebar's Browser tab. Only a target whose URL carries no secret may answer this way —
              // the control center's token would otherwise cross into the page, which is why its URL
              // still leaves as a redirect.
              if (url.searchParams.get('json') === '1') {
                if (target.secret === true) {
                  sendJson(res, 403, { error: 'secret-target' })
                  return
                }
                // The two flags ride along so the panel can name the missing step instead of showing a
                // frame that cannot connect. They are absent for the secret target, which never answers here.
                sendJson(res, 200, { ok: true, id, url: target.url, engine: target.engine, running: target.running })
                return
              }
              if (url.searchParams.get('launch') === '1') {
                const launched = await launchExternal(target.url)
                sendJson(res, 200, launched ? { ok: true, opened: id } : { ok: false, error: 'launch-failed' })
                return
              }
              res.writeHead(302, { location: target.url, 'cache-control': 'no-store' })
              res.end()
              return
            }

            if (path === `${ROUTE_PREFIX}/status`) {
              try {
                sendJson(res, 200, await collectSnapshot())
              } catch (error) {
                sendJson(res, 500, { error: 'snapshot-failed', detail: String(error?.message ?? error) })
              }
              return
            }

            if (path === `${ROUTE_PREFIX}/test`) {
              let overrides = {}
              if ((req.method ?? 'GET').toUpperCase() === 'POST') {
                const chunks = []
                for await (const chunk of req) chunks.push(chunk)
                try {
                  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                  if (parsed !== null && typeof parsed === 'object') overrides = parsed
                } catch {
                  // A malformed draft is not worth a 400: fall back to the stored configuration.
                }
              }
              try {
                sendJson(res, 200, await runConnectionTests(overrides))
              } catch (error) {
                sendJson(res, 500, { error: 'test-failed', detail: String(error?.message ?? error) })
              }
              return
            }

            if (path === `${ROUTE_PREFIX}/service`) {
              let request = {}
              if ((req.method ?? 'GET').toUpperCase() === 'POST') {
                const chunks = []
                for await (const chunk of req) chunks.push(chunk)
                try {
                  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                  if (parsed !== null && typeof parsed === 'object') request = parsed
                } catch {
                  // An unreadable body is answered below as an unknown service.
                }
              }
              // Always 200: the page reads `ok` from the body instead of catching HTTP errors.
              // `job: true` answers at once with a poll handle — a first start can take minutes.
              const serviceId = String(request.id ?? '')
              const serviceVerb = String(request.action ?? '')
              sendJson(
                res,
                200,
                request.job === true
                  ? await serviceActionJob(serviceId, serviceVerb)
                  : await serviceAction(serviceId, serviceVerb),
              )
              return
            }

            if (path === `${ROUTE_PREFIX}/credentials`) {
              if ((req.method ?? 'GET').toUpperCase() === 'POST') {
                let request = {}
                const chunks = []
                for await (const chunk of req) chunks.push(chunk)
                try {
                  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                  if (parsed !== null && typeof parsed === 'object') request = parsed
                } catch {
                  // Reported as an unknown target below.
                }
                const targets = Array.isArray(request) ? request : [request]
                const results = []
                for (const entry of targets) {
                  results.push(await saveSecret(String(entry?.target ?? ''), entry?.value))
                }
                sendJson(res, 200, { ok: results.every((item) => item.ok), results, status: await secretStatus() })
                return
              }
              sendJson(res, 200, await secretStatus())
              return
            }

            if (path === `${ROUTE_PREFIX}/components`) {
              if ((req.method ?? 'GET').toUpperCase() === 'POST') {
                let request = {}
                const chunks = []
                for await (const chunk of req) chunks.push(chunk)
                try {
                  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                  if (parsed !== null && typeof parsed === 'object') request = parsed
                } catch {
                  // An unreadable body is answered as an unknown component below.
                }
                const target = String(request.target ?? '')
                const verb = String(request.action ?? '')
                // `confirm` is only meaningful for the destructive PostgreSQL update (its data directory
                // is rebuilt when the major version moves).
                const verbOptions = { confirm: request.confirm === true }
                // An install runs a daemon start, which can take minutes; `job: true` keeps the page
                // responsive and gives it a line of progress to print.
                sendJson(res, 200, request.job === true
                  ? await componentActionJob(target, verb, verbOptions)
                  : await componentAction(target, verb, undefined, verbOptions))
                return
              }
              sendJson(res, 200, await componentState())
              return
            }

            if (path === `${ROUTE_PREFIX}/effective`) {
              sendJson(res, 200, await effectiveConfig())
              return
            }

            if (path === `${ROUTE_PREFIX}/row-config`) {
              // Writes the profile patch — POST only.
              if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
                sendJson(res, 405, { error: 'method-not-allowed' })
                return
              }
              let request = {}
              if ((req.method ?? 'GET').toUpperCase() === 'POST') {
                const chunks = []
                for await (const chunk of req) chunks.push(chunk)
                try {
                  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                  if (parsed !== null && typeof parsed === 'object') request = parsed
                } catch {
                  // Falls through as an empty request, which writes nothing.
                }
              }
              sendJson(res, 200, await writeRowConfig(request.entries ?? request))
              return
            }

            if (path === `${ROUTE_PREFIX}/apply`) {
              // A write is a POST. Anything else here ran `applyAndRestart({})` — a prefetch, a link
              // scanner or a browser retry could rewrite the daemon `.env` and restart it.
              if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
                sendJson(res, 405, { error: 'method-not-allowed' })
                return
              }
              let request = {}
              const chunks = []
              for await (const chunk of req) chunks.push(chunk)
              try {
                const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                if (parsed !== null && typeof parsed === 'object') request = parsed
              } catch {
                // An unreadable body applies nothing; the answer below says so.
              }
              // `restart: false` writes the file only — the caller may want to inspect it first.
              const apply = request?.restart === false ? applyConfig : applyAndRestart
              sendJson(res, 200, await apply(request))
              return
            }

            if (path === `${ROUTE_PREFIX}/job`) {
              sendJson(res, 200, jobState(url.searchParams.get('id')))
              return
            }

            if (path === `${ROUTE_PREFIX}/prereqs`) {
              sendJson(res, 200, await prerequisites())
              return
            }

            if (path === `${ROUTE_PREFIX}/operations`) {
              // Re-queueing writes to the bank: POST only, for the same reason as `/apply`.
              if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
                sendJson(res, 405, { error: 'method-not-allowed' })
                return
              }
              let request = {}
              const chunks = []
              for await (const chunk of req) chunks.push(chunk)
              try {
                const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
                if (parsed !== null && typeof parsed === 'object') request = parsed
              } catch {
                // Only one action exists; an unreadable body means the default one.
              }
              // Always 200: the card reads the body, so a partial failure still renders its detail.
              sendJson(res, 200, await retryFailedOperations(request))
              return
            }

            if (path.startsWith(`${ROUTE_PREFIX}/daemon`)) {
              const rest = url.pathname.slice(`${ROUTE_PREFIX}/daemon`.length) || '/'
              const contract = await contractLayer()
              // Same rule as every probe on the page: forward to the port the daemon binds, not the
              // number the settings page would like it to bind.
              await proxyDaemon(req, res, liveApiPort(contract), rest, url.search)
              return
            }

            if (path === `${ROUTE_PREFIX}/console`) {
              // A first-party memory browser, served from this plugin's own origin.
              //
              // It exists because the desktop shell refuses to frame anything outside `dsh-app://app/`
              // (its `will-frame-navigate` handler cancels the navigation before a request is made), so
              // the upstream control plane can never be embedded there — while a page on *this* origin
              // can. The page talks to `/hindsight/daemon/…`, the same-origin proxy that exists precisely
              // because the daemon sends no CORS headers.
              if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
                sendJson(res, 405, { error: 'method-not-allowed' })
                return
              }
              const html = consolePageHtml()
              res.writeHead(200, {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'no-store',
                // The page is one file with no external assets; `connect-src 'self'` keeps its fetches on
                // this origin, which is what makes it work inside the shell at all.
                'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:",
                'referrer-policy': 'no-referrer',
                'x-content-type-options': 'nosniff',
              })
              res.end(html)
              return
            }

            sendJson(res, 404, { error: 'not-found', path })
          },
        })
        say('info', `${ROUTE_PREFIX} routes registered`)
        return dispose
      },
      'hindsight-studio: routes',
    )
  })

  // Activation must not wait on a first `daemon start` (minutes), so the warm-up is a background effect
  // whose only job is to make the switch mean something.
  ctx.effect(() => {
    void warmUpAll()
      .then((result) => {
        if (result?.ok !== true) {
          const tail = typeof result?.tail === 'string' && result.tail !== '' ? ` — ${result.tail}` : ''
          say('warn', `autoStart failed at ${result?.id ?? '?'}: ${result?.error ?? 'unknown'}${tail}`)
        } else if (result.skipped !== undefined) {
          say('info', `autoStart: ${result.skipped}`)
        } else {
          say('info', `autoStart started: ${result.started.join(', ')}`)
        }
      })
      .catch((error) => say('warn', `autoStart failed: ${String(error?.message ?? error)}`))
    return () => {}
  }, 'hindsight-studio: autostart')
}
