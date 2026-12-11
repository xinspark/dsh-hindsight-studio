#!/usr/bin/env node
// ============================================================================
// Client render smoke test — evaluate the Client half in a stub page.
// ----------------------------------------------------------------------------
// The Client half is plain JavaScript served to the browser, so it can be
// evaluated here: a stub `window.__ModuleLoader__` captures the factory, a stub
// `react` provides `createElement` / `useState` / `useEffect`, and a stub `ctx`
// records what `apply` registers. Then each slot entry is rendered once.
//
// What this proves (and nothing more): the module registers under the package
// name, `apply` registers the two slots with the documented options, the
// detail section filters other packages and `item` subjects out, the summary and
// page views render, and every `ctx.effect` disposer runs without throwing.
// It does not prove appearance, placement, or that the host accepts the slots.
//
// Usage: node tools/check-client.mjs   (included in `npm run check`)
// ============================================================================
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKAGE = 'dsh-hindsight-studio'
const ROW_ID = 'hindsight-studio'
const ROW_KEY = `${PACKAGE}#${ROW_ID}`
const SOURCE = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

const errors = []
const fail = (message) => errors.push(message)

// --- stub React -------------------------------------------------------------
// A function component is executed like React would render it, so hooks inside the tree (the status
// section's useEffect → fetch) really run and the smoke test covers them.
const element = (type, props, ...children) => {
  const merged = { ...(props ?? {}), ...(children.length > 0 ? { children: children.length === 1 ? children[0] : children } : {}) }
  return typeof type === 'function' ? type(merged) : { type, props: merged }
}
const React = {
  createElement: element,
  useState: (initial) => useStateStub(initial),
  // A ref is a mutable box the tree writes into from timer callbacks. The stub hands out a fresh box
  // per render, which is enough for a one-shot smoke render, and it must exist at all: a component
  // reaching for `useRef` used to crash the whole gate with "useRef is not a function" instead of
  // reporting what was wrong.
  useRef: (initial) => ({ current: initial }),
  useEffect: (effect) => { try { effect() } catch (error) { fail(`useEffect threw: ${error.message}`) } },
}

// --- stub page --------------------------------------------------------------
const opened = []
const appended = []
const removed = []
const document_ = {
  head: { append: (node) => appended.push(node) },
  createElement: () => ({
    dataset: {},
    textContent: '',
    remove: () => removed.push(true),
  }),
}
const window_ = {
  __ModuleLoader__: { load: (definition) => { window_.definition = definition } },
  open: (url) => { opened.push(url) },
}
const fetched = []
/**
 * One canned answer per endpoint.
 *
 * Serving the status payload for *every* URL made `/components` look like a status object, and the loaded
 * card then painted `undefined` for fields no real answer would be missing. The fixture has to be shaped
 * like each endpoint or the assertions about the loaded card judge the fixture instead of the page.
 */
const endpoints = {
  '/hindsight/status': {
    at: new Date(0).toISOString(),
    overall: 'degraded',
    plugin: { state: 'ok', installed: true, mounted: true, version: '0.0.0' },
    contract: { state: 'ok', serverMode: 'daemon', apiPort: 9539, jsonPort: 9539, envPort: 9539, mismatched: false },
    services: [
      { id: 'daemon', state: 'ok', port: 9539, controllable: true, managed: 'cli' },
      { id: 'llm', state: 'down', port: 9020, controllable: false, managed: 'external', error: 'ECONNREFUSED' },
    ],
    data: { state: 'ok', banks: 1, facts: 3 },
    drift: [],
  },
  '/hindsight/components': {
    at: new Date(0).toISOString(),
    root: '/r',
    configuredRoot: false,
    flags: { autoStart: false },
    plugin: {
      id: 'plugin',
      installed: true,
      mounted: true,
      version: '0.0.0',
      // The Host always sends `url` and `expected` with the connection; without them the upstream row
      // concatenates `undefined`, which is a fixture defect — the page would never see that shape.
      connection: { target: 'local', matches: true, url: 'http://127.0.0.1:9539', expected: { url: 'http://127.0.0.1:9539' } },
    },
    engine: { id: 'engine', installed: true, version: '1.2.1', wanted: undefined, pinned: false, latest: '1.2.1' },
    postgres: { id: 'postgres', installed: true, version: '18.1.0', wanted: '18.1.0', pg0: '1.0.0', running: undefined },
  },
  '/hindsight/prereqs': {
    at: new Date(0).toISOString(),
    ok: true,
    profile: 'dsh-hindsight',
    items: [
      { id: 'uv', state: 'ok', detail: '1.0.0', hint: '' },
      { id: 'config', state: 'ok', detail: 'two keys', hint: '' },
    ],
  },
  '/hindsight/effective': {
    at: new Date(0).toISOString(),
    profile: 'dsh-hindsight',
    file: '/r/.env',
    llm: {},
    embedding: {},
    rerank: { mode: 'native' },
    storage: { root: '/r', defaultRoot: '/r', configured: false },
  },
  '/hindsight/credentials': { targets: {} },
  '/hindsight/open': { ok: true, url: 'http://127.0.0.1:19077/dashboard', engine: true, running: true },
}
const fetchStub = async (url) => {
  fetched.push(url)
  const key = Object.keys(endpoints).find((prefix) => url.startsWith(prefix))
  const body = key === undefined ? {} : endpoints[key]
  return { ok: true, json: async () => body }
}

