/**
 * AVO-227 — every status file the Claude hook writes carries `_hookVersion`, and the hook's
 * content is pinned to that version so an installed copy can be told apart from a newer one.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'

const HOOK = path.resolve('public/hooks/office-status-hook.js')
const { HOOK_VERSION } = createRequire(import.meta.url)(HOOK)

// sha256 of the hook file with line endings normalised to LF, per released HOOK_VERSION.
const PINNED = {
  '1.2.0': 'f8a133264b445a66f60bb072e02deb4fcfc1f148d12881b00776f05c3b40ba32',
  '1.3.0': 'caeb0036de19acad3cf8ab126ce1010666ff3a9b2705f8d413e3ae04b6a621cf',
}

let box, statusFile

beforeEach(() => {
  box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-hook-version-')))
  statusFile = path.join(box, 'office-status.json')
  fs.mkdirSync(path.join(box, '.claude'))
})

afterEach(() => fs.rmSync(box, { recursive: true, force: true }))

function run(hook_event_name, extra) {
  const result = spawnSync(process.execPath, [HOOK], {
    cwd: box,
    env: { ...process.env, HOME: box, USERPROFILE: box, OFFICE_STATUS_FILE: statusFile },
    input: JSON.stringify({ hook_event_name, session_id: 'session-a', cwd: box, ...extra }),
    encoding: 'utf8',
  })
  expect(result.status, result.stderr).toBe(0)
}

const stamp = () => JSON.parse(fs.readFileSync(statusFile, 'utf8'))._hookVersion
const bash = { tool_name: 'Bash', tool_input: { command: 'npm test' } }
const sub = { agent_type: 'review', agent_id: 'agent-1' }

describe('AVO-227 — _hookVersion', () => {
  it('is stamped by every event that writes the status file', () => {
    const events = [
      ['UserPromptSubmit'], ['PreToolUse', bash], ['PermissionRequest', bash], ['PostToolUse', bash],
      ['PostToolUseFailure', bash], ['PermissionDenied', bash],
      ['Notification', { ...bash, notification_type: 'permission_prompt' }],
      ['SubagentStart', sub], ['SubagentStop', sub], ['StopFailure', { error: 'rate_limit' }],
      ['Stop'], ['SessionEnd'],
    ]
    for (const [name, extra] of events) {
      const before = fs.existsSync(statusFile) ? JSON.parse(fs.readFileSync(statusFile, 'utf8')) : null
      // Drop the previous stamp so each event has to write its own.
      if (before) {
        delete before._hookVersion
        fs.writeFileSync(statusFile, JSON.stringify(before))
      }
      run(name, extra)
      expect(stamp(), name).toBe(HOOK_VERSION)
    }
  })

  it('is stamped by a first-ever Stop with no status file', () => {
    run('Stop')
    expect(stamp()).toBe(HOOK_VERSION)
  })

  it('is pinned to the hook file content', () => {
    const source = fs.readFileSync(HOOK, 'utf8').replace(/\r\n/g, '\n')
    const hash = crypto.createHash('sha256').update(source).digest('hex')
    expect(hash, `office-status-hook.js changed: bump HOOK_VERSION (now ${HOOK_VERSION}) in the hook, `
      + `then pin the new version to ${hash} in this test.`).toBe(PINNED[HOOK_VERSION])
  })
})
