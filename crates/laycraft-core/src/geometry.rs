use crate::{Bounds, EngineError, Object, Origin, Point, ResizeHandle, Result, World};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
impl Rect {
    pub fn right(self) -> f64 {
        self.x + self.width
    }
    pub fn bottom(self) -> f64 {
        self.y + self.height
    }
    pub fn center(self) -> Point {
        Point::new(self.x + self.width / 2.0, self.y + self.height / 2.0)
    }
    pub fn union(self, other: Self) -> Self {
        let x = self.x.min(other.x);
        let y = self.y.min(other.y);
        Self {
            x,
            y,
            width: self.right().max(other.right()) - x,
            height: self.bottom().max(other.bottom()) - y,
        }
    }
    pub fn contains(self, p: Point) -> bool {
        p.x >= self.x && p.x <= self.right() && p.y >= self.y && p.y <= self.bottom()
    }
}

pub fn rotate_vector(p: Point, degrees: f64) -> Point {
    let (sin, cos) = degrees.rem_euclid(360.0).to_radians().sin_cos();
    Point::new(p.x * cos - p.y * sin, p.x * sin + p.y * cos)
}
pub(crate) fn add(a: Point, b: Point) -> Point {
    Point::new(a.x + b.x, a.y + b.y)
}
pub(crate) fn sub(a: Point, b: Point) -> Point {
    Point::new(a.x - b.x, a.y - b.y)
}

impl Object {
    pub fn center(&self) -> Point {
        Point::new(self.x + self.width / 2.0, self.y + self.height / 2.0)
    }
    pub fn local_to_world(&self, p: Point) -> Point {
        add(
            self.center(),
            rotate_vector(
                sub(p, Point::new(self.width / 2.0, self.height / 2.0)),
                self.rotation,
            ),
        )
    }
    pub fn world_to_local(&self, p: Point) -> Point {
        add(
            rotate_vector(sub(p, self.center()), -self.rotation),
            Point::new(self.width / 2.0, self.height / 2.0),
        )
    }
    pub fn corners(&self) -> [Point; 4] {
        [
            Point::new(0.0, 0.0),
            Point::new(self.width, 0.0),
            Point::new(self.width, self.height),
            Point::new(0.0, self.height),
        ]
        .map(|p| self.local_to_world(p))
    }
    pub fn aabb(&self) -> Rect {
        let corners = self.corners();
        let (mut x, mut y, mut right, mut bottom) =
            (corners[0].x, corners[0].y, corners[0].x, corners[0].y);
        for p in corners {
            x = x.min(p.x);
            y = y.min(p.y);
            right = right.max(p.x);
            bottom = bottom.max(p.y);
        }
        Rect {
            x,
            y,
            width: right - x,
            height: bottom - y,
        }
    }
    /// Separating-axis test against an axis-aligned selection rectangle.
    pub fn intersects(&self, rect: Rect) -> bool {
        let a = self.corners();
        let b = [
            Point::new(rect.x, rect.y),
            Point::new(rect.right(), rect.y),
            Point::new(rect.right(), rect.bottom()),
            Point::new(rect.x, rect.bottom()),
        ];
        let axes = [
            Point::new(1.0, 0.0),
            Point::new(0.0, 1.0),
            rotate_vector(Point::new(1.0, 0.0), self.rotation),
            rotate_vector(Point::new(0.0, 1.0), self.rotation),
        ];
        // Relative projections reduce numerical cancellation for distant objects.
        let origin = self.center();
        axes.into_iter().all(|axis| {
            let project = |corners: &[Point; 4]| {
                corners
                    .iter()
                    .map(|p| {
                        let p = sub(*p, origin);
                        p.x * axis.x + p.y * axis.y
                    })
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(min, max), n| {
                        (min.min(n), max.max(n))
                    })
            };
            let (a_min, a_max) = project(&a);
            let (b_min, b_max) = project(&b);
            a_max >= b_min && b_max >= a_min
        })
    }

    pub fn contains(&self, point: Point) -> bool {
        let p = self.world_to_local(point);
        let epsilon = self.width.max(self.height) * 1e-12;
        p.x >= -epsilon
            && p.y >= -epsilon
            && p.x <= self.width + epsilon
            && p.y <= self.height + epsilon
    }
}
impl World {
    pub fn rect(&self) -> Option<Rect> {
        match self {
            Self::Fixed {
                width,
                height,
                origin,
                ..
            } => {
                let (x, y) = if *origin == Origin::Center {
                    (-width / 2.0, -height / 2.0)
                } else {
                    (0.0, 0.0)
                };
                Some(Rect {
                    x,
                    y,
                    width: *width,
                    height: *height,
                })
            }
            Self::Infinite { .. } => None,
        }
    }
    pub(crate) fn constrain(&self, o: &mut Object) -> Result<()> {
        o.validate()?;
        if !matches!(
            self,
            Self::Fixed {
                bounds: Bounds::Restrict,
                ..
            }
        ) {
            return Ok(());
        }
        let world = self.rect().expect("fixed World has a rectangle");
        let aabb = o.aabb();
        let epsilon = world.width.max(world.height) * 1e-12;
        if aabb.width > world.width + epsilon || aabb.height > world.height + epsilon {
            return Err(EngineError::OutsideWorld(o.id.clone()));
        }
        o.x += (world.x - aabb.x).max(0.0) - (aabb.right() - world.right()).max(0.0);
        o.y += (world.y - aabb.y).max(0.0) - (aabb.bottom() - world.bottom()).max(0.0);
        o.validate()
    }
    pub(crate) fn snap_position(&self, o: &mut Object) {
        let grid = self.grid();
        if grid.enabled && grid.snap {
            o.x = js_round(o.x / grid.size) * grid.size;
            o.y = js_round(o.y / grid.size) * grid.size;
        }
    }
}