const context = vm.createContext({
  window: window_,
  document: document_,
  fetch: fetchStub,
  console,
  URL,
  setTimeout,
  // The console panel re-reads its address on a timer. A real interval would hold the process open for
  // eight seconds and the smoke test has no time axis; what has to exist is the call shape.
  setInterval: () => 0,
  clearInterval: () => {},
})

try {
  vm.runInContext(SOURCE, context, { filename: 'client.js' })
} catch (error) {
  console.error(`check-client: client.js does not evaluate: ${error.message}`)
  process.exit(1)
}

const definition = window_.definition
if (!definition) {
  console.error('check-client: the module never called window.__ModuleLoader__.load')
  process.exit(1)
}
if (definition.id !== PACKAGE) fail(`module id is ${definition.id}, expected ${PACKAGE}`)
if (typeof definition.factory !== 'function') fail('definition.factory is not a function')

// --- load the plugin -------------------------------------------------------
// `react` is stubbed for real; a Harness module the package declares in `dsh.client.inject` is stubbed
// as an empty object, so the Client half's graceful fallback (a missing primitives module) is what
// runs here. Anything undeclared cannot be resolved by the loader either and stays a failure.
const DECLARED_INJECT = new Set(
  JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))?.dsh?.client?.inject ?? [],
)
const requested = []
const requireStub = (id) => {
  requested.push(id)
  if (id === 'react') return React
  if (DECLARED_INJECT.has(id)) return {}
  throw new Error(`unexpected require("${id}")`)
}

let plugin
try {
  plugin = definition.factory(requireStub)
} catch (error) {
  console.error(`check-client: factory threw: ${error.message}`)
  process.exit(1)
}
if (!plugin || typeof plugin.apply !== 'function') fail('factory did not return { inject, apply }')
// `remote` is required by the plugin-manager seam: a dotted `remote.x` read only works from a context
// that injects the service, so the section could not install or remove the upstream plugin without it.
for (const service of ['slots', 'locale']) {
  if (!(plugin.inject ?? []).includes(service)) fail(`inject is missing "${service}"`)
}

// --- stub ctx --------------------------------------------------------------
const registrations = []
const dictionaries = []
const disposers = []
// Hooks are stored per call index and reused across bounded re-renders, so an effect that calls a setter
// actually changes what the next pass paints. A one-shot render left the status card on its `loading`
// branch forever, which made every assertion about the loaded card (drift row, component axes, the
// 「可更新」 rule) unfalsifiable: the text scan could only ever see three literals that cannot be undefined.
let hookSlots = []
let hookIndex = 0
let stateDirty = false
const useStateStub = (initial) => {
  const index = hookIndex
  hookIndex += 1
  if (hookSlots[index] === undefined) hookSlots[index] = { value: typeof initial === 'function' ? initial() : initial }
  const box = hookSlots[index]
  return [box.value, (next) => {
    box.value = typeof next === 'function' ? next(box.value) : next
    stateDirty = true
  }]
}
// Optional Client services are read through `ctx.get`, so the stub has to be able to answer one — otherwise
// a feature that depends on a service ("does this Host have a Plugins page?") can only ever be tested on its
// absent branch. Each case sets `services` before a render.
let services = {}
const ctx = {
  get: (key) => services[key],
  effect: (callback, label) => {
    const disposer = callback()
    disposers.push([label ?? 'effect', disposer])
    return () => {}
  },
  locale: {
    register: (namespace, languages) => { dictionaries.push([namespace, languages]); return () => {} },
    // `bind(ns)` is what a navigation row needs: its label is a thunk the shell re-reads on every
    // projection, so the plugin binds a translator at activation. The stub resolves against the
    // registered Chinese dictionary, which is where a key typo has to fail.
    bind: (namespace) => (key) => {
      const found = dictionaries.find((entry) => entry[0] === namespace)
      const text = found?.[1]?.zh?.[key]
      if (typeof text !== 'string') fail(`locale key "${key}" is missing from ${namespace}`)
      return text
    },
  },
  slots: {
    // `ctx.slots.inject` takes a generator: its body only runs when the returned
    // iterator is driven, so the stub drives it to completion exactly as the host does.
    inject: (slot, callback) => {
      const iterator = callback()
      if (iterator && typeof iterator.next === 'function') {
        let step = iterator.next()
        while (step.done !== true) step = iterator.next(step.value)
      }
      return () => {}
    },
    register: (options, component) => { registrations.push({ options, component }); return () => {} },
  },
}

try {
  plugin.apply(ctx)
} catch (error) {
  console.error(`check-client: apply threw: ${error.message}`)
  process.exit(1)
}

const rowRegistration = registrations.find((entry) => entry.options.name === 'plugins.row.config')
const sectionRegistrations = registrations.filter((entry) => entry.options.name === 'plugins.detail.section')
const sectionRegistration = sectionRegistrations.find((entry) => entry.options.id === `${ROW_ID}.status`)
const starRegistration = sectionRegistrations.find((entry) => entry.options.id === `${ROW_ID}.star`)
if (!rowRegistration) fail('plugins.row.config was not registered')
if (!sectionRegistration) fail('plugins.detail.section (the status card) was not registered')
// The star line is its own section, so it is neither inside the status card nor inside the form.
if (!starRegistration) fail('plugins.detail.section (the star line) was not registered')
if (starRegistration && starRegistration.options.order !== 80) {
  fail(`the star line order is ${starRegistration.options.order}, expected 80 (below the status card, above a market source row)`)
}
if (starRegistration && sectionRegistration && starRegistration.options.order <= sectionRegistration.options.order) {
  fail('the star line must come after the status card')
}
if (rowRegistration && rowRegistration.options.key !== ROW_KEY) fail(`row.config key is ${rowRegistration.options.key}, expected ${ROW_KEY}`)
if (sectionRegistration && sectionRegistration.options.id !== `${ROW_ID}.status`) fail(`detail.section id is ${sectionRegistration.options.id}`)
if (sectionRegistration && sectionRegistration.options.order !== 50) fail('detail.section order is not 50')

