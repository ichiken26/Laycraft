use crate::{
    geometry::{angle, js_round, resize_from_pointer, sub},
    history::History,
    *,
};
use std::collections::{HashMap, HashSet};

const DEFAULT_HISTORY_LIMIT: usize = 100;

#[derive(Debug, Clone)]
enum GestureKind {
    Drag,
    Rotate {
        last_angle: f64,
        total: f64,
    },
    Resize {
        handle: ResizeHandle,
        keep_ratio: bool,
    },
}
#[derive(Debug, Clone)]
struct Gesture {
    before: Scene,
    indices: Vec<usize>,
    drag_bounds: Option<Rect>,
    stationary: Vec<Rect>,
    pointer: Point,
    kind: GestureKind,
    options: OperationOptions,
}

/// The authoritative geometry state. No DOM, asynchronous runtime, or user
/// content is required. All pointer coordinates are in World units.
#[derive(Debug)]
pub struct Engine {
    scene: Scene,
    selected: Vec<String>,
    viewport: Viewport,
    history: History,
    gesture: Option<Gesture>,
    guides: Vec<Guide>,
}

impl Engine {
    pub fn new(world: World, objects: Vec<Object>, viewport: Viewport) -> Result<Self> {
        Self::with_history_limit(world, objects, viewport, DEFAULT_HISTORY_LIMIT)
    }

    pub fn with_history_limit(
        world: World,
        objects: Vec<Object>,
        viewport: Viewport,
        limit: usize,
    ) -> Result<Self> {
        let mut scene = Scene::new(world, objects);
        validate_scene(&mut scene)?;
        viewport.validate()?;
        Ok(Self {
            scene,
            selected: Vec::new(),
            viewport,
            history: History::new(limit),
            gesture: None,
            guides: Vec::new(),
        })
    }

    pub fn scene(&self) -> &Scene {
        &self.scene
    }
    pub fn objects(&self) -> &[Object] {
        &self.scene.objects
    }
    pub fn world(&self) -> &World {
        &self.scene.world
    }
    pub fn viewport(&self) -> Viewport {
        self.viewport
    }
    pub fn get_object(&self, id: &str) -> Option<&Object> {
        self.objects().iter().find(|o| o.id == id)
    }
    pub fn selected_ids(&self) -> &[String] {
        &self.selected
    }
    pub fn guides(&self) -> &[Guide] {
        &self.guides
    }
    pub fn is_transforming(&self) -> bool {
        self.gesture.is_some()
    }
    pub fn metadata_change(&self) -> ChangeSet {
        self.empty_change()
    }
    pub fn can_undo(&self) -> bool {
        self.history.can_undo()
    }
    pub fn can_redo(&self) -> bool {
        self.history.can_redo()
    }
    pub fn render_order(&self) -> Vec<&Object> {
        ordered(&self.scene)
    }

    /// Visible objects only, front to back. Locked objects still have geometry;
    /// callers may inspect them but cannot select or transform them via gestures.
    pub fn hit_test_all(&self, point: Point) -> Vec<&Object> {
        self.render_order()
            .into_iter()
            .rev()
            .filter(|o| o.visible && o.contains(point))
            .collect()
    }
    pub fn hit_test(&self, point: Point) -> Option<&Object> {
        self.hit_test_all(point).into_iter().next()
    }

    pub fn select(&mut self, id: &str) -> Result<ChangeSet> {
        self.select_multiple(&[id.to_owned()])
    }
    pub fn select_multiple(&mut self, ids: &[String]) -> Result<ChangeSet> {
        self.ensure_idle()?;
        let mut selected = Vec::new();
        let mut seen = HashSet::new();
        for id in ids {
            let object = find(&self.scene, id)?;
            if object.locked {
                return Err(EngineError::Locked(id.clone()));
            }
            if !object.visible {
                return Err(EngineError::Invalid("hidden objects cannot be selected"));
            }
            if seen.insert(id) {
                selected.push(id.clone());
            }
        }
        self.selected = selected;
        Ok(self.empty_change())
    }
    pub fn select_all(&mut self) -> Result<ChangeSet> {
        let ids: Vec<_> = self
            .render_order()
            .into_iter()
            .filter(|o| o.visible && !o.locked)
            .map(|o| o.id.clone())
            .collect();
        self.select_multiple(&ids)
    }
    pub fn deselect(&mut self, id: &str) -> Result<ChangeSet> {
        self.ensure_idle()?;
        self.selected.retain(|selected| selected != id);
        Ok(self.empty_change())
    }
    pub fn clear_selection(&mut self) -> Result<ChangeSet> {
        self.select_multiple(&[])
    }
    /// Select objects entirely contained within a World-space rectangle.
    pub fn select_rect(&mut self, rect: Rect) -> Result<ChangeSet> {
        if ![
            rect.x,
            rect.y,
            rect.width,
            rect.height,
            rect.right(),
            rect.bottom(),
        ]
        .iter()
        .all(|v| v.is_finite())
            || rect.width < 0.0
            || rect.height < 0.0
        {
            return Err(EngineError::Invalid("invalid selection rectangle"));
        }
        let ids: Vec<_> = self
            .render_order()
            .into_iter()
            .filter(|o| o.visible && !o.locked && o.corners().iter().all(|p| rect.contains(*p)))
            .map(|o| o.id.clone())
            .collect();
        self.select_multiple(&ids)
    }

