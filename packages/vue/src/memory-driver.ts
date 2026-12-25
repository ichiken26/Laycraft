/**
 * Provisional, dependency-free driver so the adapter can run before a native
 * engine exists. Replace via DriverFactory; not a Rust/Wasm implementation.
 */
import type {
  ChangeSet,
  Command,
  DriverInit,
  DriverSnapshot,
  Geometry,
  GeometryPatch,
  Guide,
  LaycraftDriver,
  OperationOptions,
  Point,
  TransformStart,
  World,
} from './types'
import {
  boundingRect,
  center,
  clamp,
  contains,
  corners,
  finite,
  intersects,
  normalizeViewport,
  normalizeWorld,
  rotate,
  toGeometry,
  worldRect,
} from './geometry'

type Scene = Pick<DriverSnapshot, 'objects' | 'selectedIds' | 'world'>
type Gesture = {
  start: TransformStart
  before: Scene
  objects: Geometry[]
  lastAngle?: number
  accrued?: number
}
const clone = <T>(value: T): T => structuredClone(value)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const geometry = (g: Geometry) => toGeometry({ ...g, data: undefined })
const ordered = (objects: Geometry[]) => [...objects].sort((a, b) => b.zIndex - a.zIndex)
const HISTORIC = new Set([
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
])

function bounded(g: Geometry, world: World): Geometry {
  const bounds = worldRect(world)
  if (!bounds || world.mode !== 'fixed' || world.bounds === 'free') return g
  const result = { ...g }
  const box = boundingRect(corners(result))
  const tolerance = Math.max(bounds.width, bounds.height) * 1e-10
  if (box.width > bounds.width + tolerance || box.height > bounds.height + tolerance)
    throw new RangeError('Object does not fit restricted world bounds')
  result.x +=
    clamp(box.x, bounds.x, Math.max(bounds.x, bounds.x + bounds.width - box.width)) - box.x
  result.y +=
    clamp(box.y, bounds.y, Math.max(bounds.y, bounds.y + bounds.height - box.height)) - box.y
  return result
}