// The sidebar navigation row and the main panel behind it are one feature in two halves: the list id
// addresses the `main` panel by key, and a row whose panel is missing throws on click and leaves the
// previous selection in place. Both, or neither.
const panelListRegistration = registrations.find((entry) => entry.options.name === 'sidebar.panellist')
const mainRegistration = registrations.find((entry) => entry.options.name === 'main')
if (!panelListRegistration) fail('sidebar.panellist was not registered')
if (!mainRegistration) fail('main was not registered')
if (panelListRegistration && mainRegistration && panelListRegistration.options.id !== mainRegistration.options.key) {
  fail(`the navigation row id "${panelListRegistration.options.id}" does not address its main panel "${mainRegistration.options.key}"`)
}
if (panelListRegistration && typeof panelListRegistration.options.label !== 'function') {
  fail('the navigation row label must be a thunk, so it follows the active locale without re-registering')
}

const [dictionary] = dictionaries
if (!dictionary) fail('no locale dictionary was registered')
else {
  if (dictionary[0] !== 'hindsightStudio') fail(`locale namespace is ${dictionary[0]}`)
  const languages = Object.keys(dictionary[1] ?? {})
  if (languages.length !== 8) fail(`locale dictionary carries ${languages.length} languages, expected 8`)
  const keySets = new Set(languages.map((language) => Object.keys(dictionary[1][language]).sort().join(',')))
  if (keySets.size !== 1) fail('locale dictionary key sets differ across languages')

  // A half-translated line is worse than an untranslated one: the reader hits a script they cannot
  // parse in the middle of an English sentence. Measured cause: 16 lines quoted the Chinese label of a
  // control instead of the English one, and nothing objected.
  for (const [key, value] of Object.entries(dictionary[1].en ?? {})) {
    const hit = /[\u4e00-\u9fff\u300c\u300d]/.exec(String(value))
    if (hit !== null) fail(`the English value of "${key}" still contains "${hit[0]}"`)
  }

  // Every key the page asks for has to exist: DSH's translator answers a miss with `undefined`, which
  // is painted as the word `undefined`. Literal keys are read from the source; the three families the
  // page builds by concatenation are checked against the ids the Host actually reports, because a
  // missing member of those families is never a literal in the source at all.
  const zh = dictionary[1].zh ?? dictionary[1][languages[0]]
  const keys = new Set(Object.keys(zh ?? {}))
  for (const match of SOURCE.matchAll(/\bt\('([A-Za-z0-9_.]+)'\)/g)) {
    if (!keys.has(match[1])) fail(`the page asks for "${match[1]}", which the dictionary does not carry`)
  }
  // A key can also arrive as a literal passed to a variable (`t(leadKey)` with `'wiz.llm.lead'`), which
  // the `t('…')` scan above cannot see. Every literal that starts with one of this dictionary's own
  // namespaces is treated as a key claim, so a typo cannot hide behind a variable.
  const prefixes = new Set([...keys].map((key) => key.split('.')[0]).filter((part) => part !== ''))
  for (const match of SOURCE.matchAll(/'([A-Za-z][A-Za-z0-9_]*\.[A-Za-z0-9_.]+)'/g)) {
    const candidate = match[1]
    if (!prefixes.has(candidate.split('.')[0])) continue
    // `'st.f.'` is a concatenation prefix, not a key.
    if (candidate.endsWith('.')) continue
    if (keys.has(candidate)) continue
    fail(`a literal "${candidate}" looks like a dictionary key but is not in the dictionary`)
  }

  const families = {
    'st.f.': ['console', 'control', 'plane', 'daemon', 'llm', 'rerank'],
    'st.pre.': ['uv', 'postgres', 'config', 'port', 'cache', 'disk', 'engine'],
    'st.comp.': ['engine', 'postgres', 'plugin'],
  }
  for (const [prefix, ids] of Object.entries(families)) {
    for (const id of ids) {
      if (!keys.has(prefix + id)) fail(`the page builds "${prefix}${id}" by concatenation and the dictionary lacks it`)
    }
  }
}

// --- render every view -----------------------------------------------------
const t = (key) => key
/**
 * Invoke every `onClick` the tree carries.
 *
 * Hooks are stubbed, so a render proves nothing about the handlers: a button wired to a name the file
 * never defined is invisible to a smoke test until a person clicks it and nothing happens. The stub
 * `fetch`/`window` make every handler callable here.
 */
