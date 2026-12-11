#!/usr/bin/env node
/**
 * The sixth gate: the row writer really round-trips a profile file.
 *
 * `writeRowConfig` is the one place this plugin edits another program's file by hand — a hand-rolled
 * indentation walk over `cordis.patch.yml`. Its failure modes are silent: a missing `config:` block writes
 * and then reads back empty, an unquoted `#` truncates a value, and a duplicate key wins or loses depending
 * on which YAML reader looks at it. None of that shows up in a static assertion, so this gate runs the real
 * function against a throwaway profile tree and reads the file back with the real reader.
 *
 * Run: node tools/check-row-writer.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'hs-row-'))
const profile = join(root, 'profiles', 'probe')
mkdirSync(profile, { recursive: true })

const patchFile = join(profile, 'cordis.patch.yml')
// Deliberately minimal and deliberately awkward: no `config:` block at all, and a neighbouring row right
// after ours, which is what a real profile looks like when this plugin's row was inserted by a patch.
writeFileSync(patchFile, [
  '- insert:',
  '    - id: hindsight-studio',
  '      name: dsh-hindsight-studio',
  '    - id: other',
  '      name: something-else',
  '',
].join('\n'), 'utf8')

// `profileDir()` prefers a `profiles/<name>` argument over this variable, so any such argument has to go
// first: under a wrapper that passes one (that is how the Host is invoked), this gate would rewrite the
// **real** profile and only notice afterwards via ENOENT on the temp path.
process.argv = process.argv.filter((argument) => !/[\\/]profiles[\\/][^\\/]+$/.test(argument))
process.env.DSH_PROFILE_DIR = profile
const mod = await import('../index.js')

const errors = []
const fail = (message) => errors.push(message)
const check = (ok, message) => { if (!ok) fail(message) }

try {
  const written = await mod.writeRowConfig({
    // A `#` in a path is the case that silently truncated the value before quoting went in.
    'storage.root': 'E:/a#b c',
    'service.autoStart': false,
    'plugin.target': 'cloud',
    // Outside ROW_WRITABLE on purpose: the settings form owns the ports, and this narrow writer only fills
    // the values the status card's guided setup can touch.
    'service.apiPort': 9539,
  })
  check(written.ok === true, `writeRowConfig failed: ${JSON.stringify(written)}`)
  check(Array.isArray(written.written) && written.written.length === 3,
    `expected 3 paths written, got ${JSON.stringify(written.written)}`)
  // Tripwire before anything else: `profileDir()` would prefer a `profiles/<name>` argv entry, so if one
  // ever slipped through, the destructive write would already have landed on the real profile — and every
  // assertion below would fail against the untouched temp file with a misleading message.
  check(typeof written.file === 'string' && resolve(written.file) === resolve(patchFile),
    `the writer edited ${JSON.stringify(written.file)}, not the throwaway profile`)

  const text = readFileSync(patchFile, 'utf8').replace(/\r\n/g, '\n')
  check(/\n      config:\n/.test(text), 'a config block was not created at the row indent')
  check(text.includes("root: 'E:/a#b c'"), 'a value containing # was not quoted')
  check(text.includes('autoStart: false'), 'a boolean must stay bare so the schema still sees a boolean')
  check(text.includes("target: 'cloud'"), 'a string must be quoted')
  check(!text.includes('apiPort'), 'a path outside ROW_WRITABLE must not be written')
  check(/    - id: other\n      name: something-else/.test(text), 'the neighbouring row changed')

  const intent = await mod.patchRowConfig()
  check(intent?.storage?.root === 'E:/a#b c', `root read back as ${JSON.stringify(intent?.storage?.root)}`)
  check(String(intent?.service?.autoStart) === 'false', `autoStart read back as ${JSON.stringify(intent?.service?.autoStart)}`)
  check(intent?.plugin?.target === 'cloud', `target read back as ${JSON.stringify(intent?.plugin?.target)}`)

  // A second write has to replace the leaf, not append a duplicate that another YAML reader might prefer.
  // A *different* value: re-writing the same one made the duplicate check vacuous — it would also have
  // passed if the writer appended a second leaf on every call.
  const beforeSecond = readFileSync(patchFile, 'utf8')
  await mod.writeRowConfig({ 'storage.root': 'E:/c#d e' })
  const after = readFileSync(patchFile, 'utf8')
  const occurrences = after.split('root:').length - 1
  check(occurrences === 1, `root was written ${occurrences} times`)
  const replaced = await mod.patchRowConfig()
  check(replaced?.storage?.root === 'E:/c#d e', `the second write did not replace the leaf (${JSON.stringify(replaced?.storage?.root)})`)

  // The backup has to be the state immediately before the last write, not the first one ever taken: the
  // first write created the `config:` block, so a backup from *before* it is the one that lacks the block.
  const backup = readFileSync(`${patchFile}.bak-before-studio-row`, 'utf8')
  check(backup === beforeSecond, 'the backup is not the file as it stood immediately before this write')

  // The engine update verb rewrites this leaf after installing a newer engine, so the round trip has to be
  // proven rather than assumed: `resolveEngineVersion` prefers this field on every plain start, and a write
  // that silently missed would downgrade the engine on the next restart.
  const pinned = await mod.writeRowConfig({ 'service.embedVersion': '1.3.2' })
  check(pinned.ok === true, `writing the engine version failed: ${JSON.stringify(pinned)}`)
  const afterPin = await mod.patchRowConfig()
  check(afterPin?.service?.embedVersion === '1.3.2',
    `the engine version read back as ${JSON.stringify(afterPin?.service?.embedVersion)}`)
  const pinText = readFileSync(patchFile, 'utf8').replace(/\r\n/g, '\n')
  const pinCount = pinText.split('embedVersion:').length - 1
  // "0" is the other way this assertion can fail (the key silently not written, because the path is not in
  // ROW_WRITABLE) — so the message names the count instead of assuming duplicates.
  check(pinCount === 1, `the engine version appears ${pinCount} time(s) in the row, expected exactly 1`)

  // A `'` is doubled on write (YAML escaping) and has to be un-doubled on read, or the row's own verify
  // fails and the write rolls back: a path with an apostrophe could never be stored.
  const quoted = await mod.writeRowConfig({ 'storage.root': "E:/it's#here" })
  check(quoted?.ok === true, `a value with an apostrophe failed to write: ${JSON.stringify(quoted)}`)
  check((await mod.patchRowConfig())?.storage?.root === "E:/it's#here", 'the apostrophe did not survive the round trip')

  // A key that is new to an *existing* group takes the other splice branch (`groupEnd`), whose bound
  // bookkeeping is separate from the "new group" path — the branch the stale-`end` slip lived in.
  const grown = await mod.writeRowConfig({ 'plugin.url': 'https://example.invalid/v1' })
  check(grown?.ok === true, `a new key in an existing group failed: ${JSON.stringify(grown)}`)
  const afterGrow = await mod.patchRowConfig()
  check(afterGrow?.plugin?.url === 'https://example.invalid/v1', 'the new key did not land in its group')
  check(afterGrow?.plugin?.target === 'cloud', 'adding a key dropped the neighbouring key')

  // A value that spans a line cannot round-trip (the reader is line-based), so the writer must report
  // `verify-failed` and put the file back — the only thing that keeps a half-written patch off disk.
  const beforeBad = readFileSync(patchFile, 'utf8')
  const bad = await mod.writeRowConfig({ 'storage.root': 'E:/a\nb' })
  check(bad?.ok === false && bad?.error === 'verify-failed', `an unroundtrippable value reported ${JSON.stringify(bad)}`)
  check(readFileSync(patchFile, 'utf8') === beforeBad, 'a failed write left the file changed')
} catch (error) {
  fail(`threw: ${error?.message ?? error}`)
} finally {
  rmSync(root, { recursive: true, force: true })
}

if (errors.length > 0) {
  console.error(`check-row-writer: ${errors.length} problem(s)`)
  for (const error of errors) console.error(`  ${error}`)
  process.exit(1)
}
console.log('check-row-writer: the row writer round-trips (config block created, scalars quoted, neighbour intact)')