/// Resize in object-local axes, keeping the opposite edge/corner anchored.
/// The minimum dimension is one World unit (or the original smaller dimension).
pub(crate) fn resize_from_pointer(
    start: &Object,
    handle: ResizeHandle,
    delta: Point,
    keep_ratio: bool,
) -> Object {
    use ResizeHandle::*;
    let hx: f64 = match handle {
        E | Ne | Se => 1.0,
        W | Nw | Sw => -1.0,
        _ => 0.0,
    };
    let hy: f64 = match handle {
        S | Se | Sw => 1.0,
        N | Ne | Nw => -1.0,
        _ => 0.0,
    };
    let local = rotate_vector(delta, -start.rotation);
    let mut width = (start.width + hx * local.x).max(start.width.min(1.0));
    let mut height = (start.height + hy * local.y).max(start.height.min(1.0));
    if keep_ratio {
        let rw = width / start.width;
        let rh = height / start.height;
        let ratio = if hx == 0.0 {
            rh
        } else if hy == 0.0 || (rw - 1.0).abs() >= (rh - 1.0).abs() {
            rw
        } else {
            rh
        };
        let ratio = ratio
            .max((1.0 / start.width).min(1.0))
            .max((1.0 / start.height).min(1.0));
        width = start.width * ratio;
        height = start.height * ratio;
    }
    let shift = Point::new(
        hx * (width - start.width) / 2.0,
        hy * (height - start.height) / 2.0,
    );
    let center = add(start.center(), rotate_vector(shift, start.rotation));
    let mut next = start.clone();
    next.width = width;
    next.height = height;
    next.x = center.x - width / 2.0;
    next.y = center.y - height / 2.0;
    next
}

pub(crate) fn angle(center: Point, pointer: Point) -> f64 {
    (pointer.y - center.y)
        .atan2(pointer.x - center.x)
        .to_degrees()
}

/// Match JavaScript Math.round at negative half-grid coordinates.
pub(crate) fn js_round(value: f64) -> f64 {
    (value + 0.5).floor()
}