export function createMemoryDriver(init: DriverInit): LaycraftDriver {
  let world = normalizeWorld(init.world)
  let viewport = normalizeViewport(init.viewport)
  let objects = init.objects.map((g) => bounded(geometry(g), world))
  let selectedIds: string[] = []
  let guides: Guide[] = []
  let undo: Scene[] = [],
    redo: Scene[] = []
  let gesture: Gesture | undefined
  const assertUnique = (list: Geometry[]) => {
    if (new Set(list.map((g) => g.id)).size !== list.length) throw new Error('Duplicate object ID')
  }
  assertUnique(objects)
  const scene = (): Scene => clone({ objects, selectedIds, world })
  const restore = (state: Scene) => {
    ;({ objects, selectedIds, world } = clone(state))
    guides = []
  }
  const snapshot = (): DriverSnapshot =>
    clone({
      objects,
      selectedIds,
      renderOrder: ordered(objects).map((g) => g.id),
      world,
      viewport,
      guides,
      canUndo: undo.length > 0,
      canRedo: redo.length > 0,
    })
  const byId = (id: string): Geometry => {
    const g = objects.find((o) => o.id === id)
    if (!g) throw new Error(`Unknown object: ${id}`)
    return g
  }
  const setObject = (id: string, patch: GeometryPatch, options: OperationOptions = {}) => {
    const g = byId(id)
    if (
      g.locked &&
      ['x', 'y', 'width', 'height', 'rotation'].some((key) => Object.hasOwn(patch, key))
    )
      throw new Error('Locked object cannot be transformed')
    const next = geometry({ ...g, ...patch, id })
    if (options.snap !== false && world.grid.enabled && world.grid.snap) {
      if (patch.x !== undefined) next.x = Math.round(next.x / world.grid.size) * world.grid.size
      if (patch.y !== undefined) next.y = Math.round(next.y / world.grid.size) * world.grid.size
    }
    objects = objects.map((o) => (o.id === id ? bounded(next, world) : o))
  }
  const select = (ids: string[], mode: 'replace' | 'add' | 'remove' | 'toggle', expand = true) => {
    const matching = objects.filter((g) => g.visible && !g.locked && ids.includes(g.id))
    const groups = new Set(matching.map((g) => g.groupId).filter(Boolean))
    const targets = objects
      .filter(
        (g) =>
          g.visible &&
          !g.locked &&
          (ids.includes(g.id) || (expand && g.groupId && groups.has(g.groupId))),
      )
      .map((g) => g.id)
    const set = new Set(mode === 'replace' ? [] : selectedIds)
    for (const id of targets) {
      if (mode === 'remove' || (mode === 'toggle' && set.has(id))) set.delete(id)
      else set.add(id)
    }
    selectedIds = [...set]
  }
  const remember = (before: Scene) => {
    undo.push(before)
    if (undo.length > 100) undo.shift()
    redo = []
  }
  const transform = (
    point: Point,
    preserveAspect: boolean,
    axisLock: boolean,
    options: OperationOptions,
  ) => {
    if (!gesture) return
    finite(point.x, 'pointer x')
    finite(point.y, 'pointer y')
    const { start, before, objects: moving } = gesture
    const target = moving.find((g) => g.id === start.id)
    if (!target) return
    // Pointer updates are absolute relative to the gesture start.
    objects = clone(before.objects)
    guides = []
    let dx = point.x - start.point.x,
      dy = point.y - start.point.y
    if (start.kind === 'move') {
      if (axisLock) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0
        else dx = 0
      }
      const box = boundingRect(moving.flatMap(corners))
      if (options.snap !== false && world.grid.enabled && world.grid.snap) {
        const size = world.grid.size
        let gx = Math.round((box.x + dx) / size) * size
        let gy = Math.round((box.y + dy) / size) * size
        // Nearby outer edges and centers of stationary objects.
        const stationary = objects
          .filter((g) => g.visible && !moving.some((m) => m.id === g.id))
          .map((g) => boundingRect(corners(g)))
        const threshold = 6 / viewport.zoom
        const adjust = (axis: 'x' | 'y', delta: number, grid: number) => {
          const extent = axis === 'x' ? 'width' : 'height'
          const features = [box[axis], box[axis] + box[extent] / 2, box[axis] + box[extent]]
          let best = threshold,
            result = grid - box[axis]
          for (const s of stationary)
            for (const value of [s[axis], s[axis] + s[extent] / 2, s[axis] + s[extent]]) {
              for (const feature of features) {
                const distance = Math.abs(value - feature - delta)
                if (distance < best) {
                  best = distance
                  result = value - feature
                  grid = value
                }
              }
            }
          return { delta: result, position: grid }
        }
        const sx = adjust('x', dx, gx),
          sy = adjust('y', dy, gy)
        if (!axisLock || dx !== 0) {
          dx = sx.delta
          gx = sx.position
          guides.push({ axis: 'x', position: gx })
        }
        if (!axisLock || dy !== 0) {
          dy = sy.delta
          gy = sy.position
          guides.push({ axis: 'y', position: gy })
        }
      }
      const bounds = worldRect(world)
      if (bounds && world.mode === 'fixed' && world.bounds === 'restrict') {
        dx = clamp(dx, bounds.x - box.x, bounds.x + bounds.width - box.x - box.width)
        dy = clamp(dy, bounds.y - box.y, bounds.y + bounds.height - box.y - box.height)
      }
      for (const g of moving) setObject(g.id, { x: g.x + dx, y: g.y + dy }, { snap: false })
    } else if (start.kind === 'rotate') {
      const c = center(target)
      const angle = (p: Point) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI
      const currentAngle = angle(point)
      const lastAngle = gesture.lastAngle ?? angle(start.point)
      const step = ((currentAngle - lastAngle + 540) % 360) - 180
      const accrued = (gesture.accrued ?? 0) + step
      let rotation = target.rotation + accrued
      if (axisLock) rotation = Math.round(rotation / 15) * 15
      setObject(target.id, { rotation }, { snap: false })
      gesture = { ...gesture, lastAngle: currentAngle, accrued }
    } else {
      const dir = start.direction ?? 'se'
      const hx = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0
      const hy = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0
      const local = rotate({ x: dx, y: dy }, -target.rotation)
      let width = Math.max(1, target.width + local.x * hx)
      let height = Math.max(1, target.height + local.y * hy)
      if (preserveAspect) {
        const scale =
          hx && hy
            ? Math.abs(width / target.width - 1) >= Math.abs(height / target.height - 1)
              ? width / target.width
              : height / target.height
            : hx
              ? width / target.width
              : height / target.height
        width = target.width * scale
        height = target.height * scale
      }
      const shift = rotate(
        { x: (hx * (width - target.width)) / 2, y: (hy * (height - target.height)) / 2 },
        target.rotation,
      )
      const c = center(target)
      setObject(
        target.id,
        { x: c.x + shift.x - width / 2, y: c.y + shift.y - height / 2, width, height },
        { snap: false },
      )
    }
  }
  const apply = (command: Command, options: OperationOptions): void => {
    switch (command.type) {
      case 'add': {
        const candidate = geometry(command.object)
        if (options.snap !== false && world.grid.enabled && world.grid.snap) {
          candidate.x = Math.round(candidate.x / world.grid.size) * world.grid.size
          candidate.y = Math.round(candidate.y / world.grid.size) * world.grid.size
        }
        const g = bounded(candidate, world)
        if (objects.some((o) => o.id === g.id)) throw new Error(`Duplicate object ID: ${g.id}`)
        objects.push(g)
        break
      }
      case 'remove':
        objects = objects.filter((g) => !command.ids.includes(g.id))
        break
      case 'clear':
        objects = []
        break
      case 'update':
        setObject(command.id, command.patch, options)
        break
      case 'translate': {
        const g = byId(command.id)
        setObject(g.id, { x: g.x + command.delta.x, y: g.y + command.delta.y }, options)
        break
      }
      case 'rotateBy': {
        const g = byId(command.id)
        setObject(g.id, { rotation: g.rotation + command.delta }, options)
        break
      }
      case 'select':
        select(command.ids, command.mode, command.expandGroups)
        break
      case 'selectRect':
        select(
          objects.filter((g) => g.visible && intersects(g, command.rect)).map((g) => g.id),
          command.additive ? 'add' : 'replace',
        )
        break
      case 'layer': {
        const sorted = ordered(objects)
        const index = sorted.findIndex((g) => g.id === command.id)
        if (index < 0) throw new Error('Unknown object')
        const next =
          command.action === 'front'
            ? sorted.length - 1
            : command.action === 'back'
              ? 0
              : clamp(index + (command.action === 'forward' ? 1 : -1), 0, sorted.length - 1)
        const [item] = sorted.splice(index, 1)
        sorted.splice(next, 0, item!)
        const indices = new Map(sorted.map((g, i) => [g.id, sorted.length - 1 - i]))
        objects = objects.map((g) => ({ ...g, zIndex: indices.get(g.id)! }))
        break
      }
      case 'group': {
        const ids = objects.filter((g) => command.ids.includes(g.id) && !g.locked).map((g) => g.id)
        if (ids.length < 2) throw new Error('Grouping requires two unlocked objects')
        const oldGroups = new Set(
          objects
            .filter((g) => ids.includes(g.id))
            .map((g) => g.groupId)
            .filter(Boolean),
        )
        objects = objects.map((g) =>
          ids.includes(g.id) || (g.groupId && oldGroups.has(g.groupId) && !g.locked)
            ? { ...g, groupId: command.groupId }
            : g,
        )
        break
      }
      case 'ungroup':
        objects = objects.map((g) =>
          g.groupId === command.groupId ? { ...g, groupId: undefined } : g,
        )
        break
      case 'align':
      case 'distribute': {
        const items = objects
          .filter((g) => command.ids.includes(g.id) && !g.locked)
          .map((g) => ({ g, box: boundingRect(corners(g)) }))
        if (items.length < 2) break
        if (command.type === 'align') {
          const box = boundingRect(items.flatMap((item) => corners(item.g)))
          for (const { g, box: b } of items) {
            const a = command.alignment
            const dx =
              a === 'left'
                ? box.x - b.x
                : a === 'right'
                  ? box.x + box.width - b.x - b.width
                  : a === 'center-x'
                    ? center(box).x - center(b).x
                    : 0
            const dy =
              a === 'top'
                ? box.y - b.y
                : a === 'bottom'
                  ? box.y + box.height - b.y - b.height
                  : a === 'center-y'
                    ? center(box).y - center(b).y
                    : 0
            setObject(g.id, { x: g.x + dx, y: g.y + dy }, { snap: false })
          }
        } else if (items.length > 2) {
          const axis = command.direction === 'horizontal' ? 'x' : 'y'
          const extent = axis === 'x' ? 'width' : 'height'
          items.sort((a, b) => a.box[axis] - b.box[axis])
          const first = items[0]!,
            last = items[items.length - 1]!
          const space =
            (last.box[axis] +
              last.box[extent] -
              first.box[axis] -
              items.reduce((sum, i) => sum + i.box[extent], 0)) /
            (items.length - 1)
          let position = first.box[axis]
          for (const { g, box } of items) {
            setObject(g.id, { [axis]: g[axis] + position - box[axis] }, { snap: false })
            position += box[extent] + space
          }
        }
        break
      }
      case 'world':
        world = normalizeWorld(command.world)
        objects = objects.map((g) => bounded(g, world))
        break
      case 'viewport':
        viewport = normalizeViewport({ ...viewport, ...command.patch })
        break
      case 'fit': {
        const box =
          worldRect(world) ?? boundingRect(objects.filter((g) => g.visible).flatMap(corners))
        const padding = Math.max(0, finite(command.padding, 'padding'))
        const zoom = clamp(
          Math.min(
            Math.max(1, viewport.width - padding * 2) / Math.max(1, box.width),
            Math.max(1, viewport.height - padding * 2) / Math.max(1, box.height),
          ),
          viewport.minZoom,
          viewport.maxZoom,
        )
        viewport = {
          ...viewport,
          zoom,
          panX: viewport.width / 2 - center(box).x * zoom,
          panY: viewport.height / 2 - center(box).y * zoom,
        }
        break
      }
      case 'beginTransform': {
        if (gesture) throw new Error('Transform already active')
        const target = byId(command.start.id)
        if (target.locked || !target.visible) break
        const ids =
          command.start.kind === 'move' && selectedIds.includes(target.id)
            ? selectedIds
            : [target.id]
        gesture = {
          start: clone(command.start),
          before: scene(),
          objects: clone(objects.filter((g) => ids.includes(g.id) && !g.locked && g.visible)),
        }
        break
      }
      case 'updateTransform':
        transform(command.point, !!command.preserveAspectRatio, !!command.axisLock, options)
        break
      case 'endTransform': {
        if (!gesture) break
        const before = gesture.before
        gesture = undefined
        guides = []
        if (command.cancel) restore(before)
        else if (!same(before.objects, objects)) remember(before)
        break
      }
      case 'undo': {
        const previous = undo.pop()
        if (previous) {
          redo.push(scene())
          restore(previous)
        }
        break
      }
      case 'redo': {
        const next = redo.pop()
        if (next) {
          undo.push(scene())
          restore(next)
        }
        break
      }
      case 'clearHistory':
        undo = []
        redo = []
        break
      case 'replace': {
        const nextWorld = command.world ? normalizeWorld(command.world) : world
        const next = command.objects.map((g) => bounded(geometry(g), nextWorld))
        assertUnique(next)
        world = nextWorld
        objects = next
        selectedIds = []
        guides = []
        undo = []
        redo = []
        break
      }
      case 'batch':
        for (const c of command.commands) {
          if (!HISTORIC.has(c.type) && c.type !== 'select' && c.type !== 'selectRect')
            throw new Error(`Unsupported batch command: ${c.type}`)
          apply(c, options)
        }
        break
    }
    selectedIds = selectedIds.filter((id) =>
      objects.some((g) => g.id === id && g.visible && !g.locked),
    )
  }
  return {
    snapshot,
    dispatch(command, options = {}): ChangeSet {
      if (gesture && !['updateTransform', 'endTransform'].includes(command.type))
        throw new Error('Finish or cancel the active transform first')
      const before = scene()
      const priorViewport = viewport,
        priorGuides = guides,
        priorGesture = gesture
      try {
        apply(command, options)
      } catch (error) {
        restore(before)
        viewport = priorViewport
        guides = priorGuides
        gesture = priorGesture
        throw error
      }
      if (
        (HISTORIC.has(command.type) || command.type === 'batch' || command.type === 'world') &&
        !same(before.objects, objects)
      ) {
        if (options.recordHistory !== false) remember(before)
        else redo = []
      } else if (command.type === 'world' && !same(before.world, world)) {
        if (options.recordHistory !== false) remember(before)
        else redo = []
      }
      const old = new Map(before.objects.map((g) => [g.id, g]))
      const current = new Set(objects.map((g) => g.id))
      const { objects: all, ...rest } = snapshot()
      return {
        ...rest,
        upserted: all.filter((g) => !same(old.get(g.id), g)),
        removed: before.objects.filter((g) => !current.has(g.id)).map((g) => g.id),
      }
    },
    hitTest(point) {
      return ordered(objects)
        .reverse()
        .find((g) => g.visible && contains(g, point))?.id
    },
  }
}
