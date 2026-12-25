import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifest = resolve(root, 'crates/laycraft-wasm/Cargo.toml')
const target = resolve(root, 'crates/laycraft-wasm/target')
const output = resolve(root, 'packages/core/src/generated')

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

run('cargo', ['build', '--locked', '--manifest-path', manifest, '--target-dir', target, '--target', 'wasm32-unknown-unknown', '--release'])
rmSync(output, { recursive: true, force: true })
mkdirSync(output, { recursive: true })
run('wasm-bindgen', [
  '--target', 'web', '--out-dir', output, '--out-name', 'laycraft_wasm',
  resolve(target, 'wasm32-unknown-unknown/release/laycraft_wasm.wasm'),
])