    /// Apply one command atomically. Geometry changes use the same validation,
    /// snapping and boundary rules regardless of the caller.
    pub fn execute(&mut self, command: Command, options: OperationOptions) -> Result<ChangeSet> {
        // External animation is usually a non-recorded patch. Avoid cloning,
        // diffing and sorting the entire scene for every animation frame.
        match command {
            Command::UpdateObject { id, patch } if !options.record_history => {
                self.update_without_history(&id, patch, options)
            }
            command => self.batch([command], options),
        }
    }

    fn update_without_history(
        &mut self,
        id: &str,
        patch: ObjectPatch,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.ensure_idle()?;
        let index = self
            .objects()
            .iter()
            .position(|o| o.id == id)
            .ok_or_else(|| EngineError::MissingObject(id.into()))?;
        let before = &self.objects()[index];
        let next = patched_object(before, &self.scene.world, patch, options)?;
        if *before == next {
            return Ok(self.empty_change());
        }
        let old_order = (before.z_index != next.z_index).then(|| {
            self.render_order()
                .into_iter()
                .map(|o| o.id.clone())
                .collect::<Vec<_>>()
        });
        if next.locked || !next.visible {
            self.selected.retain(|selected| selected != id);
        }
        self.scene.objects[index] = next.clone();
        let mut result = self.empty_change();
        result.updated.push(next);
        if let Some(old_order) = old_order {
            let new_order = self
                .render_order()
                .into_iter()
                .map(|o| o.id.clone())
                .collect::<Vec<_>>();
            if old_order != new_order {
                result.render_order = Some(new_order);
            }
        }
        Ok(result)
    }

    /// Apply several commands as a single transaction and undo entry. On any
    /// error the scene and history are unchanged.
    pub fn batch(
        &mut self,
        commands: impl IntoIterator<Item = Command>,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.ensure_idle()?;
        let before = self.scene.clone();
        let mut next = before.clone();
        let mut selected = self.selected.clone();
        for command in commands {
            apply_command(&mut next, &mut selected, command, options)?;
            retain_selection(&next, &mut selected);
        }
        validate_scene(&mut next)?;
        self.scene = next;
        self.selected = selected;
        self.prune_selection();
        if options.record_history {
            self.history.record(before.clone(), self.scene.clone());
        }
        Ok(self.changes(&before, None))
    }

