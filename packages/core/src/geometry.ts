import type {
  Geometry,
  Point,
  Rect,
  Viewport,
  World,
  WorldOptions,
  ViewportOptions,
  ObjectInput,
} from './types'

export const finite = (n: number, name: string): number => {
  if (!Number.isFinite(n)) throw new TypeError(`${name} must be finite`)
  return n
}
export function positive(n: number, name: string): number {
  if (finite(n, name) <= 0) throw new RangeError(`${name} must be positive`)
  return n
}
export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

export function normalizeWorld(input: WorldOptions = { mode: 'infinite' }): World {
  const common = {
    origin: input.origin ?? 'top-left',
    grid: {
      enabled: false,
      size: positive(input.grid?.size ?? 16, 'grid size'),
      snap: true,
      ...input.grid,
    },
  }
  if (common.origin !== 'top-left' && common.origin !== 'center')
    throw new TypeError('Invalid origin')
  positive(common.grid.size, 'grid size')
  if (typeof common.grid.enabled !== 'boolean' || typeof common.grid.snap !== 'boolean')
    throw new TypeError('Invalid grid flags')
  if (input.mode === 'infinite') return { ...common, mode: 'infinite' }
  if (input.mode !== 'fixed') throw new TypeError('Invalid world mode')
  const bounds = input.bounds ?? 'restrict'
  if (bounds !== 'restrict' && bounds !== 'free') throw new TypeError('Invalid bounds')
  return {
    ...common,
    mode: 'fixed',
    width: positive(input.width, 'world width'),
    height: positive(input.height, 'world height'),
    bounds,
  }
}
export function normalizeViewport(input: ViewportOptions = {}): Viewport {
  const minZoom = positive(input.minZoom ?? 0.1, 'minZoom')
  const maxZoom = positive(input.maxZoom ?? 5, 'maxZoom')
  if (minZoom > maxZoom) throw new RangeError('minZoom exceeds maxZoom')
  return {
    width: typeof input.width === 'number' ? positive(input.width, 'viewport width') : 1,
    height: typeof input.height === 'number' ? positive(input.height, 'viewport height') : 1,
    zoom: clamp(positive(input.zoom ?? 1, 'zoom'), minZoom, maxZoom),
    minZoom,
    maxZoom,
    panX: finite(input.panX ?? 0, 'panX'),
    panY: finite(input.panY ?? 0, 'panY'),
  }
}
export function toGeometry<T>(input: ObjectInput<T>): Geometry {
  const {
    id,
    x,
    y,
    width,
    height,
    rotation = 0,
    zIndex = 0,
    locked = false,
    visible = true,
    groupId,
  } = input
  if (typeof id !== 'string' || !id.trim()) throw new TypeError('Object ID must not be empty')
  if (typeof locked !== 'boolean' || typeof visible !== 'boolean')
    throw new TypeError('Invalid object flags')
  if (groupId !== undefined && (typeof groupId !== 'string' || !groupId.trim()))
    throw new TypeError('Invalid group ID')
  if (!Number.isInteger(zIndex) || zIndex < -2147483648 || zIndex > 2147483647)
    throw new RangeError('zIndex must be a signed 32-bit integer')
  return {
    id,
    x: finite(x, 'x'),
    y: finite(y, 'y'),
    width: positive(width, 'width'),
    height: positive(height, 'height'),
    rotation: finite(rotation, 'rotation'),
    zIndex: finite(zIndex, 'zIndex'),
    locked,
    visible,
    groupId,
  }
}
export function worldRect(world: World): Rect | undefined {
  if (world.mode === 'infinite') return undefined
  return {
    x: world.origin === 'center' ? -world.width / 2 : 0,
    y: world.origin === 'center' ? -world.height / 2 : 0,
    width: world.width,
    height: world.height,
  }
}
export function rotate(point: Point, degrees: number): Point {
  const angle = (degrees * Math.PI) / 180
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return { x: c * point.x - s * point.y, y: s * point.x + c * point.y }
}
export const center = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
export function corners(g: Geometry): Point[] {
  const c = center(g)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([x = 0, y = 0]) => {
    const p = rotate({ x: (x * g.width) / 2, y: (y * g.height) / 2 }, g.rotation)
    return { x: c.x + p.x, y: c.y + p.y }
  })
}
export function boundingRect(points: Point[]): Rect {
  if (!points.length) return { x: 0, y: 0, width: 0, height: 0 }
  const first = points[0]!
  let minX = first.x,
    maxX = first.x,
    minY = first.y,
    maxY = first.y
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}
export function contains(g: Geometry, p: Point): boolean {
  const c = center(g)
  const q = rotate({ x: p.x - c.x, y: p.y - c.y }, -g.rotation)
  return Math.abs(q.x) <= g.width / 2 && Math.abs(q.y) <= g.height / 2
}
export function intersects(g: Geometry, r: Rect): boolean {
  // Separating axis test: world axes and the two rotated rectangle axes.
  const a = corners(g)
  const b = [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ]
  const axes = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    rotate({ x: 1, y: 0 }, g.rotation),
    rotate({ x: 0, y: 1 }, g.rotation),
  ]
  return axes.every((axis) => {
    const pa = a.map((p) => p.x * axis.x + p.y * axis.y),
      pb = b.map((p) => p.x * axis.x + p.y * axis.y)
    return Math.max(...pa) >= Math.min(...pb) && Math.max(...pb) >= Math.min(...pa)
  })
}
export function screenToWorld(view: Viewport, point: Point): Point {
  return { x: (point.x - view.panX) / view.zoom, y: (point.y - view.panY) / view.zoom }
}
export function worldToScreen(view: Viewport, point: Point): Point {
  return { x: point.x * view.zoom + view.panX, y: point.y * view.zoom + view.panY }
}