const clickAll = (label, node, budget = 0) => {
  if (budget > 4000 || node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) clickAll(label, child, budget + 1)
    return
  }
  if (typeof node !== 'object') return
  if (node.props !== undefined && typeof node.props.onClick === 'function') {
    try {
      const result = node.props.onClick({ preventDefault() {}, stopPropagation() {}, target: {}, currentTarget: {} })
      // An `async` handler's rejection cannot be caught by this synchronous try/catch; without this it
      // escaped as an unhandled rejection and killed the whole gate with a stack trace.
      if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
        result.then(undefined, (error) => fail(`${label}: an async onClick rejected: ${error?.message ?? error}`))
      }
    } catch (error) {
      fail(`${label}: an onClick threw: ${error.message}`)
    }
  }
  if (node.props !== undefined && typeof node.props.onToggle === 'function') {
    try {
      const result = node.props.onToggle({ preventDefault() {}, stopPropagation() {}, target: {}, currentTarget: {} })
      if (result !== null && typeof result === 'object' && typeof result.then === 'function') {
        result.then(undefined, (error) => fail(`${label}: an async onToggle rejected: ${error?.message ?? error}`))
      }
    } catch (error) {
      fail(`${label}: an onToggle threw: ${error.message}`)
    }
  }
  if (node.props !== undefined) clickAll(label, node.props.children, budget + 1)
}
/**
 * Every string that would be painted, flattened.
 *
 * A dictionary miss or an undefined variable does not throw — it renders the word `undefined` into
 * the panel (measured: `undefined · undefined` at the bottom of the status card, from a note whose
 * label and detail had both gone missing). Collecting the text is the only way a smoke test sees it.
 */
const paintText = (node, out = [], budget = 0) => {
  if (budget > 4000 || node === null || node === undefined) return out
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node))
    return out
  }
  if (Array.isArray(node)) {
    for (const child of node) paintText(child, out, budget + 1)
    return out
  }
  if (typeof node === 'object' && node.props !== undefined) paintText(node.props.children, out, budget + 1)
  return out
}
const render = (label, component, props) => {
  try {
    // Bounded re-render: effects that call a setter mark the pass dirty, and the component is re-invoked
    // with the stored hook state (up to four passes) so the loaded branches are actually painted.
    let node
    hookSlots = []
    for (let pass = 0; pass < 4; pass += 1) {
      hookIndex = 0
      stateDirty = false
      node = component({ t, ...props })
      if (!stateDirty) break
    }
    return node
  } catch (error) {
    fail(`${label} threw: ${error.message}`)
    return undefined
  }
}

/**
 * Render once, let the probes settle, then render again with the state they wrote.
 *
 * The status card paints nothing but its loading line until `setSnap` runs, and those setters fire from
 * promise callbacks — so a single synchronous render could never reach the branch every assertion about the
 * loaded card is about. Draining the microtask queue between the two passes is enough: the fetch stub
 * resolves immediately, and the hook slots keep what the setters stored.
 */
const renderAfterFlush = async (label, component, props, hops = 1) => {
  render(label, component, props)
  // `hops` is the number of async settlements to wait for, not a style knob: one panel needs two of them
  // (fetch the address, then ask the shell for a guest lease), and with a single hop the second one lands
  // after the last render and its branch is never painted — the assertion would pass on a tree that has
  // not finished deciding.
  let node
  for (let hop = 0; hop < hops; hop += 1) {
    for (let tick = 0; tick < 8; tick += 1) await Promise.resolve()
    hookIndex = 0
    stateDirty = false
    try {
      node = component({ t, ...props })
    } catch (error) {
      fail(`${label} threw on a later pass: ${error.message}`)
      return undefined
    }
  }
  return node
}

if (rowRegistration) {
  const summary = render('row.config summary', rowRegistration.component, { view: 'summary' })
  if (summary === undefined || summary === null) fail('row.config summary rendered nothing')
  const page = render('row.config page', rowRegistration.component, { view: 'page', ctx, form: undefined })
  if (page === undefined || page === null) fail('row.config page rendered nothing without a form')
  // A configured page, so the key rows exist and can be clicked: a handler that names a function the
  // file never defined renders perfectly and does nothing when clicked, which is the one failure a
  // render-only smoke test cannot see (measured: `onClick: () => saveSecret(target)` against a
  // `saveSecrets` definition — the key field silently refused to save).
  const configured = render('row.config configured', rowRegistration.component, {
    view: 'page',
    ctx,
    // The component gates on `form.state.status === 'ready'` and `writable !== false`; the old fixture
    // nested the state one level too deep, so the page rendered the read-only paragraph and the clicks
    // below walked a <p> with no handlers — the one case this block exists to cover was never exercised.
    form: { state: { status: 'ready', writable: true, revision: 1, value: {} }, mutate: () => true },
  })
  if (configured === undefined || configured === null) fail('row.config page rendered nothing with a form')
  if (paintText(configured).includes(t('config.unavailable'))) {
    fail('row.config rendered the read-only paragraph for a ready, writable form')
  }
  clickAll('row.config configured', configured)
}

