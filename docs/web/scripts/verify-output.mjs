import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve('.output/public')
const routes = [
  '', 'docs/get-started', 'docs/core', 'docs/world', 'docs/transforms',
  'docs/layers', 'docs/composition', 'docs/content', 'docs/upload', 'docs/scenes', 'docs/api',
]

for (const route of routes) {
  const file = join(root, route, 'index.html')
  const html = await readFile(file, 'utf8')
  assert.match(html, /<h1(?:\s[^>]*)?>/i, `Missing heading: /${route}`)
  assert.match(html, /Laycraft/, `Missing Laycraft title: /${route}`)
}

const files = await readdir(root, { recursive: true })
const wasm = files.filter(file => file.endsWith('.wasm'))
assert.ok(wasm.length, 'No WebAssembly asset emitted')
for (const file of wasm) {
  const bytes = await readFile(join(root, file))
  assert.deepEqual([...bytes.subarray(0, 4)], [0, 97, 115, 109], `Invalid Wasm: ${file}`)
}

assert.ok(files.includes('404.html'), 'Missing static 404 page')
console.log(`Verified ${routes.length} generated pages and ${wasm.length} Wasm asset(s).`)
