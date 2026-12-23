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
// Labels and workflow names are producer text. Only well-known local roots are rewritten, and only
// at the start of a token, so "src/app.js", "and/or", "12/24" and URLs pass through.
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const OWN_HOME = os.homedir().replace(/[\\/]+$/, '')
const START = String.raw`(?:(?<![A-Za-z0-9_.~\-\/\\])|(?<=file:\/\/)|(?<=(?:^|\s)-[A-Za-z]))`
const HOME_ROOT = [
  String.raw`\/(?:home|Users)\/`,
  String.raw`[A-Za-z]:[\\\/]+Users[\\\/]+`,
  ...(OWN_HOME.length > 1 ? [String.raw`${escapeRe(OWN_HOME)}(?=[\\\/]|$|[\s"'),;:])`] : []),
].join('|')
const OTHER_ROOT = [
  String.raw`\/(?:root|tmp|var|opt|etc|usr|mnt|media|srv|private|Volumes|Library|Applications|workspaces?)[\\\/]`,
  String.raw`[A-Za-z]:(?:\\|\/(?!\/))`,
  String.raw`\\\\[^\\\/\s"'<>|]+[\\\/]`,
  String.raw`~[\\\/]`,
].join('|')
// A folder name before a separator. Up to four words, for "Program Files" or "Application Support".
const PLAIN = String.raw`[^\\\/\s"'<>|]+`
const SPACED = String.raw`[^\\\/\s"'<>|.:]+(?: [^\\\/\s"'<>|.:]+){1,3}`
const FOLDERS = String.raw`(?:(?:${PLAIN}|${SPACED})[\\\/]+)*`
// The folder right after /home or /Users is the account name; alone it becomes "~".
const USER = String.raw`(?:[^\\\/\n"'<>|:]{0,59}[^\s\\\/"'<>|:][\\\/]+|[^\\\/\s"'<>|]+(?: [^\\\/\s"'<>|.]+){0,2}(?=$|["'),;\]])|[^\\\/\s"'<>|]+)`
const HOME_PATH = new RegExp(`${START}(?:${HOME_ROOT})(?:(?<=[\\\\/])${USER})?[\\\\/]*(${FOLDERS})`, 'g')
const OTHER_PATH = new RegExp(`${START}(?:${OTHER_ROOT})[\\\\/]*${FOLDERS}`, 'g')

/** Replace the folder part of every recognised absolute path, leaving the last name. */
export function redactPaths(text) {
  if (!/[\\/]/.test(text)) return text
  return text
    .replace(HOME_PATH, (match, _folders, offset, whole) => {
      const rest = whole.slice(offset + match.length)
      return /^[^\\/\s"'<>|),;\]]/.test(rest) ? '' : '~'
    })
    .replace(OTHER_PATH, '')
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
  ...fields('_seq', 'type', 'source', 'sessionCount', 'activeCount', 'workflow', 'mood', 'moodDuration', 'effort', '_hint'),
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
