import type { ChangeSet, Command, DriverFactory, DriverSnapshot, LaycraftDriver } from './types'

/**
 * Optional explicit Wasm source (useful for Node, custom asset hosting, or CSP).
 * The usual browser path uses the bundled Wasm asset.
 */
export type WasmSource = BufferSource | WebAssembly.Module | URL | string | Request | Response

type WasmModule = typeof import('./generated/laycraft_wasm.js')
let initialization: Promise<WasmModule> | undefined

function initialize(source?: WasmSource): Promise<WasmModule> {
  if (!initialization) {
    // No Wasm initialization at module import time, including during Vue SSR.
    initialization = import('./generated/laycraft_wasm.js')
      .then(async (module) => {
        if (source === undefined) await module.default()
        else await module.default({ module_or_path: source })
        return module
      })
      .catch((error) => {
        initialization = undefined
        throw error
      })
  }
  return initialization
}

// The wire protocol uses explicit null to remove group membership, while the
// public TS GeometryPatch exposes undefined for an absent membership.
function normalizeCommand(command: Command): unknown {
  if (command.type === 'update' && Object.hasOwn(command.patch, 'groupId') && command.patch.groupId === undefined) {
    return { ...command, patch: { ...command.patch, groupId: null } }
  }
  if (command.type === 'batch') return { ...command, commands: command.commands.map(normalizeCommand) }
  return command
}

/** One native Engine per invocation; only the compiled Wasm module is shared. */
export function createWasmDriverFactory(source?: WasmSource): DriverFactory {
  return async (init): Promise<LaycraftDriver> => {
    const module = await initialize(source)
    const native = new module.WasmDriver(init)
    let disposed = false
    const assertAlive = () => {
      if (disposed) throw Error('Laycraft Wasm driver is disposed')
    }
    return {
      snapshot() {
        assertAlive()
        return native.snapshot() as DriverSnapshot
      },
      dispatch(command, options = {}) {
        assertAlive()
        return native.dispatch(normalizeCommand(command), options) as ChangeSet
      },
      hitTest(point) {
        assertAlive()
        return native.hitTest(point) as string | undefined
      },
      dispose() {
        if (disposed) return
        native.free()
        disposed = true
      },
    }
  }
}

/** Browser-ready Rust/Wasm implementation of LaycraftDriver. */
export const createWasmDriver = createWasmDriverFactory()
