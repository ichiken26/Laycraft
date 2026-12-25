import { computed, getCurrentInstance, onMounted, onScopeDispose, shallowRef } from 'vue'
import type {
  Alignment,
  ChangeSet,
  Command,
  Distribution,
  DriverInit,
  DriverSnapshot,
  Geometry,
  GeometryPatch,
  LaycraftDriver,
  LaycraftObject,
  LaycraftOptions,
  ObjectInput,
  OperationOptions,
  Point,
  Rect,
  SceneDocument,
  SelectionMode,
  TransformStart,
  Viewport,
  ViewportOptions,
  World,
  WorldOptions,
} from './types'
import {
  normalizeViewport,
  normalizeWorld,
  screenToWorld,
  toGeometry,
  worldToScreen,
} from './geometry'
import { createMemoryDriver } from './memory-driver'
import { createWasmDriver } from './wasm-driver'

function initState<T>(options: LaycraftOptions<T>): DriverInit {
  return {
    objects: (options.objects ?? []).map(toGeometry),
    world: normalizeWorld(options.world),
    viewport: normalizeViewport(options.viewport),
  }
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i])

/** Vue state/command bridge. Content never crosses the driver boundary. */
export function useLaycraft<T = unknown>(options: LaycraftOptions<T> = {}) {
  const initial = initState(options)
  let payloads = new Map((options.objects ?? []).map((object) => [object.id, object.data]))
  let geometry = new Map(initial.objects.map((object) => [object.id, object]))
  if (geometry.size !== initial.objects.length) throw new Error('Duplicate object ID')
  const records = shallowRef<LaycraftObject<T>[]>([])
  const selection = shallowRef<string[]>([])
  const renderOrder = shallowRef(
    initial.objects
      .slice()
      .sort((a, b) => b.zIndex - a.zIndex)
      .map((g) => g.id),
  )
  const worldState = shallowRef<World>(initial.world)
  const viewportState = shallowRef<Viewport>(initial.viewport)
  const guideState = shallowRef<ChangeSet['guides']>([])
  const undoState = shallowRef(false),
    redoState = shallowRef(false)
  const readyState = shallowRef(false)
  const errorState = shallowRef<unknown>(null)
  const lastChange = shallowRef<ChangeSet | null>(null)
  let driver: LaycraftDriver | undefined
  let initialization: Promise<void> | undefined
  let disposed = false
  let sequence = 0
  let queued: { commands: Command[]; payloads: Map<string, T> } | undefined
  // Reuse unchanged records so pointer updates do not recreate every slot's props.
  let recordCache = new Map<string, { geometry: Geometry; record: LaycraftObject<T> }>()
  const publishObjects = () => {
    const previous = recordCache
    recordCache = new Map()
    records.value = [...payloads.keys()].flatMap((id) => {
      const object = geometry.get(id)
      if (!object) return []
      const data = payloads.get(id) as T
      const cached = previous.get(id)
      const record = cached?.geometry === object && Object.is(cached.record.data, data)
        ? cached.record : { ...object, data }
      recordCache.set(id, { geometry: object, record })
      return [record]
    })
  }
  const metadata = (state: Omit<DriverSnapshot, 'objects'>) => {
    if (!sameIds(selection.value, state.selectedIds)) selection.value = [...state.selectedIds]
    if (!sameIds(renderOrder.value, state.renderOrder)) renderOrder.value = [...state.renderOrder]
    worldState.value = state.world
    viewportState.value = state.viewport
    guideState.value = state.guides
    undoState.value = state.canUndo
    redoState.value = state.canRedo
  }
  const accept = (next: LaycraftDriver) => {
    if (disposed) {
      next.dispose?.()
      return
    }
    // Accept only a complete, valid initial snapshot; allow initialization
    // to be retried without retaining a failed native driver.
    let state: DriverSnapshot
    try { state = next.snapshot() }
    catch (error) { next.dispose?.(); throw error }
    driver = next
    errorState.value = null
    geometry = new Map(state.objects.map((object) => [object.id, object]))
    metadata(state)
    publishObjects()
    readyState.value = true
  }
  publishObjects()
  const factory = options.driver ?? createWasmDriver
  // The memory driver remains an explicit synchronous fallback/reference.
  if (factory === createMemoryDriver) accept(createMemoryDriver(initial))
  const initialize = (): Promise<void> => {
    if (disposed) return Promise.reject(new Error('Laycraft is disposed'))
    if (driver) return Promise.resolve()
    if (initialization) return initialization
    // The Wasm (or custom) driver is initialized on client mount or by an
    // explicit initialize() call outside a component, never during SSR.
    initialization = Promise.resolve()
      .then(() => factory(initial))
      .then(accept)
      .catch((error) => {
        errorState.value = error
        initialization = undefined
        throw error
      })
    return initialization
  }
  const dispose = () => {
    disposed = true
    readyState.value = false
    driver?.dispose?.()
    driver = undefined
  }
  if (getCurrentInstance()) {
    onMounted(() => {
      void initialize().catch(() => {})
    })
    onScopeDispose(dispose)
  }
  const requireDriver = () => {
    if (!driver || disposed) throw new Error('Laycraft driver is not ready')
    return driver
  }
  function dispatch(
    command: Command,
    operation: OperationOptions = {},
    writes?: Map<string, T>,
    replacement?: Map<string, T>,
  ) {
    if (queued) {
      if (Object.keys(operation).length || replacement)
        throw new Error('Use batch-level options; scene replacement is not supported in a batch')
      if (
        ![
          'add',
          'remove',
          'clear',
          'update',
          'translate',
          'rotateBy',
          'layer',
          'group',
          'ungroup',
          'align',
          'distribute',
          'select',
          'selectRect',
        ].includes(command.type)
      )
        throw new Error('Unsupported batch command: ' + command.type)
      queued.commands.push(command)
      if (writes) for (const [id, data] of writes) queued.payloads.set(id, data)
      return
    }
    const change = requireDriver().dispatch(command, operation)
    if (replacement) payloads = replacement
    if (writes) for (const [id, data] of writes) payloads.set(id, data)
    for (const id of change.removed) geometry.delete(id)
    for (const object of change.upserted) geometry.set(object.id, object)
    metadata(change)
    if (change.removed.length || change.upserted.length || replacement || writes?.size)
      publishObjects()
    lastChange.value = change
  }
  const uniqueId = (prefix = 'object') => {
    let id: string
    do {
      id = `${prefix}-${globalThis.crypto?.randomUUID?.() ?? ++sequence}`
    } while (
      payloads.has(id) ||
      queued?.payloads.has(id) ||
      (prefix === 'group' && [...geometry.values()].some((g) => g.groupId === id))
    )
    return id
  }
  function add(object: ObjectInput<T>, operation?: OperationOptions) {
    const g = toGeometry(object)
    // Retain removed content for undo. Reuse would make historic IDs ambiguous.
    if (payloads.has(g.id) || queued?.payloads.has(g.id))
      throw new Error(`Object ID already used: ${g.id}`)
    dispatch({ type: 'add', object: g }, operation, new Map([[g.id, object.data]]))
    return g.id
  }
  const getObject = (id: string) => records.value.find((object) => object.id === id)
  const getGeometry = (id: string) => {
    const g = geometry.get(id)
    if (!g) throw new Error(`Unknown object: ${id}`)
    return g
  }
  function replaceObjects(objects: ObjectInput<T>[], world?: WorldOptions) {
    const geometries = objects.map(toGeometry)
    if (new Set(geometries.map((g) => g.id)).size !== geometries.length)
      throw new Error('Duplicate object ID')
    dispatch(
      { type: 'replace', objects: geometries, world: world ? normalizeWorld(world) : undefined },
      {},
      undefined,
      new Map(objects.map((object) => [object.id, object.data])),
    )
  }
  const updateObject = (id: string, patch: GeometryPatch, operation?: OperationOptions) =>
    dispatch({ type: 'update', id, patch }, operation)
  const select = (ids: string[], mode: SelectionMode = 'replace', expandGroups = true) =>
    dispatch({ type: 'select', ids, mode, expandGroups })
  const world = {
    state: computed(() => worldState.value),
    configure: (input: WorldOptions) => dispatch({ type: 'world', world: normalizeWorld(input) }),
    resize(width: number, height: number) {
      const w = worldState.value
      if (w.mode !== 'fixed') throw new Error('Only fixed worlds can be resized')
      world.configure({ ...w, width, height })
    },
    setBounds(bounds: 'free' | 'restrict') {
      const w = worldState.value
      if (w.mode !== 'fixed') throw new Error('Only fixed worlds have bounds')
      world.configure({ ...w, bounds })
    },
    setOrigin(origin: World['origin']) {
      world.configure({ ...worldState.value, origin })
    },
    setGrid(grid: Partial<World['grid']>) {
      world.configure({ ...worldState.value, grid: { ...worldState.value.grid, ...grid } })
    },
  }
  const setViewport = (patch: Partial<Viewport>) => dispatch({ type: 'viewport', patch })
  const viewport = {
    state: computed(() => viewportState.value),
    configure(input: ViewportOptions) {
      setViewport(
        normalizeViewport({
          ...viewportState.value,
          ...input,
          width:
            input.width === 'auto'
              ? viewportState.value.width
              : (input.width ?? viewportState.value.width),
          height:
            input.height === 'auto'
              ? viewportState.value.height
              : (input.height ?? viewportState.value.height),
        }),
      )
    },
    resize(width: number, height: number) {
      setViewport({ width, height })
    },
    setZoom(zoom: number, anchor?: Point) {
      const v = viewportState.value
      const a = anchor ?? { x: v.width / 2, y: v.height / 2 }
      const w = screenToWorld(v, a)
      const z = normalizeViewport({ ...v, zoom }).zoom
      setViewport({ zoom: z, panX: a.x - w.x * z, panY: a.y - w.y * z })
    },
    zoomIn() {
      viewport.setZoom(viewportState.value.zoom * 1.2)
    },
    zoomOut() {
      viewport.setZoom(viewportState.value.zoom / 1.2)
    },
    panTo(panX: number, panY: number) {
      setViewport({ panX, panY })
    },
    panBy(x: number, y: number) {
      const v = viewportState.value
      viewport.panTo(v.panX + x, v.panY + y)
    },
    fit(padding = 16) {
      dispatch({ type: 'fit', padding })
    },
    reset() {
      setViewport({ zoom: 1, panX: 0, panY: 0 })
    },
    screenToWorld(point: Point) {
      return screenToWorld(viewportState.value, point)
    },
    worldToScreen(point: Point) {
      return worldToScreen(viewportState.value, point)
    },
  }
  function batch(callback: () => void, operation?: OperationOptions) {
    if (queued) {
      if (operation) throw new Error('Nested batch cannot set options')
      callback()
      return
    }
    const pending = { commands: [] as Command[], payloads: new Map<string, T>() }
    queued = pending
    try {
      const result: unknown = callback()
      if (result && typeof (result as PromiseLike<unknown>).then === 'function')
        throw new Error('Batch must be synchronous')
    } finally {
      queued = undefined
    }
    if (pending.commands.length)
      dispatch({ type: 'batch', commands: pending.commands }, operation, pending.payloads)
  }
  return {
    ready: computed(() => readyState.value),
    error: computed(() => errorState.value),
    objects: computed(() => records.value),
    selectedIds: computed(() => selection.value),
    renderOrder: computed(() => renderOrder.value),
    selectedObjects: computed(() => records.value.filter((o) => selection.value.includes(o.id))),
    guides: computed(() => guideState.value),
    canUndo: computed(() => undoState.value),
    canRedo: computed(() => redoState.value),
    lastChange: computed(() => lastChange.value),
    initialize,
    dispose,
    world,
    viewport,
    add,
    getObject,
    updateObject,
    replaceObjects,
    updateData(id: string, data: T) {
      if (queued) throw new Error('Content updates are not part of geometry batches')
      getGeometry(id)
      payloads.set(id, data)
      publishObjects()
    },
    remove(id: string, operation?: OperationOptions) {
      dispatch({ type: 'remove', ids: [id] }, operation)
    },
    duplicate(id: string) {
      const source = getObject(id)
      if (!source) throw new Error(`Unknown object: ${id}`)
      return add({
        ...source,
        id: uniqueId(),
        x: source.x + 16,
        y: source.y + 16,
        groupId: undefined,
        locked: false,
      })
    },
    clear() {
      dispatch({ type: 'clear' })
    },
    moveTo(id: string, point: Point, operation?: OperationOptions) {
      updateObject(id, point, operation)
    },
    translate(id: string, delta: Point, operation?: OperationOptions) {
      dispatch({ type: 'translate', id, delta }, operation)
    },
    rotateTo(id: string, rotation: number, operation?: OperationOptions) {
      updateObject(id, { rotation }, operation)
    },
    rotateBy(id: string, delta: number, operation?: OperationOptions) {
      dispatch({ type: 'rotateBy', id, delta }, operation)
    },
    resize(id: string, size: { width: number; height: number }, operation?: OperationOptions) {
      updateObject(id, size, operation)
    },
    select(id: string, mode: SelectionMode = 'replace', expandGroups = true) {
      select([id], mode, expandGroups)
    },
    selectMultiple(ids: string[], mode: SelectionMode = 'replace', expandGroups = true) {
      select(ids, mode, expandGroups)
    },
    selectAll() {
      select(records.value.map((o) => o.id))
    },
    deselect(id: string) {
      select([id], 'remove')
    },
    clearSelection() {
      select([])
    },
    selectRect(rect: Rect, additive = false) {
      dispatch({ type: 'selectRect', rect, additive })
    },
    hitTest(point: Point) {
      return requireDriver().hitTest(point)
    },
    bringToFront(id: string) {
      dispatch({ type: 'layer', id, action: 'front' })
    },
    sendToBack(id: string) {
      dispatch({ type: 'layer', id, action: 'back' })
    },
    bringForward(id: string) {
      dispatch({ type: 'layer', id, action: 'forward' })
    },
    sendBackward(id: string) {
      dispatch({ type: 'layer', id, action: 'backward' })
    },
    setZIndex(id: string, zIndex: number) {
      updateObject(id, { zIndex })
    },
    lock(id: string) {
      updateObject(id, { locked: true })
    },
    unlock(id: string) {
      updateObject(id, { locked: false })
    },
    show(id: string) {
      updateObject(id, { visible: true })
    },
    hide(id: string) {
      updateObject(id, { visible: false })
    },
    align(alignment: Alignment, ids = selection.value) {
      dispatch({ type: 'align', ids, alignment })
    },
    distribute(direction: Distribution, ids = selection.value) {
      dispatch({ type: 'distribute', ids, direction })
    },
    group(ids = selection.value) {
      const groupId = uniqueId('group')
      dispatch({ type: 'group', ids, groupId })
      return groupId
    },
    ungroup(groupId: string) {
      dispatch({ type: 'ungroup', groupId })
    },
    undo() {
      dispatch({ type: 'undo' })
    },
    redo() {
      dispatch({ type: 'redo' })
    },
    clearHistory() {
      dispatch({ type: 'clearHistory' })
      for (const id of payloads.keys()) if (!geometry.has(id)) payloads.delete(id)
    },
    batch,
    beginTransform(start: TransformStart) {
      dispatch({ type: 'beginTransform', start })
    },
    updateTransform(
      point: Point,
      modifiers: { preserveAspectRatio?: boolean; axisLock?: boolean } = {},
      operation?: OperationOptions,
    ) {
      dispatch({ type: 'updateTransform', point, ...modifiers }, operation)
    },
    endTransform(cancel = false) {
      dispatch({ type: 'endTransform', cancel })
    },
    exportJSON(): string {
      const document: SceneDocument<T> = {
        version: 2,
        world: worldState.value,
        objects: records.value,
      }
      return JSON.stringify(document)
    },
    importJSON(json: string) {
      const document = JSON.parse(json) as (Partial<Omit<SceneDocument<T>, 'version'>> & { version?: number }) | null
      if (
        !document ||
        (document.version !== 1 && document.version !== 2) ||
        !Array.isArray(document.objects) ||
        !document.world
      )
        throw new TypeError('Invalid Laycraft scene document')
      for (const object of document.objects) {
        if (!object || typeof object !== 'object') throw new TypeError('Invalid object')
        toGeometry(object)
      }
      const objects = document.objects
      if (document.version === 1) {
        const order = [...objects].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        const ranks = new Map(order.map((object, index) => [object.id, order.length - 1 - index]))
        replaceObjects(objects.map((object) => ({ ...object, zIndex: ranks.get(object.id)! })), document.world)
      } else replaceObjects(objects, document.world)
    },
  }
}
export type LaycraftEngine<T = unknown> = ReturnType<typeof useLaycraft<T>>
