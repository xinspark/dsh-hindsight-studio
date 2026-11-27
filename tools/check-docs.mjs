#!/usr/bin/env node
// ============================================================================
// Documentation link check — every relative link and anchor in the public docs
// (and the private entry README) must resolve inside this repository.
// ----------------------------------------------------------------------------
// Scope: README / README.en / CHANGELOG / MAINTAINING / CONTRIBUTING / SECURITY /
// docs/**/*.md / docs-private/README.md / .github/**/*.md.
// Only repository-relative links are checked: http(s) / mailto / data: are
// skipped, directory links are allowed, and `file.md#anchor` is matched against
// GitHub's heading-slug rules.
//
// Usage: node tools/check-docs.mjs   (included in `npm run check`)
// ============================================================================
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function walkMarkdown(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      walkMarkdown(full, out)
    } else if (/\.md$/i.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

const files = [
  ...['README.md', 'README.en.md', 'CHANGELOG.md', 'MAINTAINING.md', 'CONTRIBUTING.md', 'SECURITY.md',
    // Only the private entry README is committed; its links must be checkable too.
    'docs-private/README.md']
    .map((name) => path.join(ROOT, name)),
  ...walkMarkdown(path.join(ROOT, 'docs')),
  ...walkMarkdown(path.join(ROOT, '.github')),
].filter((file) => fs.existsSync(file))

// GitHub heading anchors: drop formatting, lowercase, strip punctuation, spaces to hyphens (CJK kept).
function slugify(heading) {
  return heading
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s\-_]/gu, '')
    .trim()
    // One hyphen per space, like GitHub: collapsing runs turned `— 未发布` into a single hyphen and
    // every such anchor then read as missing.
    .replace(/\s/g, '-')
}

/**
 * Code is not prose: fenced blocks never contribute links or anchors.
 *
 * `keepInline` matters: GitHub's slugger drops the backticks of inline code but keeps its text, so the
 * anchor scan needs ``## `engines.dsh` 规则`` to become `enginesdsh-规则`. The link scan, on the other hand,
 * must not see brackets inside inline code at all.
 */