if (sectionRegistration) {
  const consolePage = render('main console page', mainRegistration?.component, { ctx })
  if (consolePage === undefined || consolePage === null) fail('the console page rendered nothing')
  const rowGlyph = render('sidebar.panellist glyph', panelListRegistration?.component, { size: 16 })
  if (rowGlyph === undefined || rowGlyph === null) fail('the navigation row rendered no glyph')

  const item = render('detail.section item', sectionRegistration.component, { subject: { kind: 'item', id: 'x' } })
  if (item !== null) fail('detail.section rendered for an item subject (it has no pkg)')
  // The star line carries the same filter: a stranger's page must never ask for a star.
  const starItem = render('detail.star item', starRegistration?.component, { subject: { kind: 'item', id: 'x' } })
  if (starItem !== null) fail('the star line rendered for an item subject')
  const starForeign = render('detail.star foreign', starRegistration?.component, {
    subject: { kind: 'bundle', pkg: { name: 'other-plugin', enabled: true, rows: [] } },
  })
  if (starForeign !== null) fail('the star line rendered on another package page')
  const starOwn = render('detail.star own', starRegistration?.component, {
    subject: { kind: 'bundle', pkg: { name: PACKAGE, enabled: true, version: '0.1.0', rows: [] } },
  })
  if (starOwn === undefined || starOwn === null) fail('the star line rendered nothing for this package')
  // The ⭐ is part of the dictionary text, not an icon: check the text itself, because the render stub's
  // translator is a stand-in and would happily paint a key name.
  const starZh = dictionaries[0]?.[1]?.zh?.star
  if (typeof starZh !== 'string' || !starZh.includes('⭐')) {
    fail('the dictionary entry the star line paints does not carry ⭐')
  }
  const starDisabled = render('detail.star disabled', starRegistration?.component, {
    subject: { kind: 'bundle', pkg: { name: PACKAGE, enabled: false, rows: [] } },
  })
  if (starDisabled !== null) fail('the star line rendered on a switched-off plugin page')
  const foreign = render('detail.section foreign', sectionRegistration.component, { subject: { kind: 'bundle', pkg: { name: 'other-plugin', enabled: true, rows: [] } } })
  if (foreign !== null) fail('detail.section rendered on another package page')
  const own = await renderAfterFlush('detail.section own', sectionRegistration.component, {
    subject: { kind: 'bundle', pkg: { name: PACKAGE, enabled: true, version: '0.1.0', rows: [{ rowId: ROW_ID, moduleName: PACKAGE, enabled: true }] } },
  })
  if (own === undefined || own === null) fail('detail.section rendered nothing for this package')
  // The loaded card is what the assertions below are about; if only the loading placeholder painted, every
  // one of them would be vacuous.
  if (!paintText(own).join(' ').includes('st.axis.services')) {
    fail('the status card never painted its loaded branch (only the loading placeholder rendered)')
  }
  // Nothing on the panel may say `undefined`: a missing dictionary key or a missing value is a bug in
  // the page, not something the reader should have to interpret.
  const painted = paintText(own)
  for (const [index, text] of painted.entries()) {
    if (/\bundefined\b/.test(text)) {
      // The neighbours are the only clue a reader has: the offending string is usually one segment of a row.
      fail(`detail.section painted "${text.slice(0, 80)}" — a value or a dictionary key is missing (near: ${painted.slice(Math.max(0, index - 3), index + 4).map((part) => JSON.stringify(part)).join(' ')})`)
    }
  }
  const disabledRow = render('detail.section row', sectionRegistration.component, {
    subject: { kind: 'row', pkg: { name: PACKAGE, enabled: true, rows: [] }, row: { rowId: ROW_ID, moduleName: PACKAGE, enabled: false } },
  })
  // A switched-off row asks for nothing, so the card is not drawn at all: a greyed-out status
  // card on a disabled plugin only invites somebody to read it as a fault (same rule as
  // dsh-ops: `detail.js:116-118`).
  if (disabledRow !== null) fail('detail.section rendered for a disabled row')
}

// --- the engine row's update notice, both directions ------------------------
// 「可更新」 was suppressed for a pinned engine version, which hid the only notice that says a newer engine
// exists — exactly when the pin made it matter. A badge that is always on is as wrong as one that is never
// on, so both states are asserted, and the fixture mutates the single payload the way the Host would.
if (sectionRegistration) {
  const engineFixture = endpoints['/hindsight/components'].engine
  const ownSubject = {
    subject: { kind: 'bundle', pkg: { name: PACKAGE, enabled: true, version: '0.1.0', rows: [{ rowId: ROW_ID, moduleName: PACKAGE, enabled: true }] } },
  }
  engineFixture.version = '1.2.1'
  engineFixture.latest = '1.3.2'
  engineFixture.pinned = true
  engineFixture.outdated = true
  const pinnedOutdated = await renderAfterFlush('detail.section engine outdated', sectionRegistration.component, ownSubject)
  if (!paintText(pinnedOutdated).includes('st.comp.updatable')) {
    fail('the engine row hid 「可更新」 for a pinned engine that has a newer version')
  }
  // …and the target version is on the row, or the reader cannot tell what the click will install.
  if (!paintText(pinnedOutdated).some((text) => text.includes('1.2.1 → 1.3.2'))) {
    fail('the engine row did not name the version it would move to')
  }
  // The third answer: "cannot tell" (registry offline) is neither an update nor a claim of being current.
  engineFixture.outdated = undefined
  const unknownLatest = await renderAfterFlush('detail.section engine unknown', sectionRegistration.component, ownSubject)
  if (paintText(unknownLatest).includes('st.comp.updatable')) {
    fail('the engine row advertised an update it could not verify')
  }
  // Restore the shared payload for anything that renders after this block.
  engineFixture.latest = '1.2.1'
  engineFixture.pinned = false
  engineFixture.outdated = false
}

