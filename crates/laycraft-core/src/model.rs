use serde::{Deserialize, Serialize};
use std::{error::Error, fmt};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineError {
    Invalid(&'static str),
    MissingObject(String),
    DuplicateId(String),
    Locked(String),
    GestureActive,
    NoGesture,
    OutsideWorld(String),
    Serialization(String),
}

impl fmt::Display for EngineError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Invalid(reason) => write!(f, "{reason}"),
            Self::MissingObject(id) => write!(f, "unknown object: {id}"),
            Self::DuplicateId(id) => write!(f, "duplicate object ID: {id}"),
            Self::Locked(id) => write!(f, "Locked object cannot be transformed: {id}"),
            Self::GestureActive => write!(f, "a gesture is already active"),
            Self::NoGesture => write!(f, "no active gesture"),
            Self::OutsideWorld(id) => write!(f, "object does not fit restricted World: {id}"),
            Self::Serialization(reason) => write!(f, "invalid scene JSON: {reason}"),
        }
    }
}
impl Error for EngineError {}
pub type Result<T> = std::result::Result<T, EngineError>;

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}
impl Point {
    pub const fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
    pub(crate) fn is_finite(self) -> bool {
        self.x.is_finite() && self.y.is_finite()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}
impl Size {
    pub(crate) fn validate(self) -> Result<()> {
        if self.width.is_finite()
            && self.height.is_finite()
            && self.width > 0.0
            && self.height > 0.0
        {
            Ok(())
        } else {
            Err(EngineError::Invalid(
                "width and height must be finite and positive",
            ))
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Object {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub rotation: f64,
    #[serde(default)]
    /// Lower ranks are in front; explicit layer operations normalize ranks from zero.
    pub z_index: i32,
    #[serde(default)]
    pub locked: bool,
    #[serde(default = "yes")]
    pub visible: bool,
    /// Flat group membership; no hierarchy or relative transform.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group_id: Option<String>,
}
fn yes() -> bool {
    true
}

impl Object {
    pub fn validate(&self) -> Result<()> {
        if self.id.trim().is_empty() {
            return Err(EngineError::Invalid("object ID cannot be empty"));
        }
        if self
            .group_id
            .as_ref()
            .is_some_and(|id| id.trim().is_empty())
        {
            return Err(EngineError::Invalid("group ID cannot be empty"));
        }
        if !self.x.is_finite() || !self.y.is_finite() || !self.rotation.is_finite() {
            return Err(EngineError::Invalid(
                "object coordinates and rotation must be finite",
            ));
        }
        Size {
            width: self.width,
            height: self.height,
        }
        .validate()?;
        let aabb = self.aabb();
        if !self.corners().iter().all(|p| p.is_finite())
            || !aabb.width.is_finite()
            || !aabb.height.is_finite()
        {
            return Err(EngineError::Invalid("object bounds overflow"));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ObjectPatch {
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    pub rotation: Option<f64>,
    pub z_index: Option<i32>,
    pub locked: Option<bool>,
    pub visible: Option<bool>,
    /// Missing = unchanged, null = ungroup, string = group.
    #[serde(
        default,
        deserialize_with = "deserialize_group_patch",
        skip_serializing_if = "Option::is_none"
    )]
    pub group_id: Option<Option<String>>,
}
fn deserialize_group_patch<'de, D: serde::Deserializer<'de>>(
    d: D,
) -> std::result::Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(d).map(Some)
}
impl ObjectPatch {
    pub(crate) fn changes_transform(&self) -> bool {
        self.x.is_some()
            || self.y.is_some()
            || self.width.is_some()
            || self.height.is_some()
            || self.rotation.is_some()
    }
    pub(crate) fn apply(&self, o: &mut Object) {
        macro_rules! field {
            ($($field:ident),*) => { $(if let Some(value) = self.$field { o.$field = value; })* };
        }
        field!(x, y, width, height, rotation, z_index, locked, visible);
        if let Some(group) = &self.group_id {
            o.group_id = group.clone();
        }
    }
    pub(crate) fn between(from: &Object, to: &Object) -> Self {
        macro_rules! field {
            ($field:ident) => {
                (from.$field != to.$field).then_some(to.$field)
            };
        }
        Self {
            x: field!(x),
            y: field!(y),
            width: field!(width),
            height: field!(height),
            rotation: field!(rotation),
            z_index: field!(z_index),
            locked: field!(locked),
            visible: field!(visible),
            group_id: (from.group_id != to.group_id).then(|| to.group_id.clone()),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Origin {
    #[default]
    TopLeft,
    Center,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Bounds {
    #[default]
    Restrict,
    Free,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Grid {
    pub enabled: bool,
    pub size: f64,
    pub snap: bool,
}
impl Default for Grid {
    fn default() -> Self {
        Self {
            enabled: false,
            size: 16.0,
            snap: false,
        }
    }
}
impl Grid {
    pub fn validate(self) -> Result<()> {
        if self.size.is_finite() && self.size > 0.0 {
            Ok(())
        } else {
            Err(EngineError::Invalid(
                "grid size must be finite and positive",
            ))
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum World {
    Fixed {
        width: f64,
        height: f64,
        #[serde(default)]
        origin: Origin,
        #[serde(default)]
        bounds: Bounds,
        #[serde(default)]
        grid: Grid,
    },
    Infinite {
        #[serde(default)]
        origin: Origin,
        #[serde(default)]
        grid: Grid,
    },
}
impl Default for World {
    fn default() -> Self {
        Self::Infinite {
            origin: Origin::TopLeft,
            grid: Grid::default(),
        }
    }
}
impl World {
    pub fn validate(&self) -> Result<()> {
        if let Self::Fixed { width, height, .. } = self {
            Size {
                width: *width,
                height: *height,
            }
            .validate()?;
        }
        self.grid().validate()
    }
    pub fn grid(&self) -> Grid {
        match self {
            Self::Fixed { grid, .. } | Self::Infinite { grid, .. } => *grid,
        }
    }
    pub fn origin(&self) -> Origin {
        match self {
            Self::Fixed { origin, .. } | Self::Infinite { origin, .. } => *origin,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Viewport {
    pub width: f64,
    pub height: f64,
    pub zoom: f64,
    pub min_zoom: f64,
    pub max_zoom: f64,
    pub pan_x: f64,
    pub pan_y: f64,
}
impl Default for Viewport {
    fn default() -> Self {
        Self {
            width: 960.0,
            height: 540.0,
            zoom: 1.0,
            min_zoom: 0.1,
            max_zoom: 5.0,
            pan_x: 0.0,
            pan_y: 0.0,
        }
    }
}
impl Viewport {
    pub fn validate(self) -> Result<()> {
        Size {
            width: self.width,
            height: self.height,
        }
        .validate()?;
        if ![
            self.zoom,
            self.min_zoom,
            self.max_zoom,
            self.pan_x,
            self.pan_y,
        ]
        .iter()
        .all(|v| v.is_finite())
            || self.min_zoom <= 0.0
            || self.max_zoom < self.min_zoom
            || self.zoom < self.min_zoom
            || self.zoom > self.max_zoom
        {
            return Err(EngineError::Invalid("invalid viewport zoom or pan"));
        }
        Ok(())
    }
    pub fn screen_to_world(self, p: Point) -> Point {
        Point::new(
            (p.x - self.pan_x) / self.zoom,
            (p.y - self.pan_y) / self.zoom,
        )
    }
    pub fn world_to_screen(self, p: Point) -> Point {
        Point::new(p.x * self.zoom + self.pan_x, p.y * self.zoom + self.pan_y)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OperationOptions {
    pub snap: bool,
    pub record_history: bool,
}
impl Default for OperationOptions {
    fn default() -> Self {
        Self {
            snap: true,
            record_history: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Alignment {
    Left,
    Right,
    Top,
    Bottom,
    CenterX,
    CenterY,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Distribution {
    Horizontal,
    Vertical,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LayerOperation {
    BringToFront,
    SendToBack,
    BringForward,
    SendBackward,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ResizeHandle {
    N,
    Ne,
    E,
    Se,
    S,
    Sw,
    W,
    Nw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SelectionMode {
    Replace,
    Add,
    Remove,
    Toggle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Axis {
    X,
    Y,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Guide {
    pub axis: Axis,
    pub position: f64,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct GestureModifiers {
    pub axis_lock: bool,
    pub preserve_aspect_ratio: Option<bool>,
    pub angle_snap: Option<f64>,
    /// Override initial snap option for this pointer event.
    pub snap: Option<bool>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    pub version: u32,
    pub world: World,
    pub objects: Vec<Object>,
}
impl Scene {
    pub fn new(world: World, objects: Vec<Object>) -> Self {
        Self {
            version: 2,
            world,
            objects,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Command {
    Add {
        object: Object,
    },
    Remove {
        id: String,
    },
    Duplicate {
        id: String,
        new_id: String,
    },
    Clear,
    UpdateObject {
        id: String,
        patch: ObjectPatch,
    },
    MoveTo {
        id: String,
        position: Point,
    },
    Translate {
        id: String,
        delta: Point,
    },
    RotateTo {
        id: String,
        rotation: f64,
    },
    RotateBy {
        id: String,
        delta: f64,
    },
    Resize {
        id: String,
        size: Size,
    },
    Layer {
        id: String,
        operation: LayerOperation,
    },
    Align {
        alignment: Alignment,
    },
    Distribute {
        distribution: Distribution,
    },
    SetWorld {
        world: World,
    },
    RemoveMany {
        ids: Vec<String>,
    },
    Select {
        ids: Vec<String>,
        mode: SelectionMode,
        expand_groups: bool,
    },
    SelectIntersecting {
        rect: crate::Rect,
        additive: bool,
    },
    Group {
        ids: Vec<String>,
        group_id: String,
    },
    Ungroup {
        group_id: String,
    },
    AlignIds {
        ids: Vec<String>,
        alignment: Alignment,
    },
    DistributeIds {
        ids: Vec<String>,
        distribution: Distribution,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeSet {
    pub added: Vec<Object>,
    pub updated: Vec<Object>,
    pub removed: Vec<String>,
    /// Full object ID order only when changed (back to front).
    pub render_order: Option<Vec<String>>,
    pub selected_ids: Vec<String>,
    pub guides: Vec<Guide>,
    pub world: Option<World>,
    pub viewport: Option<Viewport>,
    pub can_undo: bool,
    pub can_redo: bool,
}
