/**
 * AVO-255 — what the status API may show. Both servers serialize GET, ETag and SSE through
 * publicStatusJson. It is an allowlist: a field not named here never leaves the machine, while
 * the files on disk keep everything.
 */
import { createHmac, randomBytes } from 'node:crypto'
import os from 'node:os'
import { AGENT_CARRY_FIELDS, normalizeFilePath, fileBasename } from '../utils/statusContract.mjs'

// New per process, so a reader cannot test guessed paths against a key.
const FILE_KEY_SECRET = randomBytes(32)
const fileKey = (path) =>
  createHmac('sha256', FILE_KEY_SECRET).update(normalizeFilePath(path)).digest('hex').slice(0, 16)

// ─── Absolute paths inside free text ─────────────────────────────────────────
// Labels and workflow names are producer text. A small walk over it: find where an absolute path
// can start, read it segment by segment, keep only the last one. Linear on hostile input.
const OWN_HOME = os.homedir().replace(/[\\/]+$/, '')
// "file:///home" is read as "file://" and then "/home".
const CANDIDATE = /(?<=file:)\/\/(?=\/)|\/+|\\+|[A-Za-z]:(?=[\\/])|~[\w.-]*(?=[\\/])/gi

// What may stand before a path. After a letter or a dot it is "src/app.js", "and/or" or a URL.
const GLUED = /[A-Za-z0-9_.~\-/\\]/
// Stricter for roots we do not know by name: "增/刪/改/查" and "<a>/b/c" are not paths.
const GLUED_UNKNOWN = /[\p{L}\p{N}\p{M}_.~\-/\\)\]}<>*?+$%#@&]/u
const FLAG = /(?:^|\s)-[A-Za-z]$/                                  // -I/home/...
const LINK = /(?:file:\/\/(?:localhost)?|[a-z][\w+.-]*:\/\/(?:file|vscode-remote\/[^/\s]+))\/?$/i

