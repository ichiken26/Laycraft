import type { DriverFactory, ObjectInput, Point, ViewportOptions, WorldOptions } from '@ko-kage/laycraft-core'

export interface LaycraftOptions<T> {
  objects?: ObjectInput<T>[]
  world?: WorldOptions
  viewport?: ViewportOptions
  driver?: DriverFactory
}

/** Upload destination and content mapping belong to the application. */
export type AssetUploadHandler<T> = (
  files: File[],
  worldPoint: Point,
) => Promise<ObjectInput<T>[] | void> | ObjectInput<T>[] | void