    pub fn add(&mut self, object: Object, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(Command::Add { object }, options)
    }
    pub fn remove(&mut self, id: &str, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(Command::Remove { id: id.into() }, options)
    }
    pub fn update_object(
        &mut self,
        id: &str,
        patch: ObjectPatch,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::UpdateObject {
                id: id.into(),
                patch,
            },
            options,
        )
    }
    pub fn move_to(
        &mut self,
        id: &str,
        position: Point,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::MoveTo {
                id: id.into(),
                position,
            },
            options,
        )
    }
    pub fn translate(
        &mut self,
        id: &str,
        delta: Point,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::Translate {
                id: id.into(),
                delta,
            },
            options,
        )
    }
    pub fn rotate_to(
        &mut self,
        id: &str,
        rotation: f64,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::RotateTo {
                id: id.into(),
                rotation,
            },
            options,
        )
    }
    pub fn rotate_by(
        &mut self,
        id: &str,
        delta: f64,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::RotateBy {
                id: id.into(),
                delta,
            },
            options,
        )
    }
    pub fn resize(&mut self, id: &str, size: Size, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(
            Command::Resize {
                id: id.into(),
                size,
            },
            options,
        )
    }
    pub fn duplicate(
        &mut self,
        id: &str,
        new_id: &str,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::Duplicate {
                id: id.into(),
                new_id: new_id.into(),
            },
            options,
        )
    }
    pub fn clear(&mut self, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(Command::Clear, options)
    }
    pub fn set_z_index(
        &mut self,
        id: &str,
        z_index: i32,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.update_object(
            id,
            ObjectPatch {
                z_index: Some(z_index),
                ..Default::default()
            },
            options,
        )
    }
    pub fn set_locked(
        &mut self,
        id: &str,
        locked: bool,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.update_object(
            id,
            ObjectPatch {
                locked: Some(locked),
                ..Default::default()
            },
            options,
        )
    }
    pub fn set_visible(
        &mut self,
        id: &str,
        visible: bool,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.update_object(
            id,
            ObjectPatch {
                visible: Some(visible),
                ..Default::default()
            },
            options,
        )
    }
    pub fn layer(
        &mut self,
        id: &str,
        operation: LayerOperation,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(
            Command::Layer {
                id: id.into(),
                operation,
            },
            options,
        )
    }
    pub fn align(&mut self, alignment: Alignment, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(Command::Align { alignment }, options)
    }
    pub fn distribute(
        &mut self,
        distribution: Distribution,
        options: OperationOptions,
    ) -> Result<ChangeSet> {
        self.execute(Command::Distribute { distribution }, options)
    }

    pub fn set_world(&mut self, world: World, options: OperationOptions) -> Result<ChangeSet> {
        self.execute(Command::SetWorld { world }, options)
    }

    pub fn set_viewport(&mut self, viewport: Viewport) -> Result<ChangeSet> {
        self.ensure_idle()?;
        viewport.validate()?;
        let old = self.viewport;
        self.viewport = viewport;
        let mut change = self.empty_change();
        change.viewport = (old != viewport).then_some(viewport);
        Ok(change)
    }
    pub fn set_zoom(&mut self, zoom: f64, anchor: Option<Point>) -> Result<ChangeSet> {
        if !zoom.is_finite() || zoom <= 0.0 {
            return Err(EngineError::Invalid("zoom must be finite and positive"));
        }
        let mut next = self.viewport;
        let anchor = anchor.unwrap_or(Point::new(next.width / 2.0, next.height / 2.0));
        let world = next.screen_to_world(anchor);
        next.zoom = zoom.clamp(next.min_zoom, next.max_zoom);
        next.pan_x = anchor.x - world.x * next.zoom;
        next.pan_y = anchor.y - world.y * next.zoom;
        self.set_viewport(next)
    }
    pub fn pan_to(&mut self, position: Point) -> Result<ChangeSet> {
        self.set_viewport(Viewport {
            pan_x: position.x,
            pan_y: position.y,
            ..self.viewport
        })
    }
    pub fn pan_by(&mut self, delta: Point) -> Result<ChangeSet> {
        self.pan_to(Point::new(
            self.viewport.pan_x + delta.x,
            self.viewport.pan_y + delta.y,
        ))
    }
    pub fn fit(&mut self) -> Result<ChangeSet> {
        self.fit_with_padding(0.0)
    }
    pub fn fit_with_padding(&mut self, padding: f64) -> Result<ChangeSet> {
        self.ensure_idle()?;
        if !padding.is_finite() || padding < 0.0 {
            return Err(EngineError::Invalid(
                "padding must be finite and nonnegative",
            ));
        }
        let rect = self.world().rect().or_else(|| {
            self.objects()
                .iter()
                .filter(|o| o.visible)
                .map(Object::aabb)
                .reduce(Rect::union)
        });
        let Some(rect) = rect else {
            return Ok(self.empty_change());
        };
        let mut next = self.viewport;
        next.zoom = ((next.width - 2.0 * padding).max(1.0) / rect.width)
            .min((next.height - 2.0 * padding).max(1.0) / rect.height)
            .clamp(next.min_zoom, next.max_zoom);
        let center = rect.center();
        next.pan_x = next.width / 2.0 - center.x * next.zoom;
        next.pan_y = next.height / 2.0 - center.y * next.zoom;
        self.set_viewport(next)
    }

    pub fn undo(&mut self) -> Result<ChangeSet> {
        self.replay(false)
    }
    pub fn redo(&mut self) -> Result<ChangeSet> {
        self.replay(true)
    }
    fn replay(&mut self, redo: bool) -> Result<ChangeSet> {
        self.ensure_idle()?;
        let Some(entry) = self.history.peek(redo) else {
            return Ok(self.empty_change());
        };
        let before = self.scene.clone();
        let mut next = before.clone();
        entry.apply(&mut next, redo);
        validate_scene(&mut next)?;
        self.scene = next;
        self.history.advance(redo);
        self.prune_selection();
        Ok(self.changes(&before, None))
    }
    pub fn clear_history(&mut self) -> Result<ChangeSet> {
        self.ensure_idle()?;
        self.history.clear();
        Ok(self.empty_change())
    }
    pub fn export_json(&self) -> Result<String> {
        serde_json::to_string(&self.scene).map_err(|e| EngineError::Serialization(e.to_string()))
    }
    pub fn import_json(&mut self, json: &str) -> Result<ChangeSet> {
        self.ensure_idle()?;
        let next =
            serde_json::from_str(json).map_err(|e| EngineError::Serialization(e.to_string()))?;
        self.replace_scene(next)
    }
    pub fn replace_scene(&mut self, mut scene: Scene) -> Result<ChangeSet> {
        self.ensure_idle()?;
        validate_scene(&mut scene)?;
        let before = std::mem::replace(&mut self.scene, scene);
        self.selected.clear();
        self.history.clear();
        Ok(self.changes(&before, None))
    }

    /// Drag one object or, if it belongs to the selection, the whole selection.
    pub fn begin_drag(
        &mut self,
        id: &str,
        pointer: Point,
        options: OperationOptions,
    ) -> Result<()> {
        let ids = if self.selected.iter().any(|selected| selected == id) {
            self.selected.clone()
        } else {
            vec![id.into()]
        };
        self.begin_gesture(ids, pointer, GestureKind::Drag, options)
    }
    pub fn begin_rotate(
        &mut self,
        id: &str,
        pointer: Point,
        options: OperationOptions,
    ) -> Result<()> {
        let center = find(&self.scene, id)?.center();
        if pointer == center {
            return Err(EngineError::Invalid(
                "rotation pointer cannot equal the pivot",
            ));
        }
        self.begin_gesture(
            vec![id.into()],
            pointer,
            GestureKind::Rotate {
                last_angle: angle(center, pointer),
                total: 0.0,
            },
            options,
        )
    }
    pub fn begin_resize(
        &mut self,
        id: &str,
        handle: ResizeHandle,
        pointer: Point,
        keep_ratio: bool,
        options: OperationOptions,
    ) -> Result<()> {
        self.begin_gesture(
            vec![id.into()],
            pointer,
            GestureKind::Resize { handle, keep_ratio },
            options,
        )
    }
    fn begin_gesture(
        &mut self,
        ids: Vec<String>,
        pointer: Point,
        kind: GestureKind,
        options: OperationOptions,
    ) -> Result<()> {
        self.ensure_idle()?;
        if !pointer.is_finite() {
            return Err(EngineError::Invalid("pointer must be finite"));
        }
        let indices = ids
            .iter()
            .map(|id| {
                let index = self
                    .objects()
                    .iter()
                    .position(|o| &o.id == id)
                    .ok_or_else(|| EngineError::MissingObject(id.clone()))?;
                let o = &self.objects()[index];
                if o.locked {
                    return Err(EngineError::Locked(id.clone()));
                }
                if !o.visible {
                    return Err(EngineError::Invalid("hidden objects cannot be manipulated"));
                }
                Ok(index)
            })
            .collect::<Result<Vec<_>>>()?;
        let (drag_bounds, stationary) = if matches!(kind, GestureKind::Drag) {
            let bounds = indices
                .iter()
                .map(|&i| self.objects()[i].aabb())
                .reduce(Rect::union);
            let grid = self.world().grid();
            let stationary = if grid.enabled && grid.snap {
                let moving: HashSet<_> = indices.iter().copied().collect();
                self.objects()
                    .iter()
                    .enumerate()
                    .filter(|(i, o)| o.visible && !moving.contains(i))
                    .map(|(_, o)| o.aabb())
                    .collect()
            } else {
                Vec::new()
            };
            (bounds, stationary)
        } else {
            (None, Vec::new())
        };
        self.gesture = Some(Gesture {
            before: self.scene.clone(),
            indices,
            drag_bounds,
            stationary,
            pointer,
            kind,
            options,
        });
        Ok(())
    }

    /// Update a preview from the initial geometry. Rotation tracks successive
    /// angles to cross the ±180° boundary without a visual jump.
    pub fn update_gesture(&mut self, pointer: Point, angle_snap: Option<f64>) -> Result<ChangeSet> {
        self.update_gesture_with_modifiers(
            pointer,
            GestureModifiers {
                angle_snap,
                ..Default::default()
            },
        )
    }

    pub fn update_gesture_with_modifiers(
        &mut self,
        pointer: Point,
        modifiers: GestureModifiers,
    ) -> Result<ChangeSet> {
        let angle_snap = modifiers.angle_snap;
        if !pointer.is_finite() {
            return Err(EngineError::Invalid("pointer must be finite"));
        }
        if angle_snap.is_some_and(|s| !s.is_finite() || s <= 0.0) {
            return Err(EngineError::Invalid(
                "angle snap must be finite and positive",
            ));
        }
        let gesture = self.gesture.as_ref().ok_or(EngineError::NoGesture)?;
        // The scene cannot be mutated while this gesture is active. Reuse its
        // initial indices and cached bounds; stage changed objects only.
        let world = &self.scene.world;
        let mut kind = gesture.kind.clone();
        let mut guides = Vec::new();
        let mut candidates = Vec::with_capacity(gesture.indices.len());
        match &mut kind {
            GestureKind::Drag => {
                let mut delta = sub(pointer, gesture.pointer);
                if !delta.is_finite() {
                    return Err(EngineError::Invalid("pointer delta overflow"));
                }
                let (move_x, move_y) = if !modifiers.axis_lock {
                    (true, true)
                } else if delta.x.abs() >= delta.y.abs() {
                    delta.y = 0.0;
                    (true, false)
                } else {
                    delta.x = 0.0;
                    (false, true)
                };
                let group = gesture.drag_bounds.expect("nonempty drag");
                let grid = world.grid();
                if modifiers.snap.unwrap_or(gesture.options.snap) && grid.enabled && grid.snap {
                    let threshold = 6.0 / self.viewport.zoom;
                    for (axis, active, component) in [
                        (Axis::X, move_x, &mut delta.x),
                        (Axis::Y, move_y, &mut delta.y),
                    ] {
                        if active {
                            let (adjusted, position) = snap_axis(
                                group,
                                &gesture.stationary,
                                axis,
                                *component,
                                grid.size,
                                threshold,
                            );
                            *component = adjusted;
                            guides.push(Guide { axis, position });
                        }
                    }
                }
                // Clamp one common delta so multi-selection keeps relative offsets.
                if matches!(
                    world,
                    World::Fixed {
                        bounds: Bounds::Restrict,
                        ..
                    }
                ) {
                    let world = world.rect().expect("fixed World");
                    let before_clamp = delta;
                    delta.x = delta
                        .x
                        .max(world.x - group.x)
                        .min(world.right() - group.right());
                    delta.y = delta
                        .y
                        .max(world.y - group.y)
                        .min(world.bottom() - group.bottom());
                    // No guide if the boundary constraint prevented that snap.
                    guides.retain(|guide| match guide.axis {
                        Axis::X => (before_clamp.x - delta.x).abs() < 1e-9,
                        Axis::Y => (before_clamp.y - delta.y).abs() < 1e-9,
                    });
                }
                if !delta.is_finite() || guides.iter().any(|g| !g.position.is_finite()) {
                    return Err(EngineError::Invalid("snap overflow"));
                }
                for &index in &gesture.indices {
                    let mut object = gesture.before.objects[index].clone();
                    object.x += delta.x;
                    object.y += delta.y;
                    candidates.push((index, object));
                }
            }
            GestureKind::Rotate { last_angle, total } => {
                let index = gesture.indices[0];
                let mut o = gesture.before.objects[index].clone();
                if pointer != o.center() {
                    let current = angle(o.center(), pointer);
                    *total += (current - *last_angle + 180.0).rem_euclid(360.0) - 180.0;
                    *last_angle = current;
                }
                o.rotation += *total;
                if let Some(step) = angle_snap {
                    o.rotation = js_round(o.rotation / step) * step;
                }
                candidates.push((index, o));
            }
            GestureKind::Resize { handle, keep_ratio } => {
                let index = gesture.indices[0];
                let o = &gesture.before.objects[index];
                let delta = sub(pointer, gesture.pointer);
                if !delta.is_finite() {
                    return Err(EngineError::Invalid("pointer delta overflow"));
                }
                let resized = resize_from_pointer(
                    o,
                    *handle,
                    delta,
                    modifiers.preserve_aspect_ratio.unwrap_or(*keep_ratio),
                );
                candidates.push((index, resized));
            }
        }
        // Validate every changed object before committing any of them. A failed
        // preview leaves all objects, guides, and gesture progress unchanged.
        for (_, object) in &mut candidates {
            world.constrain(object)?;
        }
        self.guides = guides;
        self.gesture.as_mut().expect("gesture exists").kind = kind;
        let mut change = self.empty_change();
        for (index, object) in candidates {
            if self.scene.objects[index] != object {
                self.scene.objects[index] = object.clone();
                change.updated.push(object);
            }
        }
        Ok(change)
    }

    /// Commit the entire gesture as one undo entry, not one per pointer event.
    pub fn end_gesture(&mut self) -> Result<ChangeSet> {
        let gesture = self.gesture.take().ok_or(EngineError::NoGesture)?;
        self.guides.clear();
        if gesture.options.record_history {
            self.history.record(gesture.before, self.scene.clone());
        }
        Ok(self.empty_change())
    }
    pub fn cancel_gesture(&mut self) -> Result<ChangeSet> {
        let gesture = self.gesture.take().ok_or(EngineError::NoGesture)?;
        self.guides.clear();
        let before = std::mem::replace(&mut self.scene, gesture.before);
        Ok(self.changes(&before, None))
    }

    fn ensure_idle(&self) -> Result<()> {
        if self.gesture.is_some() {
            Err(EngineError::GestureActive)
        } else {
            Ok(())
        }
    }
    fn prune_selection(&mut self) {
        retain_selection(&self.scene, &mut self.selected);
    }

    fn empty_change(&self) -> ChangeSet {
        ChangeSet {
            added: vec![],
            updated: vec![],
            removed: vec![],
            render_order: None,
            selected_ids: self.selected.clone(),
            guides: self.guides.clone(),
            world: None,
            viewport: None,
            can_undo: self.can_undo(),
            can_redo: self.can_redo(),
        }
    }
    fn changes(&self, before: &Scene, viewport: Option<Viewport>) -> ChangeSet {
        let mut result = self.empty_change();
        let old: HashMap<_, _> = before.objects.iter().map(|o| (o.id.as_str(), o)).collect();
        let new: HashSet<_> = self.objects().iter().map(|o| o.id.as_str()).collect();
        for o in self.objects() {
            match old.get(o.id.as_str()) {
                None => result.added.push(o.clone()),
                Some(previous) if *previous != o => result.updated.push(o.clone()),
                _ => {}
            }
        }
        result.removed = before
            .objects
            .iter()
            .filter(|o| !new.contains(o.id.as_str()))
            .map(|o| o.id.clone())
            .collect();
        let previous_order: Vec<_> = ordered(before).into_iter().map(|o| &o.id).collect();
        let current_order: Vec<_> = self.render_order().into_iter().map(|o| &o.id).collect();
        if previous_order != current_order {
            result.render_order = Some(current_order.into_iter().cloned().collect());
        }
        if before.world != self.scene.world {
            result.world = Some(self.scene.world.clone());
        }
        result.viewport = viewport;
        result
    }
}

