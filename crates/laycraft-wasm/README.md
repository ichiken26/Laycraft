# Laycraft Wasm

Framework-independent wasm-bindgen bridge implementing the geometry-only
Laycraft driver protocol. It converts adapter commands to native Rust
commands, calls the authoritative core and serializes change sets to ordinary
JavaScript objects. Each WasmDriver owns its own Engine.

## Build

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.105 --locked
npm run build:wasm
```

The script compiles the cdylib for `wasm32-unknown-unknown` and generates
browser-target JavaScript, declaration files, and Wasm in
`packages/core/src/generated/`. Generated files are not checked in. The
binding dependency and CLI versions must match. The `@ko-kage/laycraft-core` library build
packages the lazy-loaded JavaScript module and a separate `@ko-kage/laycraft-core/engine.wasm` asset; package consumers do not need Rust.

## JavaScript lifecycle

The generated web module exports an asynchronous initializer and the
`WasmDriver` class. Initialize the module once, construct an independent
driver per scene, make synchronous `snapshot()`, `dispatch(command, options)`
and `hitTest(point)` calls, then call `free()` once. Initialization may receive
a Wasm URL, bytes or a compiled module.

`@ko-kage/laycraft-core` handles this lifecycle with its `createWasmDriver` factory,
which `@ko-kage/laycraft-vue` uses by default. It exposes an optional `createWasmDriverFactory`
for an explicit initialization source and `createMemoryDriver` for synchronous
reference use. See [Vue usage](../../docs/vue.md) and the
[driver protocol](../../packages/core/src/types.ts).

## Verification

The core driver tests and the Vue Wasm-driver tests load the generated binary, execute real Rust commands
and verify metadata, geometry, group selection, snapping, atomicity, undo/redo,
initialization and independent disposal. A canvas test exercises native
pointer interaction and controlled model synchronization. The build also
compiles the interactive example.
