// Test-only preload (`node --require`): lets a test break the running server's status watcher
// or os.homedir() over IPC.
const fs = require('node:fs')
const os = require('node:os')

const watchers = []
const realWatch = fs.watch
fs.watch = (...args) => {
  const watcher = realWatch(...args)
  watchers.push(watcher)
  process.send({ watchers: watchers.length })
  return watcher
}

process.on('message', (message) => {
  if (message === 'break-watcher') {
    const watcher = watchers[watchers.length - 1]
    const err = Object.assign(new Error('EPERM: operation not permitted, watch'), { code: 'EPERM' })
    setImmediate(() => { watcher.emit('error', err); watcher.emit('error', err) })
  }
  if (message === 'break-homedir') {
    os.homedir = () => { throw Object.assign(new Error('no home'), { code: 'ERR_SYSTEM_ERROR' }) }
    process.send({ homedirBroken: true })
  }
})
process.channel.unref()
