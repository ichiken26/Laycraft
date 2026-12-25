export interface Point {
  x: number
  y: number
}
export interface Size {
  width: number
  height: number
}
export interface Rect extends Point, Size {}

export interface Geometry extends Rect {
  id: string
  /** Clockwise degrees around the rectangle center. */
  rotation: number
  /** Layer rank: 0 is frontmost after reordering; lower values draw in front. */
  zIndex: number
  locked: boolean
  visible: boolean
  groupId?: string
}

export interface LaycraftObject<T = unknown> extends Geometry {
  data: T
}
export type GeometryPatch = Partial<Omit<Geometry, 'id'>>
export type ObjectInput<T> = Pick<
  LaycraftObject<T>,
  'id' | 'x' | 'y' | 'width' | 'height' | 'data'
> &
  Partial<Omit<Geometry, 'id' | keyof Rect>>

export interface GridOptions {
  enabled: boolean
  size: number
  snap: boolean
}
interface WorldCommon {
  origin: 'top-left' | 'center'
  grid: GridOptions
}
export type World = WorldCommon &
  (
    | { mode: 'fixed'; width: number; height: number; bounds: 'restrict' | 'free' }
    | { mode: 'infinite' }
  )
export type WorldOptions = { origin?: WorldCommon['origin']; grid?: Partial<GridOptions> } & (
  | { mode: 'fixed'; width: number; height: number; bounds?: 'restrict' | 'free' }
  | { mode: 'infinite' }
)

export interface Viewport {
  width: number
  height: number
  zoom: number
  minZoom: number
  maxZoom: number
  /** Screen-space translation in CSS pixels. */
  panX: number
  panY: number
}
export type ViewportOptions = Partial<Omit<Viewport, 'width' | 'height'>> & {
  width?: number | 'auto'
  height?: number | 'auto'
}
export interface OperationOptions {
  snap?: boolean
  recordHistory?: boolean
}

export type Alignment = 'left' | 'right' | 'top' | 'bottom' | 'center-x' | 'center-y'
export type Distribution = 'horizontal' | 'vertical'
export type LayerAction = 'front' | 'back' | 'forward' | 'backward'
export type SelectionMode = 'replace' | 'add' | 'remove' | 'toggle'
export type HandleDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
export interface Guide {
  axis: 'x' | 'y'
  position: number
}
export interface TransformStart {
  kind: 'move' | 'resize' | 'rotate'
  point: Point
  id: string
  direction?: HandleDirection
}

export type Command =
  | { type: 'add'; object: Geometry }
  | { type: 'remove'; ids: string[] }
  | { type: 'clear' }
  | { type: 'update'; id: string; patch: GeometryPatch }
  | { type: 'translate'; id: string; delta: Point }
  | { type: 'rotateBy'; id: string; delta: number }
  | { type: 'select'; ids: string[]; mode: SelectionMode; expandGroups?: boolean }
  | { type: 'selectRect'; rect: Rect; additive: boolean }
  | { type: 'layer'; id: string; action: LayerAction }
  | { type: 'group'; ids: string[]; groupId: string }
  | { type: 'ungroup'; groupId: string }
  | { type: 'align'; ids: string[]; alignment: Alignment }
  | { type: 'distribute'; ids: string[]; direction: Distribution }
  | { type: 'world'; world: World }
  | { type: 'viewport'; patch: Partial<Viewport> }
  | { type: 'fit'; padding: number }
  | { type: 'beginTransform'; start: TransformStart }
  | { type: 'updateTransform'; point: Point; preserveAspectRatio?: boolean; axisLock?: boolean }
  | { type: 'endTransform'; cancel?: boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clearHistory' }
  | { type: 'batch'; commands: Command[] }
  | { type: 'replace'; objects: Geometry[]; world?: World }

export interface DriverSnapshot {
  objects: Geometry[]
  selectedIds: string[]
  /** Canonical back-to-front order (ties preserve insertion order). */
  renderOrder: string[]
  world: World
  viewport: Viewport
  guides: Guide[]
  canUndo: boolean
  canRedo: boolean
}

export interface ChangeSet extends Omit<DriverSnapshot, 'objects'> {
  upserted: Geometry[]
  removed: string[]
}

export interface DriverInit {
  objects: Geometry[]
  world: World
  viewport: Viewport
}

/** Geometry-only, synchronous command interface after initialization. */
export interface LaycraftDriver {
  snapshot(): DriverSnapshot
  dispatch(command: Command, options?: OperationOptions): ChangeSet
  hitTest(point: Point): string | undefined
  dispose?(): void
}
export type DriverFactory = (init: DriverInit) => LaycraftDriver | Promise<LaycraftDriver>

export interface LaycraftOptions<T> {
  objects?: ObjectInput<T>[]
  world?: WorldOptions
  viewport?: ViewportOptions
  driver?: DriverFactory
}

export interface SceneDocument<T> {
  version: 2
  world: World
  objects: LaycraftObject<T>[]
}

/** Upload destination and content mapping belong to the application. */
export type AssetUploadHandler<T> = (
  files: File[],
  worldPoint: Point,
) => Promise<ObjectInput<T>[] | void> | ObjectInput<T>[] | void