fn ordered(scene: &Scene) -> Vec<&Object> {
    let mut objects: Vec<_> = scene.objects.iter().collect();
    // Stable sort: later insertion draws above earlier insertion at equal z.
    objects.sort_by_key(|o| std::cmp::Reverse(o.z_index));
    objects
}
fn find<'a>(scene: &'a Scene, id: &str) -> Result<&'a Object> {
    scene
        .objects
        .iter()
        .find(|o| o.id == id)
        .ok_or_else(|| EngineError::MissingObject(id.into()))
}
fn find_mut<'a>(scene: &'a mut Scene, id: &str) -> Result<&'a mut Object> {
    scene
        .objects
        .iter_mut()
        .find(|o| o.id == id)
        .ok_or_else(|| EngineError::MissingObject(id.into()))
}
fn validate_scene(scene: &mut Scene) -> Result<()> {
    // v1 used larger indices in front. Preserve its visual stacking on import.
    if scene.version == 1 {
        let mut indices: Vec<_> = (0..scene.objects.len()).collect();
        indices.sort_by_key(|&i| scene.objects[i].z_index);
        for (rank, index) in indices.into_iter().rev().enumerate() {
            scene.objects[index].z_index =
                i32::try_from(rank).map_err(|_| EngineError::Invalid("too many layers"))?;
        }
        scene.version = 2;
    }
    if scene.version != 2 {
        return Err(EngineError::Invalid("unsupported scene version"));
    }
    scene.world.validate()?;
    let mut ids = HashSet::new();
    for o in &mut scene.objects {
        if !ids.insert(o.id.clone()) {
            return Err(EngineError::DuplicateId(o.id.clone()));
        }
        scene.world.constrain(o)?;
    }
    Ok(())
}