function stripCode(raw, keepInline = false) {
  const kept = []
  let fence
  let unterminated = false
  for (const line of String(raw).split('\n')) {
    const open = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fence === undefined) {
      if (open !== null) {
        fence = open[1]
        continue
      }
      kept.push(keepInline ? line : line.replace(/`[^`\n]*`/g, ''))
      continue
    }
    // A closing fence is the same character, at least as long, and carries no info string.
    if (open !== null && open[1][0] === fence[0] && open[1].length >= fence.length && line.trim() === open[1]) fence = undefined
  }
  if (fence !== undefined) {
    // Every line after an unterminated fence was dropped from the scan; say so instead of reporting
    // "all valid" for a document nobody looked at past that point.
    unterminated = true
  }
  return { text: kept.join('\n'), unterminated }
}

function anchorsOf(text) {
  const anchors = new Set()
  const counts = new Map()
  for (const line of String(text).split('\n')) {
    const hit = /^#{1,6}\s+(.+?)\s*$/.exec(line)
    if (hit === null) continue
    const base = slugify(hit[1])
    // GitHub disambiguates repeated headings as `x`, `x-1`, `x-2`; a Set collapsed them onto the first,
    // so `#新增-1` (the only correct target) read as missing while `#新增` silently resolved elsewhere.
    const seen = counts.get(base) ?? 0
    anchors.add(seen === 0 ? base : `${base}-${seen}`)
    counts.set(base, seen + 1)
  }
  return anchors
}

const cache = new Map()
const getAnchors = (file) => {
  if (!cache.has(file)) {
    // Fences out, inline code kept: the slugger removes the backticks, not the text between them.
    cache.set(file, anchorsOf(stripCode(fs.readFileSync(file, 'utf8'), true).text))
  }
  return cache.get(file)
}

// A self-check, because this is the kind of helper that is wrong in a way no document reveals: a heading
// with inline code must slug the way GitHub does (backticks dropped, text kept).
if (slugify('`engines.dsh` 规则') !== 'enginesdsh-规则') {
  console.error(`check-docs: slugify(" \`engines.dsh\` 规则 ") is ${slugify('`engines.dsh` 规则')}, expected enginesdsh-规则`)
  process.exit(1)
}

const LINK = /(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
const EXTERNAL = /^(?:[a-zA-Z][\w+.-]*:|\/\/)/
/** Schemes a browser executes rather than opens: never a valid documentation link. */
const DANGEROUS = /^(?:javascript|vbscript|data):/i
const errors = []

// A missing document is a failure, not a smaller scan: a renamed CHANGELOG/SECURITY used to turn the link
// check green by simply having nothing to read (and `check-manifest` only compares the strings in `files`).
for (const name of ['README.md', 'README.en.md', 'CHANGELOG.md', 'MAINTAINING.md', 'CONTRIBUTING.md', 'SECURITY.md']) {
  if (!fs.existsSync(path.join(ROOT, name))) errors.push(`${name}: the document named in this gate's scope is missing`)
}

// --- links that resolve here but not in the published package ----------------
// `existsSync` answers "is this file in the working tree", and for a shipped document that is the wrong
// question: `docs/README.md` linked to `../docs-private/README.md`, which is committed but excluded from
// `files`, so every npm reader got a dead link while this gate stayed green. The rule is narrower than
// "must be in `files`" on purpose — only *documents the package ships* are held to it, since a link from
// a repository-only file may legitimately point at repository-only material.
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const shipPatterns = (manifest.files ?? []).map((entry) => {
  const clean = entry.replace(/^\.\//, '').replace(/\/$/, '')
  // `docs/` ships the whole tree; `locale/*.json` and `icon.svg` are exact-or-glob entries.
  return clean.includes('*')
    ? new RegExp('^' + clean.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$')
    : undefined
}).map((pattern, index) => ({ pattern, clean: (manifest.files ?? [])[index].replace(/^\.\//, '').replace(/\/$/, '') }))
const shipsPath = (relative) => shipPatterns.some(({ pattern, clean }) =>
  pattern !== undefined ? pattern.test(relative) : relative === clean || relative.startsWith(clean + '/'))

for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8')
  // Brackets inside fenced blocks and inline code are not links — one stripper for both scans, so a `#`
  // line inside a fence cannot register an anchor either.
  const stripped = stripCode(raw)
  const text = stripped.text
  if (stripped.unterminated) errors.push(`${path.relative(ROOT, file)}: an unterminated code fence hides the rest of the file`)
  for (const match of text.matchAll(LINK)) {
    const target = match[2]
    // `javascript:` / `data:` / `vbscript:` are executed, not opened, and a README copied into an issue
    // tracker carries them along. Anything with a scheme used to be skipped as "external" — valid.
    if (DANGEROUS.test(target)) {
      errors.push(`${path.relative(ROOT, file)}: dangerous link scheme ${target.split(':')[0]}:`)
      continue
    }
    if (target === '' || EXTERNAL.test(target)) continue
    const [rawPath, rawAnchor] = target.split('#')
    // A literal `%` or a truncated escape throws URIError and killed the whole gate with a stack trace
    // instead of reporting one broken link.
    const decode = (value) => {
      try {
        return decodeURIComponent(value)
      } catch {
        return value
      }
    }
    const filePart = decode(rawPath)
    const rel = path.relative(ROOT, file)
    if (filePart === '') {
      // Same-file anchor.
      if (rawAnchor !== undefined && !getAnchors(file).has(decode(rawAnchor))) {
        errors.push(`${rel}: anchor does not exist #${rawAnchor}`)
      }
      continue
    }
    const resolved = path.resolve(path.dirname(file), filePart)
    // Must resolve inside this repository: `existsSync` alone accepted `../../notes/x.md` and absolute
    // paths whenever they happened to exist on the checking machine (laptop yes, CI no).
    if (path.isAbsolute(filePart) || path.relative(ROOT, resolved).startsWith('..')) {
      errors.push(`${rel}: target leaves the repository ${target}`)
      continue
    }
    if (!fs.existsSync(resolved)) {
      errors.push(`${rel}: target does not exist ${target}`)
      continue
    }
    // A shipped document must not send its reader to a path the package does not contain. Checked here
    // rather than in `check-manifest` because only this gate knows which file the link came from.
    // Both sides are normalised to forward slashes: `path.relative` yields `docs\README.md` on Windows,
    // and comparing that against the `/`-shaped `files` entries made the rule silently true for every
    // link — the mutation test below is what caught it.
    const shippedSource = shipsPath(path.relative(ROOT, file).split(path.sep).join('/'))
    if (shippedSource && !shipsPath(path.relative(ROOT, resolved).split(path.sep).join('/'))) {
      errors.push(`${rel}: target is not in the published package ${target} (see package.json "files")`)
    }
    if (rawAnchor !== undefined && /\.md$/i.test(resolved)) {
      const anchor = decode(rawAnchor)
      if (!getAnchors(resolved).has(anchor)) {
        errors.push(`${rel}: anchor does not exist ${target}`)
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`check-docs: ${errors.length} broken link(s)`)
  for (const error of errors) console.error('  ' + error)
  process.exit(1)
}
console.log(`check-docs: ${files.length} documents, links and anchors all valid`)
