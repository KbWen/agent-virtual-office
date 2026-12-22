/**
 * AVO-237 — a role left `blocked` / `awaiting-approval` by an earlier turn must not survive the
 * user's next prompt, and `awaiting-approval` must not survive Stop. Within a turn nothing changes.
 * Drives the real hook script with event JSON on stdin, in an isolated HOME and status file.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const HOOK = path.resolve('public/hooks/office-status-hook.js')
let box, statusFile

beforeEach(() => {
  box = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'avo-stale-waiting-')))
  statusFile = path.join(box, 'office-status.json')
  fs.mkdirSync(path.join(box, '.claude'))
})

afterEach(() => fs.rmSync(box, { recursive: true, force: true }))

function run(event) {
  const result = spawnSync(process.execPath, [HOOK], {
    cwd: box,
    env: { ...process.env, HOME: box, USERPROFILE: box, OFFICE_STATUS_FILE: statusFile },
    input: JSON.stringify({ session_id: 'session-a', cwd: box, ...event }),
    encoding: 'utf8',
  })
  expect(result.status, result.stderr).toBe(0)
}

const read = () => JSON.parse(fs.readFileSync(statusFile, 'utf8'))
const role = (name) => read().agents.find(a => a.role === name)

const prompt = (extra) => run({ hook_event_name: 'UserPromptSubmit', ...extra })
const pre = (tool_name, tool_input) => run({ hook_event_name: 'PreToolUse', tool_name, tool_input })
const post = (tool_name, tool_input, extra) =>
  run({ hook_event_name: 'PostToolUse', tool_name, tool_input, is_error: false, ...extra })
const stop = () => run({ hook_event_name: 'Stop' })
const test_ = { command: 'npm test' }          // Bash → ops
const edit = { file_path: 'src/app.js' }       // Edit → dev

function failTests() {
  pre('Bash', test_)
  post('Bash', test_, { is_error: true })
}
function askPermission() {
  pre('Edit', edit)
  run({ hook_event_name: 'PermissionRequest', tool_name: 'Edit', tool_input: edit })
}

const CLEARED = { status: 'idle', task: null, label: null, hint: null, reasonCode: null, activeFile: null }

describe('AVO-237 — the next prompt answers an earlier block or approval request', () => {
  it('clears a blocked role that a later edit under another role never touched', () => {
    prompt()
    failTests()
    pre('Edit', edit)
    post('Edit', edit)
    stop()
    expect(role('ops').status).toBe('blocked')  // unanswered at turn end

    prompt()
    expect(role('ops')).toMatchObject(CLEARED)
    expect(role('pm').status).toBe('working')
    expect(read().activeCount).toBe(1)
  })

  it('clears an awaiting-approval role left by a rejected or interrupted prompt, with no Stop', () => {
    prompt()
    askPermission()
    expect(role('dev').status).toBe('awaiting-approval')

    prompt()
    expect(role('dev')).toMatchObject(CLEARED)
    expect(read().activeCount).toBe(1)
  })

  it('leaves other carried roles as they were', () => {
    prompt()
    failTests()
    pre('Grep', { pattern: 'x' })
    const before = role('res')
    expect(before.status).toBe('working')
    prompt()
    expect(role('res')).toEqual(before)
  })
})

describe('AVO-237 — Stop', () => {
  it('writes awaiting-approval as idle and keeps blocked', () => {
    prompt()
    failTests()
    askPermission()
    stop()
    expect(role('dev')).toMatchObject(CLEARED)
    expect(role('ops')).toMatchObject({ status: 'blocked', hint: 'error', reasonCode: 'test-run-failed' })
    expect(role('ops').label).toBeTruthy()
    expect(read().activeCount).toBe(1)
  })
})

describe('AVO-237 — Stop while a helper is still running', () => {
  const sub = { agent_id: 'bg-1', agent_type: 'reviewer' }

  // The open prompt may be the background helper's: the main turn ending does not answer it.
  it('keeps awaiting-approval as it was, until the next prompt', () => {
    prompt()
    run({ hook_event_name: 'SubagentStart', ...sub })
    askPermission()
    const { task, status, label, hint, reasonCode } = role('dev')
    expect(status).toBe('awaiting-approval')

    stop()
    expect(role('dev')).toMatchObject({ task, status, label, hint, reasonCode })
    expect(read().activeCount).toBe(1)  // the permission request and nothing else

    prompt()
    expect(role('dev')).toMatchObject(CLEARED)
  })

  // A second Stop arrives when one background helper reports back; another helper's prompt may
  // still be open, and the first Stop already emptied the helper list.
  it('keeps it across a second Stop, until the next prompt', () => {
    prompt()
    run({ hook_event_name: 'SubagentStart', ...sub })
    run({ hook_event_name: 'SubagentStart', agent_id: 'bg-2', agent_type: 'tester' })
    askPermission()
    stop()
    run({ hook_event_name: 'SubagentStop', ...sub })
    stop()
    expect(role('dev').status).toBe('awaiting-approval')
    expect(read().activeCount).toBe(1)

    prompt()
    expect(role('dev')).toMatchObject(CLEARED)
    expect(read()._helperApprovalOpen).toBeUndefined()
    stop()
    expect(role('dev').status).not.toBe('awaiting-approval')
  })

  // Past the 30 s straggler window the helper's own events are written again, so the mark has
  // to survive them. The file's stop time is moved back to stand in for the wait.
  it('keeps it when the other helper reports back long after the first Stop', () => {
    prompt()
    run({ hook_event_name: 'SubagentStart', ...sub })
    run({ hook_event_name: 'SubagentStart', agent_id: 'bg-2', agent_type: 'tester' })
    askPermission()
    stop()
    fs.writeFileSync(statusFile, JSON.stringify({ ...read(), _stoppedAt: Date.now() - 60_000 }))
    run({ hook_event_name: 'SubagentStop', ...sub })
    stop()
    expect(role('dev').status).toBe('awaiting-approval')
    expect(read().activeCount).toBe(1)

    prompt()
    expect(role('dev')).toMatchObject(CLEARED)
    expect(read()._helperApprovalOpen).toBeUndefined()
  })

  it('clears it once that helper has finished', () => {
    prompt()
    run({ hook_event_name: 'SubagentStart', ...sub })
    run({ hook_event_name: 'SubagentStop', ...sub })
    askPermission()
    stop()
    expect(role('dev')).toMatchObject(CLEARED)
    expect(read().activeCount).toBe(0)
  })
})

describe('AVO-237 — nothing changes within a turn (AC-2)', () => {
  it('keeps awaiting-approval while other roles work, and clears it on its next success', () => {
    prompt()
    askPermission()
    pre('Bash', test_)
    post('Bash', test_)
    expect(role('dev').status).toBe('awaiting-approval')
    post('Edit', edit)
    expect(role('dev').status).toBe('done')
  })

  it('a failure in the turn after the prompt stays blocked until that role succeeds', () => {
    prompt()
    failTests()
    prompt()
    failTests()
    pre('Edit', edit)
    post('Edit', edit)
    expect(role('ops')).toMatchObject({ status: 'blocked', hint: 'error' })
    pre('Bash', test_)
    post('Bash', test_)
    expect(role('ops').status).toBe('done')
  })

  it("an older session's late events still cannot touch the current session", () => {
    prompt()
    prompt({ session_id: 'session-b' })
    run({ hook_event_name: 'PreToolUse', session_id: 'session-b', tool_name: 'Bash', tool_input: test_ })
    run({ hook_event_name: 'PermissionRequest', session_id: 'session-b', tool_name: 'Bash', tool_input: test_ })
    const before = fs.readFileSync(statusFile, 'utf8')
    stop()  // session-a
    expect(fs.readFileSync(statusFile, 'utf8')).toBe(before)
    expect(role('ops').status).toBe('awaiting-approval')
  })
})