// --- the console panel's route to the plugin page ---------------------------
// `pluginNavigation.openBundle(pkg)` is the native way in; `layout.selectPanel('plugins')` is the fallback
// the plugin manager itself uses. Both are optional services, so all three cases are asserted: the bundle
// is opened when the service exists, the panel is selected when only layout exists, and no button is drawn
// when neither does — a button that cannot do anything is worse than no button.
if (mainRegistration) {
  const opened = []
  const stopped = { ok: true, url: 'http://127.0.0.1:19077/', engine: true, running: false }
  const openFixture = endpoints['/hindsight/open']
  Object.assign(openFixture, stopped)

  services = { pluginNavigation: { openBundle: (name) => opened.push(name) } }
  const withNavigation = await renderAfterFlush('main console stopped (navigation)', mainRegistration.component, { ctx })
  if (!paintText(withNavigation).includes('panel.openDetail')) {
    fail('the stopped console panel offered no way to the plugin page')
  }
  clickAll('main console stopped (navigation)', withNavigation)
  if (opened.length !== 1 || opened[0] !== PACKAGE) {
    fail(`the plugin-page button opened ${JSON.stringify(opened)}, expected exactly ["${PACKAGE}"]`)
  }

  const selected = []
  services = { layout: { selectPanel: (panel) => selected.push(panel) } }
  const withLayout = await renderAfterFlush('main console stopped (layout)', mainRegistration.component, { ctx })
  clickAll('main console stopped (layout)', withLayout)
  if (selected.length !== 1 || selected[0] !== 'plugins') {
    fail(`the fallback selected ${JSON.stringify(selected)}, expected exactly ["plugins"]`)
  }

  services = {}
  const alone = await renderAfterFlush('main console stopped (no services)', mainRegistration.component, { ctx })
  if (paintText(alone).includes('panel.openDetail')) {
    fail('the console panel drew a plugin-page button with no way to reach a Plugins page')
  }
  // Restore the address as well: the stopped fixture above used a bare origin, and leaving it behind made
  // the shell assertions read a URL this gate never meant to assert against.
  Object.assign(openFixture, { running: true, url: 'http://127.0.0.1:19077/dashboard' })
}

// --- the desktop shell embeds through a guest lease, not a frame -------------
// The shell cancels every subframe navigation outside `dsh-app://app/` before a request is made, so an
// <iframe> there is a blank rectangle by construction. What survives is the shell's own guest lease — the
// mechanism its right-side browser is built on — attached as a <webview>. Both branches are asserted,
// because "frame it anyway" (blank) and "never use the guest" (losing the console in the shell) are each a
// different regression, and the guest branch also pins the three attributes the shell matches on.
if (mainRegistration) {
  const findNode = (node, predicate, budget = 0) => {
    if (budget > 4000 || node === null || node === undefined) return undefined
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = findNode(child, predicate, budget + 1)
        if (found !== undefined) return found
      }
      return undefined
    }
    if (typeof node !== 'object' || node.props === undefined) return undefined
    if (predicate(node)) return node
    return findNode(node.props.children, predicate, budget + 1)
  }

  // A stand-in for the shell's bridge: the real one is acquired over IPC, which this gate cannot speak.
  const released = []
  const acquired = []
  window_.dshDesktop = {
    browser: {
      acquire: (workspace) => {
        acquired.push(workspace)
        return Promise.resolve({ lease: 'lease-test-1', partition: 'dsh-sidebar-browser-test' })
      },
      release: (lease) => {
        released.push(lease)
        return Promise.resolve()
      },
    },
  }

  const guestView = await renderAfterFlush('main console guest', mainRegistration.component, { ctx }, 3)
  const webview = findNode(guestView, (node) => node.type === 'webview')
  if (webview === undefined) {
    fail('the desktop shell drew no webview guest for the console')
  } else {
    if (webview.props.name !== 'lease-test-1') {
      fail(`the guest was named ${JSON.stringify(webview.props.name)}, not the lease the shell issued`)
    }
    if (webview.props.partition !== 'dsh-sidebar-browser-test') {
      fail(`the guest used partition ${JSON.stringify(webview.props.partition)}, not the approved one`)
    }
    // The shell approves an attach only for `about:blank#<lease>`; the console loads afterwards.
    if (webview.props.src !== 'about:blank#lease-test-1') {
      fail(`the guest's attach URL was ${JSON.stringify(webview.props.src)}, which the shell refuses`)
    }
  }
  if (acquired.length !== 1) {
    fail(`the panel asked the shell for ${acquired.length} guests, expected exactly 1 (each lease is released on unmount)`)
  }
  if (findNode(guestView, (node) => node.props !== undefined && node.props.className === 'hs-page-frame') !== undefined) {
    fail('the desktop shell also drew an iframe, which it can never render')
  }

  // One of the two reload-loop guards is checkable here, the other is not.
  //
  // Checkable: navigating without asking the guest where it already is. `dom-ready` fires after every
  // navigation, so a load that never compares addresses re-navigates across re-renders (measured: the
  // panel's content pulsed between blank and loaded).
  //
  // NOT checkable here: that the `dom-ready` listener removes itself. A string search for it is satisfied
  // by the effect's cleanup line alone — deleting the self-removal still matched, so the rule could never
  // fail. A behavioural assertion would need a DOM element the stub's ref cannot assign. It stays an
  // on-machine check, recorded as such in the CHANGELOG.
  if (!SOURCE.includes('element.getURL(')) {
    fail('the guest is navigated without asking where it already is — a reload loop waits there')
  }

  // 刷新 re-reads the address and reloads the page; it must not take a second lease.
  //
  // The shell stamps a lease `attached` when it approves the first attach and refuses every later attach
  // of the same one (app.asar lib/browser-guests-*.js:114,118). Re-leasing on reload would be wasteful but
  // correct; re-attaching a spent lease is the defect that was shipped — any state change away from
  // `ready` unmounted the guest, and the panel never came back.
  clickAll('main console guest (reload)', guestView)
  if (released.length !== 0) {
    fail(`the panel released ${JSON.stringify(released)} on 刷新 — a spent lease cannot be re-attached`)
  }
  if (acquired.length !== 1) {
    fail(`刷新 asked the shell for ${acquired.length} guests, expected the one it already holds`)
  }
  if (!SOURCE.includes('element.reload(')) {
    fail('刷新 does not reload the page it already shows — it only re-reads the address')
  }

  // A console that goes down keeps its guest mounted and hidden. Unmounting it spends the lease, and the
  // next start would then need a lease this panel can no longer obtain: the blank-forever path.
  const downFixture = endpoints['/hindsight/open']
  const wasRunning = downFixture.running
  downFixture.running = false
  const parked = await renderAfterFlush('main console guest (console down)', mainRegistration.component, { ctx }, 3)
  if (findNode(parked, (node) => node.type === 'webview') === undefined) {
    fail('the console going down unmounted the guest — its lease is spent and the panel cannot come back')
  }
  const stageNode = findNode(parked, (node) => node.props !== undefined && node.props.className === 'hs-page-stage')
  if (stageNode === undefined || stageNode.props.hidden !== true) {
    fail('the guest stayed visible while the console was reported down')
  }
  if (!paintText(parked).includes('panel.stoppedHint')) {
    fail('the guest hid the console without saying why')
  }
  downFixture.running = wasRunning

  // Outside the shell there is no bridge, and the plain frame is correct there.
  delete window_.dshDesktop
  const webView = await renderAfterFlush('main console web', mainRegistration.component, { ctx })
  const frame = findNode(webView, (node) => node.props !== undefined && node.props.className === 'hs-page-frame')
  if (frame === undefined) {
    fail('the console panel dropped the frame outside the desktop shell')
  } else if (frame.props.src !== 'http://127.0.0.1:19077/dashboard') {
    fail(`a browser tab framed ${JSON.stringify(frame.props.src)}, not the upstream control plane`)
  }
}