fn patched_object(
    object: &Object,
    world: &World,
    patch: ObjectPatch,
    options: OperationOptions,
) -> Result<Object> {
    if object.locked && patch.changes_transform() {
        return Err(EngineError::Locked(object.id.clone()));
    }
    let mut next = object.clone();
    patch.apply(&mut next);
    next.validate()?;
    if options.snap && (patch.x.is_some() || patch.y.is_some()) {
        let unsnapped = (next.x, next.y);
        world.snap_position(&mut next);
        if patch.x.is_none() {
            next.x = unsnapped.0;
        }
        if patch.y.is_none() {
            next.y = unsnapped.1;
        }
    }
    world.constrain(&mut next)?;
    Ok(next)
}
fn apply_patch(
    scene: &mut Scene,
    id: &str,
    patch: ObjectPatch,
    options: OperationOptions,
) -> Result<()> {
    let next = patched_object(find(scene, id)?, &scene.world, patch, options)?;
    *find_mut(scene, id)? = next;
    Ok(())
}

fn apply_command(
    scene: &mut Scene,
    selected: &mut Vec<String>,
    command: Command,
    options: OperationOptions,
) -> Result<()> {
    match command {
        Command::Add { mut object } => {
            if scene.objects.iter().any(|o| o.id == object.id) {
                return Err(EngineError::DuplicateId(object.id));
            }
            object.validate()?;
            if options.snap {
                scene.world.snap_position(&mut object);
            }
            scene.world.constrain(&mut object)?;
            scene.objects.push(object);
        }
        Command::Remove { id } => {
            find(scene, &id)?;
            scene.objects.retain(|o| o.id != id);
        }
        Command::Duplicate { id, new_id } => {
            let mut object = find(scene, &id)?.clone();
            object.id = new_id;
            apply_command(scene, selected, Command::Add { object }, options)?;
        }
        Command::Clear => scene.objects.clear(),
        Command::UpdateObject { id, patch } => apply_patch(scene, &id, patch, options)?,
        Command::MoveTo { id, position } => apply_patch(
            scene,
            &id,
            ObjectPatch {
                x: Some(position.x),
                y: Some(position.y),
                ..Default::default()
            },
            options,
        )?,
        Command::Translate { id, delta } => {
            let o = find(scene, &id)?;
            let patch = ObjectPatch {
                x: Some(o.x + delta.x),
                y: Some(o.y + delta.y),
                ..Default::default()
            };
            apply_patch(scene, &id, patch, options)?;
        }
        Command::RotateTo { id, rotation } => apply_patch(
            scene,
            &id,
            ObjectPatch {
                rotation: Some(rotation),
                ..Default::default()
            },
            options,
        )?,
        Command::RotateBy { id, delta } => {
            let rotation = find(scene, &id)?.rotation + delta;
            apply_patch(
                scene,
                &id,
                ObjectPatch {
                    rotation: Some(rotation),
                    ..Default::default()
                },
                options,
            )?;
        }
        Command::Resize { id, size } => apply_patch(
            scene,
            &id,
            ObjectPatch {
                width: Some(size.width),
                height: Some(size.height),
                ..Default::default()
            },
            options,
        )?,
        Command::Layer { id, operation } => reorder(scene, &id, operation)?,
        Command::Align { alignment } => align(scene, selected, alignment)?,
        Command::Distribute { distribution } => distribute(scene, selected, distribution)?,
        Command::SetWorld { world } => {
            world.validate()?;
            scene.world = world;
            for object in &mut scene.objects {
                scene.world.constrain(object)?;
            }
        }
        Command::RemoveMany { ids } => scene.objects.retain(|o| !ids.contains(&o.id)),
        Command::Select {
            ids,
            mode,
            expand_groups,
        } => select_ids(scene, selected, &ids, mode, expand_groups),
        Command::SelectIntersecting { rect, additive } => {
            if ![
                rect.x,
                rect.y,
                rect.width,
                rect.height,
                rect.right(),
                rect.bottom(),
            ]
            .iter()
            .all(|v| v.is_finite())
                || rect.width < 0.0
                || rect.height < 0.0
            {
                return Err(EngineError::Invalid("invalid selection rectangle"));
            }
            let ids: Vec<_> = scene
                .objects
                .iter()
                .filter(|o| o.visible && o.intersects(rect))
                .map(|o| o.id.clone())
                .collect();
            select_ids(
                scene,
                selected,
                &ids,
                if additive {
                    SelectionMode::Add
                } else {
                    SelectionMode::Replace
                },
                true,
            );
        }
        Command::Group { ids, group_id } => {
            if group_id.trim().is_empty() {
                return Err(EngineError::Invalid("group ID cannot be empty"));
            }
            let matching: Vec<_> = scene
                .objects
                .iter()
                .filter(|o| !o.locked && ids.contains(&o.id))
                .collect();
            if matching.len() < 2 {
                return Err(EngineError::Invalid(
                    "Grouping requires two unlocked objects",
                ));
            }
            let groups: HashSet<_> = matching.iter().filter_map(|o| o.group_id.clone()).collect();
            for o in &mut scene.objects {
                if !o.locked
                    && (ids.contains(&o.id)
                        || o.group_id.as_ref().is_some_and(|id| groups.contains(id)))
                {
                    o.group_id = Some(group_id.clone());
                }
            }
        }
        Command::Ungroup { group_id } => {
            for o in &mut scene.objects {
                if o.group_id.as_deref() == Some(&group_id) {
                    o.group_id = None;
                }
            }
        }
        Command::AlignIds { ids, alignment } => align(scene, &ids, alignment)?,
        Command::DistributeIds { ids, distribution } => distribute(scene, &ids, distribution)?,
    }
    Ok(())
}