const KNOWN_ROOT = /(?:(?:(?:mnt|cygdrive)\/)?[a-z]\/Users|home|Users|root|tmp|var|opt|etc|usr|mnt|media|srv|private|Volumes|Library|Applications|workspaces?)(?=[\\/])/y
// Any other root needs "/a/b/" with no spaces. API routes stay readable.
const UNKNOWN_ROOT = /(?!(?:api|v\d+)\/)(?=[^\\/\s"'<>|]*\p{L})[^\\/\s"'<>|*?]+\/[^\\/\s"'<>|*?]+\//uy
const HTTP_METHOD = /(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) $/
const UNC_SERVER = /[^\\/\s"'<>|]+[\\/]/y

const WIN_WORD = /(?:[^\\/\s"'<>|，。；！？：]|(?<=\p{L})'(?=\p{L}))*/uy
const POSIX_WORD = /(?:[^\\/\s"'<>|，。；！？：]|(?<=\p{L})'(?=\p{L})|\\ )*/uy   // "My\ Work"
// A spaced folder name ends where a sentence or a command goes on.
const ENDS_PHRASE = /[,;:]$|^[^([]*[)\]]$/
const FILE_NAME = /\.(?:[cm]?[jt]sx?|json|md|txt|py|go|rs|java|c|h|cpp|cs|rb|php|sh|css|html|ya?ml|toml|log|csv|svg|png|jpe?g|lock)$/i
const NOT_A_FOLDER_WORD = /^(?:-[-\w]|[&>$~.])|:/

// Which folders may stand before "home" or "Users", as in /var/home or /mnt/c/Users.
const BEFORE_HOME = /^(?:(?:var|export|data)\/|(?:(?:mnt|cygdrive)\/)?[a-z]\/|Volumes\/[^/]+\/)?$/i
// A macOS or Windows account may have spaces, also when nothing follows: "John Q. Smith".
const CAPITAL_NAMES = /(?: \p{Lu}(?:\.|[^\s\\/"'<>|.,;:()]*)){0,4}/uy
const TRAILING_WORDS = /(?: [\p{L}\p{N}(][^\\/\s"'<>|.]*){0,2}(?=$|["'),;\]\n])/uy

const stickyEnd = (re, text, at) => {
  re.lastIndex = at
  return re.test(text) ? re.lastIndex : -1
}
const isLink = (tail) => tail.includes('://') && LINK.test(tail)
const isSeparator = (ch) => ch === '/' || ch === '\\'

// Where the folder names start if a path begins at `at`, or -1.
function pathBody(text, at, token) {
  const prev = text[at - 1] ?? ''
  const tail = text.slice(Math.max(0, at - 160), at)
  const link = isLink(tail)
  const free = !GLUED.test(prev) || link || FLAG.test(text.slice(Math.max(0, at - 3), at))
  if (!free) return -1
  const after = at + token.length
  if (OWN_HOME.length > 1 && text.startsWith(OWN_HOME, at) &&
    /^(?:$|[\\/\s"'),;:])/.test(text.charAt(at + OWN_HOME.length))) {
    return at + /^(?:[A-Za-z]:)?[\\/]*/.exec(OWN_HOME)[0].length
  }
  if (token[0] === '/') {
    if (token.length > 1 && prev === ':' && !link && !/file:$/i.test(tail)) return -1  // "https://host"
    if (stickyEnd(KNOWN_ROOT, text, after) >= 0) return after
    const unknown = (link || !GLUED_UNKNOWN.test(prev)) && !HTTP_METHOD.test(tail)
    return unknown && stickyEnd(UNKNOWN_ROOT, text, after) >= 0 ? after : -1
  }
  if (token[0] === '\\') {
    if (token.length > 1) return stickyEnd(UNC_SERVER, text, after) >= 0 ? after : -1
    return text.startsWith('Users\\', after) ? after : -1
  }
  let body = after
  while (isSeparator(text[body])) body++
  return token[0] !== '~' && text.startsWith('//', after) ? -1 : body
}

// One folder or file name. It takes several words only when a separator follows them.
function segmentEnd(text, at, word, spaced) {
  const first = stickyEnd(word, text, at)
  let previous = text.slice(at, first)
  let end = first
  for (let words = 1; spaced && previous && text[end] === ' ' && words < 10 && end - at < 100; words++) {
    let start = end
    while (text[start] === ' ') start++
    const next = text.slice(start, stickyEnd(word, text, start))
    if (!next || ENDS_PHRASE.test(previous) || NOT_A_FOLDER_WORD.test(next) ||
      (FILE_NAME.test(previous) && !/^\p{Lu}/u.test(next)) ||        // "a.js and src/"
      (/^\d+$/.test(next) && /^\/\d/.test(text.slice(start + next.length, start + next.length + 2)))) break  // "due 12/24"
    previous = next
    end = start + next.length
    if (isSeparator(text[end])) return end
  }
  return first
}

// The path starting at `at`: what to show, where to go on copying, and where it was read up to.
function readPath(text, at, token) {
  const body = pathBody(text, at, token)
  if (body < 0) return null
  const word = token[0] === '/' || token[0] === '~' ? POSIX_WORD : WIN_WORD
  const segments = []
  let end = body
  for (let start = body; ;) {
    // A Linux account name has no space: "cd /home/alice to run src/x".
    const linuxAccount = segments.length > 0 && text.slice(...segments.at(-1)) === 'home'
    const stop = segmentEnd(text, start, word, !linuxAccount)
    if (stop === start) break
    segments.push([start, stop])
    end = stop
    while (isSeparator(text[end])) end++
    if (end === stop) break
    start = end
  }
  if (!segments.length) return null
  const names = segments.slice(0, 4).map(([from, to]) => text.slice(from, to))
  const home = token[0] === '~' ? -1 : names.findIndex((name, i) => /^(?:home|users)$/i.test(name) &&
    (BEFORE_HOME.test(names.slice(0, i).map((n) => `${n}/`).join('')) || (token.length > 1 && token[0] === '\\' && i < 3)))
  const last = segments[segments.length - 1]
  // Ending at the account folder: its name is the user name.
  const account = home >= 0 && segments.length <= home + 2
  const ownHome = text.startsWith(OWN_HOME, at) && last[1] <= at + OWN_HOME.length
  if (account || ownHome) {
    if (account && /^users$/i.test(names[home]) && /^\p{Lu}/u.test(names[home + 1] ?? '')) {
      for (const more of [CAPITAL_NAMES, TRAILING_WORDS]) end = Math.max(end, stickyEnd(more, text, end))
    }
    return { shown: '~', resume: end, end }
  }
  // "vscode://file/home/..." must keep a slash between "file" and the name.
  const slash = token[0] === '/' && !isSeparator(text[at - 1]) && isLink(text.slice(Math.max(0, at - 160), at))
  return { shown: slash ? '/' : '', resume: last[0], end }
}

/** Replace the folder part of every recognised absolute path, leaving the last name. */
export function redactPaths(text) {
  if (!/[\\/]/.test(text)) return text
  let out = ''
  let copied = 0
  CANDIDATE.lastIndex = 0
  for (let match; (match = CANDIDATE.exec(text));) {
    const path = readPath(text, match.index, match[0])
    if (!path) continue
    out += text.slice(copied, match.index) + path.shown
    copied = path.resume
    CANDIDATE.lastIndex = path.end
  }
  return out + text.slice(copied)
}

// ─── Schema ──────────────────────────────────────────────────────────────────
// Every leaf is a scalar, so an object smuggled into a permitted field is dropped with its keys.
const scalar = (v) => {
  if (typeof v === 'string') return redactPaths(v)
  return v === null || typeof v === 'number' || typeof v === 'boolean' ? v : undefined
}
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

// Keeps a key absent when the source lacks it: the client reads presence ("workflow" in msg).
function pick(source, schema) {
  if (!isObject(source)) return source === null ? null : undefined
  const out = {}
  for (const [key, clean] of Object.entries(schema)) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue
    const value = clean(source[key])
    if (value !== undefined) out[key] = value
  }
  return out
}
const fields = (...names) => Object.fromEntries(names.map((n) => [n, scalar]))
const object = (schema) => (v) => pick(v, schema)
const list = (schema) => (v) =>
  Array.isArray(v) ? v.filter(isObject).map((item) => pick(item, schema)) : undefined

const AGENT = fields('role', 'status', 'session', ...AGENT_CARRY_FIELDS.filter((f) => f !== 'activeFile'))

function publicAgent(agent) {
  const out = pick(agent, AGENT)
  if (!Object.prototype.hasOwnProperty.call(agent, 'activeFile')) return out
  const raw = agent.activeFile
  // A bare home folder's base name is the account name.
  const name = typeof raw === 'string' && redactPaths(raw) !== '~' ? fileBasename(raw) : ''
  out.activeFile = name || null
  if (name) out.activeFileKey = fileKey(raw)
  return out
}

const STATUS = {
  ...fields('_seq', 'type', 'source', 'sessionSlug', 'sessionCount', 'activeCount', 'workflow', 'mood', 'moodDuration', 'effort', '_hint'),
  agents: (v) => Array.isArray(v) ? v.filter(isObject).map(publicAgent) : undefined,
  helpers: list(fields('id', 'parentRole', 'parentId', 'label')),
  tokens: object(fields('ctx', 'out', 'model')),
  observedActivity: object(fields('state', 'expiresAt')),
}

export function publicStatus(value) {
  return pick(value, STATUS) ?? null
}

export function publicStatusJson(value) {
  return JSON.stringify(publicStatus(value))
}
