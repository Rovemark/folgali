// SPDX-License-Identifier: AGPL-3.0-or-later
// Run the timer outside the program under test, even when a mutant blocks its event loop.
export function guardedArgs(command, args, limit) {
  const supervisor = `
    const { spawn, spawnSync } = require('node:child_process')
    const stop = () => {
      if (process.platform !== 'win32') process.kill(-process.pid, 'SIGKILL')
      else spawnSync('taskkill.exe', ['/pid', String(process.pid), '/T', '/F'], { timeout: 3000 })
      process.exit(124)
    }
    const check = () => {
      if (process.ppid !== ${process.pid}) stop()
      try { process.kill(${process.pid}, 0) } catch (error) {
        if (error.code === 'ESRCH') stop()
      }
    }
    check()
    setInterval(check, 150).unref()
    setTimeout(stop, ${limit}).unref()
    const child = spawn(process.argv[1], process.argv.slice(2), { stdio: 'inherit' })
    child.on('error', stop)
    child.on('exit', code => process.exit(code ?? 1))
  `
  return ['-e', supervisor, '--', command, ...args]
}
