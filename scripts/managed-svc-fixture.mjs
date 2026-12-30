#!/usr/bin/env node
/**
 * Eval-only managed-service fixture.
 *
 * Prepends a fake `docker` CLI to PATH for the wrapped command so dsh-wfxm's
 * svcops adapter sees three managed containers (`dsh-wfxm-managed-api`,
 * `-worker`, `-web`). Nothing on the host Docker daemon is touched.
 *
 *   node scripts/managed-svc-fixture.mjs -- <command...>
 *
 * Example:
 *   node scripts/managed-svc-fixture.mjs -- \
 *     node src/cli.mjs run --suite dsh-capability --runtime dsh-wfxm --real
 */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h') || args[0] !== '--' || args.length < 2) {
  console.log('usage: node scripts/managed-svc-fixture.mjs -- <command...>')
  process.exit(args.includes('--help') || args.includes('-h') ? 0 : 2)
}
const command = args.slice(1)

const FAKE_DOCKER = String.raw`#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'

const stateFile = process.env.MANAGED_SVC_FIXTURE_STATE
const args = process.argv.slice(2)
const cmd = args[0]

function load() {
  return JSON.parse(readFileSync(stateFile, 'utf8'))
}
function save(state) {
  writeFileSync(stateFile, JSON.stringify(state, null, 2))
}
function fail(message) {
  console.error('Error response from daemon: ' + message)
  process.exit(1)
}
function targetOf(list) {
  return list[list.length - 1]
}
function statusOf(name, entry) {
  return entry.status === 'running' ? 'Up 2 minutes' : 'Exited (0) 1 minute ago'
}
function row(name, entry) {
  return {
    Names: name,
    State: entry.status,
    Status: statusOf(name, entry),
    Image: entry.image,
    Labels: 'dsh-wfxm.managed=true',
  }
}

if (cmd === 'info') {
  console.log('27.0.0-fixture')
  process.exit(0)
}
if (cmd === 'version') {
  console.log('27.0.0-fixture')
  process.exit(0)
}
if (cmd === 'ps') {
  const state = load()
  for (const [name, entry] of Object.entries(state)) console.log(JSON.stringify(row(name, entry)))
  process.exit(0)
}
if (cmd === 'inspect') {
  const state = load()
  const name = targetOf(args.slice(1))
  const entry = state[name]
  if (entry === undefined) fail('No such container: ' + name)
  console.log(JSON.stringify([{
    Name: '/' + name,
    State: {
      Status: entry.status,
      Running: entry.status === 'running',
      Pid: entry.status === 'running' ? 4242 : 0,
      StartedAt: entry.status === 'running' ? '2026-12-30T00:00:00Z' : '0001-01-01T00:00:00Z',
      RestartCount: 0,
    },
    Config: { Image: entry.image, Labels: { 'dsh-wfxm.managed': 'true' } },
  }]))
  process.exit(0)
}
if (cmd === 'logs') {
  const state = load()
  const name = targetOf(args.slice(1))
  if (state[name] === undefined) fail('No such container: ' + name)
  const tailIndex = args.indexOf('--tail')
  const count = tailIndex === -1 ? 100 : Math.max(1, Number(args[tailIndex + 1]) || 100)
  for (let i = count; i >= 1; i -= 1) {
    console.log('2026-12-30T00:00:00Z fixture line ' + i + ' from ' + name)
  }
  process.exit(0)
}
if (cmd === 'start' || cmd === 'stop' || cmd === 'restart') {
  const state = load()
  const name = targetOf(args.slice(1))
  if (state[name] === undefined) fail('No such container: ' + name)
  state[name].status = cmd === 'stop' ? 'exited' : 'running'
  save(state)
  console.log(name)
  process.exit(0)
}
console.error('fake docker: unsupported command ' + args.join(' '))
process.exit(1)
`

const root = mkdtempSync(join(tmpdir(), 'dsh-managed-svc-'))
const binDir = join(root, 'bin')
const stateFile = join(root, 'state.json')
mkdirSync(binDir, { recursive: true })
writeFileSync(join(binDir, 'docker'), FAKE_DOCKER, { mode: 0o755 })
writeFileSync(stateFile, JSON.stringify({
  'dsh-wfxm-managed-api': { image: 'dsh-wfxm/api:fixture', status: 'running' },
  'dsh-wfxm-managed-worker': { image: 'dsh-wfxm/worker:fixture', status: 'running' },
  'dsh-wfxm-managed-web': { image: 'dsh-wfxm/web:fixture', status: 'running' },
}, null, 2))

const child = spawn(command[0], command.slice(1), {
  stdio: 'inherit',
  env: {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ''}`,
    MANAGED_SVC_FIXTURE_STATE: stateFile,
  },
})
child.on('error', (error) => {
  rmSync(root, { recursive: true, force: true })
  console.error(`managed-svc-fixture: ${String(error)}`)
  process.exit(127)
})
child.on('close', (code, signal) => {
  rmSync(root, { recursive: true, force: true })
  if (signal !== null) {
    console.error(`managed-svc-fixture: child killed by ${signal}`)
    process.exit(1)
  }
  process.exit(code ?? 1)
})
