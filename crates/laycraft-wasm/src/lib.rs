//! JavaScript driver for the geometry-only Laycraft protocol.
use laycraft_core::*;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use wasm_bindgen::prelude::*;

type JsResult<T> = std::result::Result<T, JsError>;
fn js_error(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}
fn decode<T: DeserializeOwned>(value: JsValue) -> JsResult<T> {
    serde_wasm_bindgen::from_value(value).map_err(js_error)
}
fn encode<T: Serialize>(value: &T) -> JsResult<JsValue> {
    serde_wasm_bindgen::to_value(value).map_err(js_error)
}

#[derive(Deserialize)]
struct DriverInit {
    objects: Vec<Object>,
    world: World,
    viewport: Viewport,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum LayerAction {
    Front,
    Back,
    Forward,
    Backward,
}
impl From<LayerAction> for LayerOperation {
    fn from(value: LayerAction) -> Self {
        match value {
            LayerAction::Front => Self::BringToFront,
            LayerAction::Back => Self::SendToBack,
            LayerAction::Forward => Self::BringForward,
            LayerAction::Backward => Self::SendBackward,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum TransformKind {
    Move,
    Rotate,
    Resize,
}

#[derive(Deserialize)]
struct TransformStart {
    kind: TransformKind,
    point: Point,
    id: String,
    direction: Option<ResizeHandle>,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct ViewportPatch {
    width: Option<f64>,
    height: Option<f64>,
    zoom: Option<f64>,
    min_zoom: Option<f64>,
    max_zoom: Option<f64>,
    pan_x: Option<f64>,
    pan_y: Option<f64>,
}
impl ViewportPatch {
    fn apply(self, mut v: Viewport) -> Result<Viewport> {
        macro_rules! set {
            ($($field:ident),*) => { $(if let Some(value) = self.$field { v.$field = value; })* };
        }
        set!(width, height, zoom, min_zoom, max_zoom, pan_x, pan_y);
        if !v.min_zoom.is_finite()
            || !v.max_zoom.is_finite()
            || v.min_zoom <= 0.0
            || v.min_zoom > v.max_zoom
            || !v.zoom.is_finite()
            || v.zoom <= 0.0
        {
            return Err(EngineError::Invalid("invalid viewport zoom"));
        }
        v.zoom = v.zoom.clamp(v.min_zoom, v.max_zoom);
        v.validate()?;
        Ok(v)
    }
}

fn yes() -> bool {
    true
}

/// Mirrors the public TypeScript Command union, not the native enum.
#[derive(Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum DriverCommand {
    Add {
        object: Object,
    },
    Remove {
        ids: Vec<String>,
    },
    Clear,
    Update {
        id: String,
        patch: ObjectPatch,
    },
    Translate {
        id: String,
        delta: Point,
    },
    RotateBy {
        id: String,
        delta: f64,
    },
    Select {
        ids: Vec<String>,
        mode: SelectionMode,
        #[serde(default = "yes")]
        expand_groups: bool,
    },
    SelectRect {
        rect: Rect,
        #[serde(default)]
        additive: bool,
    },
    Layer {
        id: String,
        action: LayerAction,
    },
    Group {
        ids: Vec<String>,
        group_id: String,
    },
    Ungroup {
        group_id: String,
    },
    Align {
        ids: Vec<String>,
        alignment: Alignment,
    },
    Distribute {
        ids: Vec<String>,
        direction: Distribution,
    },
    World {
        world: World,
    },
    Viewport {
        patch: ViewportPatch,
    },
    Fit {
        padding: f64,
    },
    BeginTransform {
        start: TransformStart,
    },
    UpdateTransform {
        point: Point,
        #[serde(default)]
        preserve_aspect_ratio: bool,
        #[serde(default)]
        axis_lock: bool,
    },
    EndTransform {
        #[serde(default)]
        cancel: bool,
    },
    Undo,
    Redo,
    ClearHistory,
    Batch {
        commands: Vec<DriverCommand>,
    },
    Replace {
        objects: Vec<Object>,
        world: Option<World>,
    },
}
impl DriverCommand {
    /// Convert only commands that can participate in a native atomic batch.
    fn into_edit(self) -> Result<Command> {
        Ok(match self {
            Self::Add { object } => Command::Add { object },
            Self::Remove { ids } => Command::RemoveMany { ids },
            Self::Clear => Command::Clear,
            Self::Update { id, patch } => Command::UpdateObject { id, patch },
            Self::Translate { id, delta } => Command::Translate { id, delta },
            Self::RotateBy { id, delta } => Command::RotateBy { id, delta },
            Self::Select {
                ids,
                mode,
                expand_groups,
            } => Command::Select {
                ids,
                mode,
                expand_groups,
            },
            Self::SelectRect { rect, additive } => Command::SelectIntersecting { rect, additive },
            Self::Layer { id, action } => Command::Layer {
                id,
                operation: action.into(),
            },
            Self::Group { ids, group_id } => Command::Group { ids, group_id },
            Self::Ungroup { group_id } => Command::Ungroup { group_id },
            Self::Align { ids, alignment } => Command::AlignIds { ids, alignment },
            Self::Distribute { ids, direction } => Command::DistributeIds {
                ids,
                distribution: direction,
            },
            _ => return Err(EngineError::Invalid("unsupported batch command")),
        })
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Metadata<'a> {
    selected_ids: &'a [String],
    render_order: &'a [String],
    world: &'a World,
    viewport: Viewport,
    guides: &'a [Guide],
    can_undo: bool,
    can_redo: bool,
}

#[derive(Serialize)]
struct Snapshot<'a> {
    objects: &'a [Object],
    #[serde(flatten)]
    metadata: Metadata<'a>,
}

#[derive(Serialize)]
struct DriverChange<'a> {
    upserted: Vec<Object>,
    removed: Vec<String>,
    #[serde(flatten)]
    metadata: Metadata<'a>,
}

#[wasm_bindgen]
pub struct WasmDriver {
    engine: Engine,
    render_order: Vec<String>,
}
#[wasm_bindgen]
impl WasmDriver {
    #[wasm_bindgen(constructor)]
    pub fn new(init: JsValue) -> JsResult<WasmDriver> {
        let DriverInit {
            objects,
            world,
            viewport,
        } = decode(init)?;
        let engine = Engine::new(world, objects, viewport).map_err(js_error)?;
        let render_order = engine
            .render_order()
            .into_iter()
            .map(|o| o.id.clone())
            .collect();
        Ok(Self {
            engine,
            render_order,
        })
    }

    pub fn snapshot(&self) -> JsResult<JsValue> {
        // serde-wasm-bindgen flattens structs through map serialization;
        // use object maps to keep the wire protocol ordinary JS objects.
        Snapshot {
            objects: self.engine.objects(),
            metadata: self.metadata(),
        }
        .serialize(&serde_wasm_bindgen::Serializer::new().serialize_maps_as_objects(true))
        .map_err(js_error)
    }

    pub fn dispatch(&mut self, command: JsValue, options: JsValue) -> JsResult<JsValue> {
        let command = decode::<DriverCommand>(command)?;
        let options = if options.is_undefined() {
            OperationOptions::default()
        } else {
            decode(options)?
        };
        let change = self.apply(command, options).map_err(js_error)?;
        if let Some(order) = change.render_order {
            self.render_order = order;
        }
        let mut upserted = change.added;
        upserted.extend(change.updated);
        DriverChange {
            upserted,
            removed: change.removed,
            metadata: self.metadata(),
        }
        .serialize(&serde_wasm_bindgen::Serializer::new().serialize_maps_as_objects(true))
        .map_err(js_error)
    }

    #[wasm_bindgen(js_name = hitTest)]
    pub fn hit_test(&self, point: JsValue) -> JsResult<JsValue> {
        let point: Point = decode(point)?;
        if !point.x.is_finite() || !point.y.is_finite() {
            return Err(js_error("hit-test point must be finite"));
        }
        encode(&self.engine.hit_test(point).map(|o| o.id.as_str()))
    }
}

impl WasmDriver {
    fn metadata(&self) -> Metadata<'_> {
        Metadata {
            selected_ids: self.engine.selected_ids(),
            render_order: &self.render_order,
            world: self.engine.world(),
            viewport: self.engine.viewport(),
            guides: self.engine.guides(),
            can_undo: self.engine.can_undo(),
            can_redo: self.engine.can_redo(),
        }
    }

    fn apply(&mut self, command: DriverCommand, options: OperationOptions) -> Result<ChangeSet> {
        match command {
            DriverCommand::World { world } => self.engine.set_world(world, options),
            DriverCommand::Viewport { patch } => self
                .engine
                .set_viewport(patch.apply(self.engine.viewport())?),
            DriverCommand::Fit { padding } => self.engine.fit_with_padding(padding),
            DriverCommand::BeginTransform { start } => {
                if self.engine.is_transforming() {
                    return Err(EngineError::GestureActive);
                }
                let object = self
                    .engine
                    .get_object(&start.id)
                    .ok_or_else(|| EngineError::MissingObject(start.id.clone()))?;
                // The adapter's preview driver treats locked/hidden pointer starts as no-ops.
                if !object.locked && object.visible {
                    match start.kind {
                        TransformKind::Move => {
                            self.engine.begin_drag(&start.id, start.point, options)?
                        }
                        TransformKind::Rotate => {
                            self.engine.begin_rotate(&start.id, start.point, options)?
                        }
                        TransformKind::Resize => self.engine.begin_resize(
                            &start.id,
                            start.direction.unwrap_or(ResizeHandle::Se),
                            start.point,
                            false,
                            options,
                        )?,
                    }
                }
                Ok(self.engine.metadata_change())
            }
            DriverCommand::UpdateTransform {
                point,
                preserve_aspect_ratio,
                axis_lock,
            } => {
                if !self.engine.is_transforming() {
                    return Ok(self.engine.metadata_change());
                }
                self.engine.update_gesture_with_modifiers(
                    point,
                    GestureModifiers {
                        axis_lock,
                        preserve_aspect_ratio: Some(preserve_aspect_ratio),
                        angle_snap: axis_lock.then_some(15.0),
                        snap: Some(options.snap),
                    },
                )
            }
            DriverCommand::EndTransform { cancel } => {
                if !self.engine.is_transforming() {
                    return Ok(self.engine.metadata_change());
                }
                if cancel {
                    self.engine.cancel_gesture()
                } else {
                    self.engine.end_gesture()
                }
            }
            DriverCommand::Undo => self.engine.undo(),
            DriverCommand::Redo => self.engine.redo(),
            DriverCommand::ClearHistory => self.engine.clear_history(),
            DriverCommand::Replace { objects, world } => self.engine.replace_scene(Scene::new(
                world.unwrap_or_else(|| self.engine.world().clone()),
                objects,
            )),
            DriverCommand::Batch { commands } => {
                let commands = commands
                    .into_iter()
                    .map(DriverCommand::into_edit)
                    .collect::<Result<Vec<_>>>()?;
                self.engine.batch(commands, options)
            }
            edit => self.engine.execute(edit.into_edit()?, options),
        }
    }
}