fn retain_selection(scene: &Scene, selected: &mut Vec<String>) {
    let eligible: HashSet<_> = scene
        .objects
        .iter()
        .filter(|o| o.visible && !o.locked)
        .map(|o| o.id.as_str())
        .collect();
    selected.retain(|id| eligible.contains(id.as_str()));
}

fn select_ids(
    scene: &Scene,
    selected: &mut Vec<String>,
    ids: &[String],
    mode: SelectionMode,
    expand: bool,
) {
    let groups: HashSet<_> = scene
        .objects
        .iter()
        .filter(|o| o.visible && !o.locked && ids.contains(&o.id))
        .filter_map(|o| o.group_id.as_ref())
        .collect();
    if mode == SelectionMode::Replace {
        selected.clear();
    }
    for o in &scene.objects {
        if !o.visible
            || o.locked
            || !(ids.contains(&o.id)
                || (expand && o.group_id.as_ref().is_some_and(|g| groups.contains(g))))
        {
            continue;
        }
        match (mode, selected.iter().position(|id| id == &o.id)) {
            (SelectionMode::Remove | SelectionMode::Toggle, Some(i)) => {
                selected.remove(i);
            }
            (SelectionMode::Remove, None) | (_, Some(_)) => {}
            (_, None) => selected.push(o.id.clone()),
        }
    }
}