// --- handlers that call a name the file never defined -----------------------
// A collapsed card keeps its handlers out of the rendered tree, so walking a render cannot reach them
// (measured: the key rows live inside cards that start collapsed, and a dangling onClick name there
// renders perfectly and does nothing when clicked). Read the source instead: every handler whose
// first statement calls an identifier must call one this file defines.
{
  const source = SOURCE
  const globals = new Set([
    'window', 'document', 'console', 'fetch', 'Math', 'String', 'Number', 'Boolean', 'JSON', 'Array',
    'Object', 'Promise', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
    'encodeURIComponent', 'decodeURIComponent', 'parseInt', 'parseFloat', 'isNaN', 'alert',
    'if', 'while', 'for', 'switch', 'return', 'typeof',
  ])
  // Everything a handler may legitimately call: `const f =`, `function f(`, and the destructured
  // setters `const [open, setOpen] = useState(...)`.
  // Comments are stripped first: a name that only appears in prose used to count as "defined", which is
  // exactly the typo class this block exists for. Destructured parameter names count as bound too.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
  const bound = new Set([...code.matchAll(/(?:const|let|function)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]))
  for (const match of code.matchAll(/\(\s*\{([^}]*)\}\s*\)\s*=>/g)) {
    for (const part of match[1].split(',')) {
      const name = part.split(':').pop().split('=')[0].trim()
      if (/^[A-Za-z_$][\w$]*$/.test(name)) bound.add(name)
    }
  }
  for (const match of source.matchAll(/const\s*\[([^\]]+)\]\s*=/g)) {
    for (const part of match[1].split(',')) {
      const name = part.trim()
      if (name !== '') bound.add(name)
    }
  }
  const called = new Set()
  // Collected from `code` (comments already stripped), like `bound` above: mixing the two made a
  // commented-out definition look real and a commented-out call look like a dangling name.
  for (const match of code.matchAll(
    /on(?:Click|Change|Toggle|Submit|Input|Focus|Blur):\s*(?:function\b[^(]*\([^)]*\)|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)\s*\{?\s*([A-Za-z_$][\w$]*)\s*\(/g,
  )) {
    called.add(match[1])
  }
  for (const name of called) {
    if (globals.has(name) || bound.has(name)) continue
    fail(`a handler calls "${name}", which this file never defines`)
  }
}

// --- the 使用说明 dialog still says all eight steps --------------------------
// Measured 2026-11-16: the guided dialog's steps drifted from what the pages show (a bare path where the
// page spells out the default, raw `local` / `cloud` / `custom` where the page shows words, buttons
// where the page has a switch). It cannot be rendered here — it only exists once a button sets state,
// and the hook stub's setter is a no-op — so read its source, sliced per step. Slicing the whole
// component proved vacuous: the field tables that sit nearby contain every one of these keys and
// satisfied the check even with the steps emptied.
//
// The dialog is now a read-only walkthrough, so the second assertion matters as much as the first: a
// 「说明」 that writes is exactly what a person does not expect.
{
  const sliceBetween = (from, to) => {
    const start = SOURCE.indexOf(from)
    const end = start < 0 ? -1 : SOURCE.indexOf(to, start)
    return start < 0 || end < 0 ? undefined : SOURCE.slice(start, end)
  }
  const step = (label, from, to, needles) => ({ label, body: sliceBetween(from, to), needles })
  const steps = [
    step('storage-root', "stepBody('s1'", "stepBody('s2'",
      ["'config.storageRoot.hint'", "'wiz.use.1a'", "'wiz.use.1b'", "'wiz.use.1c'", "'f.storageRoot'"]),
    step('llm', "stepBody('s2'", "stepBody('s3'",
      ["'g.llm.hint'", "'wiz.use.2a'", "'wiz.use.2b'", "'wiz.use.2c'", "'wiz.use.2d'", "'f.apiBaseUrl'", "'f.secretLlm'"]),
    step('embedding', "stepBody('s3'", "stepBody('s4'",
      ["'g.embedding.hint'", "'wiz.use.3a'", "'wiz.use.3b'", "'wiz.use.3c'", "'f.secretEmbedding'"]),
    step('rerank', "stepBody('s4'", "stepBody('s5'",
      ["'g.rerank.hint'", "'wiz.use.4a'", "'wiz.use.4b'", "'wiz.use.4c'", "'f.secretRerank'"]),
    step('engine', "stepBody('s5'", "stepBody('s6'",
      ["'wiz.s3.lead'", "'wiz.use.5a'", "'wiz.use.5b'"]),
    step('plugin-target', "stepBody('s6'", "stepBody('s7'",
      ["'wiz.s4.lead'", "'wiz.use.6a'", "'wiz.use.6b'", "'st.f.pluginAt'"]),
    step('start-all', "stepBody('s7'", "stepBody('s8'",
      ["'wiz.s5.lead'", "'wiz.use.7a'", "'wiz.use.7b'", "'f.serviceAutoStart'"]),
    step('console', "stepBody('s8'", "hs-modal', role: 'dialog'",
      ["'wiz.s6.lead'", "'wiz.use.8a'", "'wiz.use.8b'", "'wiz.use.8c'", "'wiz.use.8d'", "'st.f.console'"]),
  ]
  for (const entry of steps) {
    if (entry.body === undefined) {
      fail(`the ${entry.label} step of the usage dialog is not between the markers this check slices`)
      continue
    }
    for (const needle of entry.needles) {
      if (!entry.body.includes(needle)) fail(`the ${entry.label} step of the usage dialog lost ${needle}`)
    }
  }
  const guide = sliceBetween('function UsageGuide(props)', '/** One component as fact rows')
  if (guide === undefined) fail('the usage dialog is not where this check expects it')
  else if (guide.includes("method: 'POST'")) fail('the usage dialog writes: it must only read')
  else if (guide.includes('hs-input')) fail('the usage dialog draws an input: it is a walkthrough, not a form')
}
// --- effects and cleanup ---------------------------------------------------
for (const [label, disposer] of disposers) {
  if (typeof disposer !== 'function') { fail(`effect "${label}" returned no disposer`); continue }
  try {
    disposer()
  } catch (error) {
    fail(`effect "${label}" disposer threw: ${error.message}`)
  }
}
if (appended.length !== 1) fail(`the stylesheet was appended ${appended.length} times, expected 1`)
if (removed.length !== 1) fail('the stylesheet disposer did not remove the node')
for (const id of requested) {
  if (id !== 'react' && !DECLARED_INJECT.has(id)) {
    fail(`the factory required "${id}", which a plain Client half cannot resolve`)
  }
}

await new Promise((resolve) => setTimeout(resolve, 0))
if (fetched.length === 0) fail('nothing probed the Host half')
if (!fetched.includes('/hindsight/status')) fail('the status section never probed the Host snapshot')
// The settings page compares the saved intent with the daemon-side values; without this probe the
// drift row and the Apply button would both quietly disappear.
if (!fetched.includes('/hindsight/effective')) fail('the settings page never asked for the daemon-side values')
// The console page is a frame, so it has to learn its address from the Host: the panel cannot guess a
// port, and the one target whose URL carries a token is never answered this way.
const openRequests = fetched.filter((url) => url.startsWith('/hindsight/open'))
if (!openRequests.some((url) => url === '/hindsight/open?id=console&json=1')) {
  fail('the console page never asked the Host for the console address')
}
if (openRequests.some((url) => url.includes('id=control') && url.includes('json='))) {
  fail('the Client half asked the Host for the control center address, whose URL carries the access token')
}
// The navigation row's label is a thunk the shell re-reads on every projection, and nothing else calls
// the bound translator — so a typo in `panel.title` could only ever fail here.
if (panelListRegistration) {
  try {
    const label = panelListRegistration.options.label()
    if (typeof label !== 'string' || label === '') fail('the navigation row label is empty')
  } catch (error) {
    fail(`the navigation row label threw: ${error.message}`)
  }
}

const allowed = new Set([
  '/hindsight/status',
  '/hindsight/test',
  '/hindsight/service',
  '/hindsight/job',
  '/hindsight/apply',
  '/hindsight/row-config',
  '/hindsight/credentials',
  '/hindsight/effective',
  '/hindsight/operations',
  '/hindsight/prereqs',
  '/hindsight/components',
  // Address resolution for a page the Host owns. It writes nothing; the launch variant only asks the
  // Host to open a window, which is why a renderer popup is never used.
  '/hindsight/open',
])
for (const url of fetched) {
  if (!allowed.has(url.split('?')[0])) fail(`an unexpected endpoint was probed: ${url}`)
}

// The list above used to be a snapshot of "whatever this run happened to fetch", which had two faults:
// five declared endpoints were never covered, and adding a legitimate call turned the gate red for
// being new. Reading every `/hindsight/…` literal makes it a rule rather than a spelling convention:
// an inline literal or a concatenated route used to slip past a scan that only knew `const NAME = '…'`.
for (const [, endpoint] of SOURCE.matchAll(/'(\/hindsight\/[^']*)'/g)) {
  const path = endpoint.split('?')[0]
  if (!allowed.has(path)) {
    fail(`the Client half declares ${endpoint} but this gate allows no request to ${path}`)
  }
}

if (errors.length > 0) {
  console.error(`check-client: ${errors.length} problem(s)`)
  for (const error of errors) console.error('  ' + error)
  process.exit(1)
}
console.log(`check-client: ${registrations.length} slot registration(s), ${Object.keys(dictionaries[0][1]).length} locales, all views render`)
