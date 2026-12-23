import { describe, it, expect } from 'vitest'
import { spawnSync, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// In a child process with a time limit: a blocking read of the pipe would hang the test run itself.
describe.skipIf(process.platform === 'win32')('latestHookSeq', () => {
  it('skips a named pipe that has the name of a status file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'avo-hookseq-'))
    try {
      const now = Date.now()
      execFileSync('mkfifo', [path.join(dir, 'office-status-pipe.json')])
      fs.writeFileSync(path.join(dir, 'office-status-real.json'), JSON.stringify({ _seq: now, _cwd: '/p', agents: [] }))
      const url = pathToFileURL(path.resolve('src/server/scanSessions.mjs')).href
      const script = `import(${JSON.stringify(url)}).then(m => console.log(m.latestHookSeq(${JSON.stringify(dir)}, () => true, ${now})))`
      const run = spawnSync(process.execPath, ['-e', script], { encoding: 'utf-8', timeout: 5000 })
      expect(run.error).toBeUndefined()
      expect(run.stdout.trim()).toBe(String(now))
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }, 20_000)
})
