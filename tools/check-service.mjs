#!/usr/bin/env node
/**
 * Fourth gate: the Host half's configuration and prerequisite logic, exercised **offline**.
 *
 * Everything here runs against a throwaway `USERPROFILE` — no real profile, no network, no daemon,
 * no subprocess. That is the point: the evidence for "a missing prerequisite turns red" and "apply
 * never invents an env file" used to live in ad-hoc `.probe` scripts someone had to remember to run.
 *
 * What is deliberately *not* here: the cold start, the operation retry and the job lifecycle. Those
 * need a real service and belong in `docs/testing.md` as recorded measurements, not in a gate that
 * must stay green on a machine with no Hindsight at all.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const problems = []
const fail = (message) => problems.push(message)

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'hindsight-gate-'))
// The tree has to go even when an assertion throws: a failing run used to leave `hindsight-gate-*`
// directories behind, and the next run started beside them.
const dropSandbox = () => {
  try {
    fs.rmSync(sandbox, { recursive: true, force: true })
  } catch {
    // Already gone, or the OS still holds a handle; either way this is not the gate's verdict.
  }
}
process.on('exit', dropSandbox)
process.on('uncaughtException', (error) => {
  dropSandbox()
  console.error(error)
  process.exit(1)
})
process.env.USERPROFILE = sandbox
process.env.HOME = sandbox
// `profileDir()` prefers a `profiles/<name>` argument over this variable, and a wrapper that passes one is
// exactly how the Host is invoked: without this filter the gate would read the *real* profile.
process.argv = process.argv.filter((argument) => !/[\\/]profiles[\\/][^\\/]+$/.test(argument))
process.env.DSH_PROFILE_DIR = path.join(sandbox, 'profiles', 'desktop')
// The Host scrubs `HINDSIGHT_API_*` before it spawns anything; this gate has to do the same, or the caller's
// own proxies decide what an "offline" gate observes (experience 02: the tool session's env leaks inward).
for (const key of Object.keys(process.env)) {
  if (key.startsWith('HINDSIGHT_')) delete process.env[key]
}

const PROFILE_DIR = process.env.DSH_PROFILE_DIR
const ENV_FILE = path.join(sandbox, '.hindsight', 'profiles', 'coding-agent.env')

fs.mkdirSync(PROFILE_DIR, { recursive: true })
fs.mkdirSync(path.dirname(ENV_FILE), { recursive: true })

// A patch row shaped exactly like the one this plugin writes: two-space steps, five groups.
fs.writeFileSync(
  path.join(PROFILE_DIR, 'cordis.patch.yml'),
  [
    'plugins:',
    '  - id: hindsight-studio',
    '    name: dsh-hindsight-studio',
    '    config:',
    '      storage:',
    // Inside the sandbox, with forward slashes so the YAML needs no escaping. This line used to name a
    // real directory on the maintainer machine, which made an "offline" gate depend on whether that
    // drive happened to hold an installed PostgreSQL.
    `        root: ${path.join(sandbox, 'storage').replace(/\\/g, '/')}`,
    '      model:',
    '        preset: commandcode',
    '        provider: openai',
    '        baseUrl: https://api.commandcode.ai/provider/v1',
    '        model: deepseek/deepseek-v4.1-flash',
    '        reasoningEffort: off',
    '        strictSchema: false',
    '        jsonMode: true',
    '      embedding:',
    '        baseUrl: https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1',
    '        model: qwen3.7-text-embedding-flash',
    '        batchSize: 20',
    '      rerank:',
    '        mode: native',
    '        baseUrl: http://127.0.0.1:9019',
    '        model: qwen3.7-text-rerank',
    '      service:',
    '        autoStart: true',
    '        startMode: if-missing',
    '        profile: coding-agent',
    '        apiPort: 9539',
    '        embedVersion: 1.2.1',
    '  - id: something-else',
    '    name: other-plugin',
    '    config:',
    '      unrelated: true',
    '',
  ].join('\n'),
  'utf8',
)

// The daemon's file starts one revision behind the patch on purpose.
fs.writeFileSync(
  ENV_FILE,
  [
    'HINDSIGHT_API_LLM_PROVIDER=openai',
    'HINDSIGHT_API_LLM_MODEL=old-model',
    'HINDSIGHT_API_LLM_REASONING_EFFORT=low',
    'HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL=qwen3.7-text-embedding-flash',
    '',
  ].join('\n'),
  'utf8',
)

const mod = await import('../index.js')
const readEnv = () => fs.readFileSync(ENV_FILE, 'utf8')

// 1 — the patch reader stops at its own row and keeps the four-level shape.
try {
  const intent = await mod.patchRowConfig()
  assert.equal(intent.model.model, 'deepseek/deepseek-v4.1-flash', 'model.model')
  assert.equal(intent.model.reasoningEffort, 'off', 'model.reasoningEffort')
  assert.equal(intent.embedding.batchSize, '20', 'embedding.batchSize')
  assert.equal(intent.rerank.mode, 'native', 'rerank.mode')
  assert.equal(intent.storage.root, path.join(sandbox, 'storage').replace(/\\/g, '/'), 'storage.root')
  assert.equal(intent.service.apiPort, '9539', 'service.apiPort')
  assert.equal(intent.unrelated, undefined, 'the next row must not leak in')
} catch (error) {
  fail(`patch reader: ${error.message}`)
}

// 2 — a reformatted patch hides the row instead of inventing a disagreement.
try {
  const backup = fs.readFileSync(path.join(PROFILE_DIR, 'cordis.patch.yml'), 'utf8')
  try {
    fs.writeFileSync(path.join(PROFILE_DIR, 'cordis.patch.yml'), 'plugins: []\n', 'utf8')
    assert.equal(await mod.patchRowConfig(), undefined, 'a patch with no such row yields undefined')
  } finally {
    // Restored in a `finally`: a failing assertion used to leave `plugins: []` in place and every later
    // step then read host state (a fallback root, a different port) and failed for the wrong reason.
    fs.writeFileSync(path.join(PROFILE_DIR, 'cordis.patch.yml'), backup, 'utf8')
  }
} catch (error) {
  fail(`patch reader fallback: ${error.message}`)
}

// 3 — apply writes the mapped keys, deletes on an empty value, and reports what moved.
try {
  const applied = await mod.applyConfig({
    model: {
      provider: 'openai',
      baseUrl: 'https://example.invalid/v1',
      model: 'new-model',
      reasoningEffort: '',
      strictSchema: false,
      jsonMode: true,
    },
    embedding: { baseUrl: 'https://example.invalid/v1', model: 'embed-model', batchSize: 20 },
    rerank: { mode: 'rrf', baseUrl: 'http://127.0.0.1:9019' },
  })
  assert.equal(applied.ok, true, 'applyConfig ok')
  assert.equal(applied.written, true, 'applyConfig wrote')
  for (const key of ['HINDSIGHT_API_LLM_MODEL', 'HINDSIGHT_API_LLM_BASE_URL', 'HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL']) {
    assert.ok(applied.changed.includes(key), `${key} should be reported as changed`)
  }
  assert.ok(applied.changed.includes('HINDSIGHT_API_LLM_REASONING_EFFORT'), 'an emptied value is a change (the line is removed)')
  assert.ok(applied.changed.includes('HINDSIGHT_API_RERANKER_PROVIDER'), 'rrf switches the provider')
  assert.ok(applied.changed.includes('HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE'), 'batch size is written')

  const text = readEnv()
  assert.ok(text.includes('HINDSIGHT_API_LLM_MODEL=new-model'), 'model replaced')
  assert.ok(!text.includes('HINDSIGHT_API_LLM_REASONING_EFFORT='), 'the emptied key is removed, not blanked')
  assert.ok(text.includes('HINDSIGHT_API_RERANKER_PROVIDER=rrf'), 'provider follows rerank.mode')
  assert.ok(text.includes('HINDSIGHT_API_EMBEDDINGS_OPENAI_BATCH_SIZE=20'), 'batch size value')
} catch (error) {
  fail(`applyConfig: ${error.message}`)
}

// 3b — a profile name is a path component: a traversal value is refused, never followed.
// `service.profile` is spliced into `~/.hindsight/profiles/<name>.env` and `<root>/pg0/instances/…-<name>`,
// so a value with `..` could aim `removeTree()` at the storage root itself. The clamp must keep every write
// inside the profiles directory *and* say which value it ignored.
try {
  const patchFile = path.join(PROFILE_DIR, 'cordis.patch.yml')
  const original = fs.readFileSync(patchFile, 'utf8')
  fs.writeFileSync(patchFile, original.replace(/^(\s*)profile: .*$/m, '$1profile: ../../evil'), 'utf8')
  try {
    const applied = await mod.applyConfig({ model: { provider: 'openai', model: 'x' } })
    assert.equal(applied.ok, true, 'apply still works while the profile name is refused')
    const written = String(applied.file).replace(/\\/g, '/')
    assert.ok(written.includes('/.hindsight/profiles/'), `apply stayed inside the profiles directory: ${written}`)
    assert.ok(written.endsWith('/dsh-hindsight.env'), `apply fell back to the default profile: ${written}`)
    const snapshot = await mod.collectSnapshot()
    assert.equal(snapshot.contract.daemonProfile, 'dsh-hindsight', 'the contract names the profile actually in use')
    assert.equal(snapshot.contract.profileRejected, '../../evil', 'and names the refused value')
  } finally {
    fs.writeFileSync(patchFile, original, 'utf8')
  }
} catch (error) {
  fail(`profile name guard: ${error.message}`)
}

// 3c — an empty LLM base URL is the engine default (a vendor endpoint), not a local proxy: the row must read
// `remote`, or a healthy default install reports `down` on the strength of a probe nobody configured.
try {
  const envText = fs.readFileSync(ENV_FILE, 'utf8')
  fs.writeFileSync(ENV_FILE, envText.split('\n').filter((line) => !line.startsWith('HINDSIGHT_API_LLM_BASE_URL=')).join('\n'), 'utf8')
  try {
    const snapshot = await mod.collectSnapshot()
    const llm = snapshot.services.find((service) => service.id === 'llm')
    assert.equal(llm.state, 'remote', 'an empty base URL reads as remote, not as a local probe')
    assert.equal(llm.port, undefined, 'and claims no local port')
  } finally {
    fs.writeFileSync(ENV_FILE, envText, 'utf8')
  }
} catch (error) {
  fail(`empty llm base: ${error.message}`)
}

// 4 — apply is idempotent: a second identical call reports no change and does not rewrite.
try {
  const before = readEnv()
  const again = await mod.applyConfig({
    model: { provider: 'openai', baseUrl: 'https://example.invalid/v1', model: 'new-model', reasoningEffort: '' },
    embedding: { baseUrl: 'https://example.invalid/v1', model: 'embed-model', batchSize: 20 },
    rerank: { mode: 'rrf', baseUrl: 'http://127.0.0.1:9019' },
  })
  assert.equal(again.ok, true, 'second apply ok')
  assert.equal(again.changed.length, 0, 'nothing changed the second time')
  assert.equal(again.written, false, 'nothing written the second time')
  assert.equal(readEnv(), before, 'file untouched')
} catch (error) {
  fail(`applyConfig idempotence: ${error.message}`)
}

// 5 — effective reads back what apply wrote, in the page's own vocabulary.
try {
  const effective = await mod.effectiveConfig()
  assert.equal(effective.llm.model, 'new-model', 'llm.model echoed')
  assert.equal(effective.llm.reasoningEffort, '', 'a removed key reads as empty')
  assert.equal(effective.rerank.mode, 'rrf', 'rerank mode derived from provider')
  assert.equal(effective.embedding.batchSize, '20', 'batch size echoed')
} catch (error) {
  fail(`effectiveConfig: ${error.message}`)
}

// 6 — drift: one rule, and an empty intent is "leave it alone".
try {
  const intent = await mod.patchRowConfig()
  const effective = await mod.effectiveConfig()
  const drift = mod.configDrift(intent, effective)
  assert.ok(Array.isArray(drift), 'drift is an array for two known sides')
  const paths = drift.map((item) => item.path)
  assert.ok(paths.includes('model.model'), 'the model differs after apply')
  // The patch still says `native` while apply wrote `rrf`; comparing the same value on both sides is
  // asserted with constructed data below, not with the state this file happens to be in.
  assert.ok(paths.includes('rerank.mode'), 'native intent vs an rrf file is drift')
  const sameMode = mod.configDrift({ rerank: { mode: 'rrf' } }, { rerank: { mode: 'rrf' } })
  assert.equal(sameMode.length, 0, 'the same mode on both sides is not drift')

  const same = mod.configDrift({ model: { model: 'x' } }, { llm: { model: 'x' } })
  assert.equal(same.length, 0, 'identical sides are not drift')
  const empty = mod.configDrift({ model: { model: '' } }, { llm: { model: 'x' } })
  assert.equal(empty.length, 0, 'an empty intent never counts as drift')
  // The writer turns 0 into the default batch size, so `0` on the page against the written `20` is
  // agreement, not drift — it reported a permanent mismatch that no action could clear.
  const zeroBatch = mod.configDrift({ embedding: { batchSize: 0 } }, { embedding: { batchSize: '20' } })
  assert.equal(zeroBatch.length, 0, 'a zero batch size means the default, not a mismatch')
  assert.equal(mod.configDrift(undefined, {}), undefined, 'a missing intent hides the row')
} catch (error) {
  fail(`configDrift: ${error.message}`)
}

// 7 — prerequisites: six rows, and the two that need local state are red in an empty home.
try {
  const pre = await mod.prerequisites()
  // Six preconditions plus one component row (the engine) — the panel splits them into
  // 「组件」 and 「部署」, but the endpoint reports one list.
  // Ids, not a count: a new prerequisite is a product decision, and an exact count turned this gate red
  // with a message that read like a bug in the row someone had just added.
  const byId = Object.fromEntries(pre.items.map((item) => [item.id, item]))
  for (const id of ['uv', 'postgres', 'config', 'port', 'cache', 'engine', 'disk']) {
    assert.ok(byId[id] !== undefined, `the prerequisites list is missing "${id}"`)
  }
  assert.equal(byId.postgres.state, 'missing', 'no ~/.pg0 means PostgreSQL is missing')
  // Earlier steps made applyConfig create the file without an API key: that is `warn`, and the
  // `missing` branch is checked after the file is deleted (step 8).
  assert.equal(byId.config.state, 'warn', 'a profile .env without keys is a warning, not a hard failure')
  assert.ok(['ok', 'idle'].includes(byId.port.state), 'the port row is ok or idle')
  assert.equal(pre.ok, false, 'a red prerequisite makes the whole check red')
  for (const item of pre.items) {
    assert.equal(typeof item.hint, 'string', `${item.id} carries a hint`)
    assert.ok(item.hint.length > 0, `${item.id} hint is not empty`)
  }
} catch (error) {
  fail(`prerequisites: ${error.message}`)
}

// 8 — a fresh install: the page can create the profile file instead of refusing.
try {
  fs.rmSync(path.join(sandbox, '.hindsight'), { recursive: true, force: true })

  // Before anything writes, the row must say `missing` — that is the state a clean machine is in.
  const gone = await mod.prerequisites()
  const config = gone.items.find((item) => item.id === 'config')
  assert.equal(config.state, 'missing', 'no profile file at all is missing')
  assert.ok(config.detail.includes('.env'), 'and the detail names the missing file')

  // With no config at all, an install must refuse *before* spawning anything: `daemon start` dies on
  // the model config after the download, so letting it run wastes minutes and the page can only
  // report an exit code.
  for (const target of ['engine', 'postgres']) {
    const refused = await mod.componentAction(target, 'install')
    assert.equal(refused.ok, false, `${target} install is refused while the config is incomplete`)
    assert.equal(refused.error, 'config-incomplete', `${target} install names the config, not the exit code`)
    const groups = new Set(refused.missing.map((item) => item.group))
    assert.deepEqual([...groups].sort(), ['embedding', 'llm', 'rerank'], `${target} names all three model cards`)
    // Only the keys are required: the page documents an empty base URL / model id as "the engine default",
    // and `applyWrites` removes those lines for an empty value, so requiring them made a documented-valid
    // configuration unable to ever pass this gate.
    for (const key of [
      'HINDSIGHT_API_LLM_API_KEY',
      'HINDSIGHT_API_EMBEDDINGS_OPENAI_API_KEY',
    ]) {
      assert.ok(refused.missing.some((item) => item.key === key), `${target} lists ${key}`)
    }
    for (const key of ['HINDSIGHT_API_LLM_BASE_URL', 'HINDSIGHT_API_LLM_MODEL', 'HINDSIGHT_API_EMBEDDINGS_OPENAI_MODEL']) {
      assert.ok(!refused.missing.some((item) => item.key === key), `${target} must not demand ${key} (empty means the engine default)`)
    }
  }

  const fresh = await mod.applyConfig({ model: { provider: 'openai', model: 'fresh-model' } })
  assert.equal(fresh.ok, true, 'apply creates the file rather than refusing')
  assert.equal(fresh.written, true, 'and reports the write')
  assert.ok(fs.existsSync(ENV_FILE), 'the file now exists')
  const text = readEnv()
  assert.ok(text.includes('HINDSIGHT_API_PORT='), 'the skeleton carries the API port')
  assert.ok(text.includes('HINDSIGHT_API_LLM_MODEL=fresh-model'), 'and the applied value')

  // The key path has to work on the same empty home, or a fresh install can never be configured.
  const secret = await mod.saveSecret('llm', 'sk-test-not-a-real-key')
  assert.equal(secret.ok, true, 'saveSecret works without a pre-existing file')
  assert.ok(readEnv().includes('HINDSIGHT_API_LLM_API_KEY=sk-test-not-a-real-key'), 'the key landed')
} catch (error) {
  fail(`fresh install path: ${error.message}`)
}

// 9 — the engine detector: a wheel has dist-info, not `hindsight_api/version.py`.
try {
  const cache = path.join(sandbox, 'uv-cache')
  const site = path.join(cache, 'archive-v0', 'KiMh04D1JSybaAMS', 'Lib', 'site-packages')
  fs.mkdirSync(path.join(site, 'hindsight_api'), { recursive: true })
  // No metadata and no version.py: present, version unknown — still installed, never "missing".
  assert.equal(await mod.detectEngineVersion(cache), 'unknown', 'a package without metadata is still installed')
  fs.mkdirSync(path.join(site, 'hindsight_api-1.2.1.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '1.2.1', 'the dist-info directory name carries the version')
  // An archive holding something that is not a Python env must not count as the engine: the guard reads
  // `Lib/site-packages`, so a cache with only an unrelated archive is the case to prove.
  const otherCache = path.join(sandbox, 'cache-other')
  fs.mkdirSync(path.join(otherCache, 'archive-v0', 'other', 'bin'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(otherCache), undefined, 'an archive without site-packages is not the engine')
  assert.equal(await mod.detectEngineVersion(path.join(sandbox, 'elsewhere')), undefined, 'an absent cache has no engine')

  // Two archives at once is the normal state after an upgrade. The newest must win: this value is pinned
  // into `coding-agent.json.embedVersion`, so picking the old one makes uvx ask for a version not on disk.
  const older = path.join(cache, 'archive-v0', 'OlderHash', 'Lib', 'site-packages')
  fs.mkdirSync(path.join(older, 'hindsight_api-0.9.0.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '1.2.1', 'the newest cached engine wins, not the first listed')

  // A pre-release ranks below its own release: plain text order puts `rc1` last and would pin the rc.
  const prerelease = path.join(cache, 'archive-v0', 'RcHash', 'Lib', 'site-packages')
  fs.mkdirSync(path.join(prerelease, 'hindsight_api-2.0.0rc1.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '2.0.0rc1', 'a newer pre-release still wins on the numeric core')
  const released = path.join(cache, 'archive-v0', 'RelHash', 'Lib', 'site-packages')
  fs.mkdirSync(path.join(released, 'hindsight_api-2.0.0.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '2.0.0', 'the release outranks its own pre-release')

  // PEP 440 puts `.postN` *after* the release — the opposite direction from `rc`, and the one that made a
  // cache holding both report the older engine (and then the older engine's pg0).
  const post = path.join(cache, 'archive-v0', 'PostHash', 'Lib', 'site-packages')
  fs.mkdirSync(path.join(post, 'hindsight_api-2.0.0.post1.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '2.0.0.post1', 'a post-release outranks its release')

  // POSIX layout: uv writes `lib/pythonX.Y/site-packages` there, and the Windows-only path made every
  // reader answer 「未检测到」 on macOS and Linux.
  const posix = path.join(cache, 'archive-v0', 'PosixHash', 'lib', 'python3.12', 'site-packages')
  fs.mkdirSync(path.join(posix, 'hindsight_api-3.0.0.dist-info'), { recursive: true })
  assert.equal(await mod.detectEngineVersion(cache), '3.0.0', 'the POSIX venv layout is found too')
} catch (error) {
  fail(`engine detector: ${error.message}`)
}

// 10 — the engine version an argv asks for: the page wins, "update" beats the on-disk pin, and only a
// version-shaped value reaches an argv slot.
try {
  const resolve = mod.resolveEngineVersion
  assert.equal(resolve({}).version, 'latest', 'nothing configured means latest')
  assert.equal(resolve({ configVersion: '1.2.1' }).version, '1.2.1', 'the pin in coding-agent.json is honoured for a plain start')
  assert.equal(resolve({ configVersion: '1.2.1', preferLatest: true }).version, 'latest',
    'the update verb must not be short-circuited by the pin (it names the version already on disk)')
  assert.equal(resolve({ rowVersion: '2.0.0', configVersion: '1.2.1' }).version, '2.0.0', 'the page beats the pin')
  assert.equal(resolve({ rowVersion: '2.0.0', preferLatest: true }).version, '2.0.0', 'and also beats "latest"')
  // A value that is not a version must be named, not quietly replaced by an unrequested upgrade.
  assert.equal(resolve({ rowVersion: '2.0.0 --evil' }).invalid, '2.0.0 --evil', 'a bad page value is reported')
  assert.equal(resolve({ configVersion: 'v1.2.3' }).invalid, 'v1.2.3', 'so is a bad pin')
  // The resolver must accept everything the detector can produce: PEP 440 pre-releases have no separator,
  // and `attachUpstream()` pins exactly what the detector returned.
  for (const version of ['2.0.0rc1', '1.2.1a1', '2.0.0.post1', '1.2.1+cu121', '1.2.1.dev3']) {
    assert.equal(resolve({ configVersion: version }).version, version, `the detector's ${version} must be usable as a pin`)
  }
  // The update verb is the one caller allowed to look past the page field, because it is about to rewrite
  // it. Without this the verb asked uvx for the version it was asked to replace, reinstalled it, and
  // reported success — an update that changed nothing. `preferLatest` keeps its own precedence above, so a
  // plain start still honours the field.
  assert.equal(resolve({ rowVersion: '1.2.1', preferLatest: true, ignoreRow: true }).version, 'latest',
    'the update verb must not be short-circuited by the page field it rewrites')
  assert.equal(resolve({ rowVersion: '1.2.1', preferLatest: true }).version, '1.2.1',
    'and nothing else may ignore that field')
} catch (error) {
  fail(`engine version rule: ${error.message}`)
}

// 10b — "is a newer one published": three answers, and the third one is not "no".
try {
  const outdated = mod.isOutdated
  assert.equal(outdated('1.3.2', '1.2.1'), true, 'a newer published version is an update')
  assert.equal(outdated('1.2.1', '1.2.1'), false, 'the same version is not an update')
  // A local build ahead of the registry (a checkout, a rollback, a yanked release) must not be advertised as
  // an update: `latest !== version` would have said yes and the "update" would be a downgrade.
  assert.equal(outdated('1.2.1', '1.3.2'), false, 'a version ahead of the registry is not an update')
  // "Cannot tell" is its own answer. An offline machine must never be described as up to date.
  assert.equal(outdated(undefined, '1.2.1'), undefined, 'an unreachable registry is unknown, not current')
  assert.equal(outdated('1.3.2', undefined), undefined, 'nothing installed is unknown too')
  assert.equal(outdated('1.3.2', 'unknown'), undefined, 'an unreadable on-disk version is unknown too')
} catch (error) {
  fail(`outdated rule: ${error.message}`)
}

// 10c — the first-party console page the desktop shell frames instead of the upstream control plane.
try {
  const html = mod.consolePageHtml()
  assert.ok(typeof html === 'string' && html.length > 2000, 'the console page is a real document')
  assert.ok(html.startsWith('<!doctype html>'), 'the console page is a complete HTML document')
  // It must talk to the same-origin proxy: that is the only way its data calls survive inside the shell.
  assert.ok(html.includes("'/hindsight/daemon'"), "the page reads data through /hindsight/daemon")
  // Memory text is arbitrary and must never be parsed as markup. `textContent` is the whole guard.
  assert.ok(!html.includes('innerHTML'), 'the page must not assign innerHTML anywhere')
  assert.ok(html.includes('textContent'), 'the page writes bank text through textContent')
  // No external origins: the shell cancels cross-origin subframes and the CSP is `connect-src 'self'`,
  // so a reference to another host would be dead weight at best and a silent half-render at worst.
  assert.ok(!/https?:\/\//.test(html), 'the page references no external origin')
} catch (error) {
  fail(`console page: ${error.message}`)
}

// 11 — the bundled-PostgreSQL version parser: pg0's `start --help` is the only place it is written.
try {
  const help = [
    'Options:',
    '  -V, --version <VERSION>    PostgreSQL version (must match bundled version) [default: 18.1.0]',
    '  -p, --port <PORT>          Port to listen on',
  ].join('\n')
  assert.equal(mod.parseBundledVersion(help), '18.1.0', 'the default in pg0 help is the bundled server version')
  assert.equal(mod.parseBundledVersion('no default here'), undefined, 'a help without a default yields nothing')
  assert.equal(mod.parseBundledVersion(undefined), undefined, 'a missing answer is unknown, never a version')
} catch (error) {
  fail(`bundled-version parser: ${error.message}`)
}

fs.rmSync(sandbox, { recursive: true, force: true })

if (problems.length > 0) {
  console.error(`check-service: ${problems.length} problem(s)`)
  for (const problem of problems) console.error('  ' + problem)
  process.exit(1)
}
console.log('check-service: patch reader, apply/effective round trip, drift rule and every prerequisite row hold offline')