fn snap_axis(
    group: Rect,
    stationary: &[Rect],
    axis: Axis,
    delta: f64,
    grid: f64,
    threshold: f64,
) -> (f64, f64) {
    let features = |r: Rect| match axis {
        Axis::X => [r.x, r.center().x, r.right()],
        Axis::Y => [r.y, r.center().y, r.bottom()],
    };
    let moving = features(group);
    let mut position = js_round((moving[0] + delta) / grid) * grid;
    let mut result = position - moving[0];
    let mut best = threshold;
    for rect in stationary {
        for value in features(*rect) {
            for feature in moving {
                let distance = (value - feature - delta).abs();
                if distance < best {
                    best = distance;
                    result = value - feature;
                    position = value;
                }
            }
        }
    }
    (result, position)
}

fn reorder(scene: &mut Scene, id: &str, operation: LayerOperation) -> Result<()> {
    let mut order: Vec<_> = ordered(scene).into_iter().map(|o| o.id.clone()).collect();
    let index = order
        .iter()
        .position(|o| o == id)
        .ok_or_else(|| EngineError::MissingObject(id.into()))?;
    let target = match operation {
        LayerOperation::BringToFront => order.len() - 1,
        LayerOperation::SendToBack => 0,
        LayerOperation::BringForward => (index + 1).min(order.len() - 1),
        LayerOperation::SendBackward => index.saturating_sub(1),
    };
    let id = order.remove(index);
    order.insert(target, id);
    // Re-rank on explicit reorder. No overflow at i32 extremes and equal-z ties are unambiguous.
    let ranks: HashMap<_, _> = order
        .into_iter()
        .rev()
        .enumerate()
        .map(|(i, id)| (id, i))
        .collect();
    for o in &mut scene.objects {
        o.z_index =
            i32::try_from(ranks[&o.id]).map_err(|_| EngineError::Invalid("too many layers"))?;
    }
    Ok(())
}

fn selected_objects(scene: &Scene, ids: &[String]) -> Vec<(String, Rect)> {
    scene
        .objects
        .iter()
        .filter(|o| o.visible && !o.locked && ids.contains(&o.id))
        .map(|o| (o.id.clone(), o.aabb()))
        .collect()
}
fn align(scene: &mut Scene, ids: &[String], alignment: Alignment) -> Result<()> {
    let objects = selected_objects(scene, ids);
    if objects.len() < 2 {
        return Ok(());
    }
    let group = objects
        .iter()
        .map(|(_, r)| *r)
        .reduce(Rect::union)
        .expect("nonempty selection");
    for (id, r) in objects {
        let o = find_mut(scene, &id)?;
        match alignment {
            Alignment::Left => o.x += group.x - r.x,
            Alignment::Right => o.x += group.right() - r.right(),
            Alignment::Top => o.y += group.y - r.y,
            Alignment::Bottom => o.y += group.bottom() - r.bottom(),
            Alignment::CenterX => o.x += group.center().x - r.center().x,
            Alignment::CenterY => o.y += group.center().y - r.center().y,
        }
    }
    Ok(())
}
fn distribute(scene: &mut Scene, ids: &[String], distribution: Distribution) -> Result<()> {
    let mut objects = selected_objects(scene, ids);
    if objects.len() < 3 {
        return Ok(());
    }
    let horizontal = distribution == Distribution::Horizontal;
    let start = |r: Rect| if horizontal { r.x } else { r.y };
    let size = |r: Rect| if horizontal { r.width } else { r.height };
    objects.sort_by(|(a_id, a), (b_id, b)| {
        start(*a).total_cmp(&start(*b)).then_with(|| a_id.cmp(b_id))
    });
    let group = objects
        .iter()
        .map(|(_, r)| *r)
        .reduce(Rect::union)
        .expect("nonempty selection");
    let total: f64 = objects.iter().map(|(_, r)| size(*r)).sum();
    let gap = (size(group) - total) / (objects.len() - 1) as f64;
    let mut cursor = start(group);
    for (id, r) in objects {
        let o = find_mut(scene, &id)?;
        if horizontal {
            o.x += cursor - start(r);
        } else {
            o.y += cursor - start(r);
        }
        cursor += size(r) + gap;
    }
    Ok(())
}
