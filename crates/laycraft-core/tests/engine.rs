use laycraft_core::*;
use serde_json::json;

fn object(id: &str, x: f64, y: f64) -> Object {
    Object {
        id: id.into(),
        x,
        y,
        width: 40.0,
        height: 20.0,
        rotation: 0.0,
        z_index: 0,
        locked: false,
        visible: true,
        group_id: None,
    }
}
fn engine(objects: Vec<Object>) -> Engine {
    Engine::new(World::default(), objects, Viewport::default()).unwrap()
}
fn fixed(grid: Grid) -> World {
    World::Fixed {
        width: 200.0,
        height: 100.0,
        origin: Origin::TopLeft,
        bounds: Bounds::Restrict,
        grid,
    }
}
fn options() -> OperationOptions {
    OperationOptions::default()
}
fn transient() -> OperationOptions {
    OperationOptions {
        snap: false,
        record_history: false,
    }
}
fn close(a: f64, b: f64) {
    assert!((a - b).abs() < 1e-8, "{a} != {b}");
}
fn point_close(a: Point, b: Point) {
    close(a.x, b.x);
    close(a.y, b.y);
}

#[test]
fn object_local_world_roundtrip_and_hit_test() {
    let mut o = object("a", 10.0, 10.0);
    o.rotation = 90.0;
    let local = Point::new(5.0, 10.0);
    point_close(o.world_to_local(o.local_to_world(local)), local);
    assert!(o.contains(Point::new(30.0, 2.0)));
    assert!(!o.contains(Point::new(11.0, 11.0))); // inside unrotated bounds only
    point_close(o.center(), Point::new(30.0, 20.0));
}

#[test]
fn z_order_ties_visibility_and_explicit_reorder() {
    let mut e = engine(vec![object("a", 0.0, 0.0), object("b", 0.0, 0.0)]);
    let p = Point::new(5.0, 5.0);
    assert_eq!(e.hit_test(p).unwrap().id, "b");
    assert_eq!(e.hit_test_all(p).len(), 2);
    let change = e
        .layer("a", LayerOperation::BringToFront, options())
        .unwrap();
    assert_eq!(change.render_order.unwrap(), vec!["b", "a"]);
    assert_eq!(e.hit_test(p).unwrap().id, "a");
    e.set_visible("a", false, options()).unwrap();
    assert_eq!(e.hit_test(p).unwrap().id, "b");
    e.undo().unwrap();
    e.undo().unwrap();
    assert_eq!(e.hit_test(p).unwrap().id, "b");
}

#[test]
fn reorder_handles_extreme_z_indices() {
    let mut a = object("a", 0.0, 0.0);
    a.z_index = i32::MIN;
    let mut b = object("b", 0.0, 0.0);
    b.z_index = i32::MAX;
    let mut e = engine(vec![a, b]);
    e.layer("a", LayerOperation::BringForward, options())
        .unwrap();
    assert_eq!(e.render_order().last().unwrap().id, "a");
}

#[test]
fn rotated_bounds_clamp_and_invalid_geometry_are_atomic() {
    let mut e = Engine::new(
        fixed(Grid::default()),
        vec![object("a", 0.0, 0.0)],
        Viewport::default(),
    )
    .unwrap();
    e.rotate_to("a", 90.0, options()).unwrap();
    let o = e.get_object("a").unwrap();
    close(o.aabb().y, 0.0);
    e.move_to("a", Point::new(500.0, 500.0), options()).unwrap();
    let o = e.get_object("a").unwrap();
    close(o.aabb().right(), 200.0);
    close(o.aabb().bottom(), 100.0);
    let before = e.scene().clone();
    assert!(e
        .resize(
            "a",
            Size {
                width: 1000.0,
                height: 20.0
            },
            options()
        )
        .is_err());
    assert_eq!(e.scene(), &before);
    assert!(e.rotate_to("a", f64::NAN, transient()).is_err());
    assert_eq!(e.scene(), &before);
}

#[test]
fn fixed_center_origin_and_free_bounds() {
    let world = World::Fixed {
        width: 200.0,
        height: 100.0,
        origin: Origin::Center,
        bounds: Bounds::Restrict,
        grid: Grid::default(),
    };
    let mut e = Engine::new(
        world,
        vec![object("a", -500.0, -500.0)],
        Viewport::default(),
    )
    .unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (-100.0, -50.0));
    e.set_world(
        World::Fixed {
            width: 200.0,
            height: 100.0,
            origin: Origin::Center,
            bounds: Bounds::Free,
            grid: Grid::default(),
        },
        options(),
    )
    .unwrap();
    e.move_to("a", Point::new(-500.0, -500.0), options())
        .unwrap();
    assert_eq!(e.objects()[0].x, -500.0);
}

#[test]
fn grid_snap_and_external_override() {
    let mut e = Engine::new(
        fixed(Grid {
            enabled: true,
            snap: true,
            size: 16.0,
        }),
        vec![object("a", 0.0, 0.0)],
        Viewport::default(),
    )
    .unwrap();
    e.move_to("a", Point::new(23.0, 29.0), options()).unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (16.0, 32.0));
    let change = e
        .update_object(
            "a",
            ObjectPatch {
                x: Some(23.0),
                y: Some(29.0),
                ..Default::default()
            },
            transient(),
        )
        .unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (23.0, 29.0));
    assert_eq!(change.updated.len(), 1);
    assert!(change.render_order.is_none());
    e.undo().unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (0.0, 0.0));
}

#[test]
fn history_preserves_unrelated_nonrecorded_updates() {
    let mut e = engine(vec![object("a", 0.0, 0.0), object("b", 0.0, 0.0)]);
    e.move_to("a", Point::new(20.0, 0.0), options()).unwrap();
    e.update_object(
        "a",
        ObjectPatch {
            rotation: Some(25.0),
            ..Default::default()
        },
        transient(),
    )
    .unwrap();
    e.update_object(
        "b",
        ObjectPatch {
            x: Some(30.0),
            ..Default::default()
        },
        transient(),
    )
    .unwrap();
    e.undo().unwrap();
    assert_eq!(e.get_object("a").unwrap().x, 0.0);
    assert_eq!(e.get_object("a").unwrap().rotation, 25.0);
    assert_eq!(e.get_object("b").unwrap().x, 30.0);
    e.redo().unwrap();
    assert_eq!(e.get_object("a").unwrap().x, 20.0);
}

#[test]
fn duplicate_remove_clear_and_history_restore_order() {
    let mut e = engine(vec![object("a", 0.0, 0.0), object("b", 0.0, 0.0)]);
    let change = e.duplicate("a", "c", options()).unwrap();
    assert_eq!(change.added[0].id, "c");
    e.remove("b", options()).unwrap();
    e.undo().unwrap();
    assert_eq!(
        e.render_order()
            .iter()
            .map(|o| o.id.as_str())
            .collect::<Vec<_>>(),
        vec!["a", "b", "c"]
    );
    e.clear(options()).unwrap();
    assert!(e.objects().is_empty());
    e.undo().unwrap();
    assert_eq!(e.objects().len(), 3);
    assert!(e.duplicate("a", "c", options()).is_err());
}

#[test]
fn batch_is_atomic_and_one_history_entry() {
    let mut e = engine(vec![object("a", 0.0, 0.0)]);
    let cmd = |id: &str| Command::MoveTo {
        id: id.into(),
        position: Point::new(17.0, 30.0),
    };
    assert!(e.batch([cmd("a"), cmd("missing")], options()).is_err());
    assert_eq!(e.objects()[0].x, 0.0);
    assert!(!e.can_undo());
    e.batch(
        [
            cmd("a"),
            Command::RotateTo {
                id: "a".into(),
                rotation: 45.0,
            },
        ],
        options(),
    )
    .unwrap();
    e.undo().unwrap();
    assert_eq!(e.objects()[0].rotation, 0.0);
    assert!(!e.can_undo());
    e.redo().unwrap();
    assert_eq!(e.objects()[0].x, 17.0);
}

#[test]
fn selection_and_locking() {
    let mut e = engine(vec![object("a", 0.0, 0.0), object("b", 100.0, 0.0)]);
    e.select_rect(Rect {
        x: -1.0,
        y: -1.0,
        width: 50.0,
        height: 30.0,
    })
    .unwrap();
    assert_eq!(e.selected_ids(), &["a"]);
    e.set_locked("a", true, options()).unwrap();
    assert!(e.selected_ids().is_empty());
    assert!(e.select("a").is_err());
    assert!(e.move_to("a", Point::new(2.0, 3.0), options()).is_err());
    assert!(e.begin_drag("a", Point::new(0.0, 0.0), options()).is_err());
    e.select_all().unwrap();
    assert_eq!(e.selected_ids(), &["b"]);
}

#[test]
fn drag_is_relative_to_initial_position_and_undo_is_one_entry() {
    let mut e = engine(vec![object("a", 0.0, 0.0)]);
    e.begin_drag("a", Point::new(2.0, 3.0), options()).unwrap();
    e.update_gesture(Point::new(12.0, 13.0), None).unwrap();
    e.update_gesture(Point::new(22.0, 33.0), None).unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (20.0, 30.0));
    assert!(!e.can_undo());
    assert!(e.undo().is_err());
    e.end_gesture().unwrap();
    e.undo().unwrap();
    assert_eq!(e.objects()[0].x, 0.0);
    assert!(!e.can_undo());
}

#[test]
fn multi_drag_preserves_relative_positions_at_boundary_and_can_cancel() {
    let mut e = Engine::new(
        fixed(Grid::default()),
        vec![object("a", 0.0, 0.0), object("b", 80.0, 0.0)],
        Viewport::default(),
    )
    .unwrap();
    e.select_all().unwrap();
    e.begin_drag("a", Point::new(0.0, 0.0), options()).unwrap();
    e.update_gesture(Point::new(200.0, 0.0), None).unwrap();
    assert_eq!(e.get_object("a").unwrap().x, 80.0);
    assert_eq!(e.get_object("b").unwrap().x, 160.0);
    e.cancel_gesture().unwrap();
    assert_eq!(e.get_object("a").unwrap().x, 0.0);
    assert!(!e.can_undo());
}

#[test]
fn rotation_pivot_snap_and_branch_cut() {
    let mut e = engine(vec![object("a", 0.0, 0.0)]);
    let center = e.objects()[0].center();
    let p = |degrees: f64| {
        let v = rotate_vector(Point::new(100.0, 0.0), degrees);
        Point::new(center.x + v.x, center.y + v.y)
    };
    e.begin_rotate("a", p(170.0), options()).unwrap();
    e.update_gesture(p(-170.0), None).unwrap();
    close(e.objects()[0].rotation, 20.0);
    e.update_gesture(p(-151.0), Some(15.0)).unwrap();
    close(e.objects()[0].rotation, 45.0);
    point_close(e.objects()[0].center(), center);
    e.end_gesture().unwrap();
    e.undo().unwrap();
    close(e.objects()[0].rotation, 0.0);
}

#[test]
fn rotated_resize_keeps_opposite_corner_and_aspect_ratio() {
    let mut o = object("a", 20.0, 20.0);
    o.rotation = 45.0;
    let anchor = o.local_to_world(Point::new(0.0, 0.0));
    let handle = o.local_to_world(Point::new(o.width, o.height));
    let mut e = engine(vec![o]);
    let d = rotate_vector(Point::new(20.0, 10.0), 45.0);
    e.begin_resize("a", ResizeHandle::Se, handle, true, options())
        .unwrap();
    e.update_gesture(Point::new(handle.x + d.x, handle.y + d.y), None)
        .unwrap();
    let o = &e.objects()[0];
    close(o.width, 60.0);
    close(o.height, 30.0);
    point_close(o.local_to_world(Point::new(0.0, 0.0)), anchor);
}

#[test]
fn viewport_roundtrip_cursor_zoom_and_fit() {
    let mut e = Engine::new(fixed(Grid::default()), vec![], Viewport::default()).unwrap();
    let anchor = Point::new(31.0, 78.0);
    let world = e.viewport().screen_to_world(anchor);
    e.set_zoom(2.0, Some(anchor)).unwrap();
    point_close(e.viewport().world_to_screen(world), anchor);
    e.pan_by(Point::new(12.0, 5.0)).unwrap();
    let p = Point::new(20.0, 10.0);
    point_close(
        e.viewport()
            .screen_to_world(e.viewport().world_to_screen(p)),
        p,
    );
    e.fit().unwrap();
    point_close(
        e.viewport().world_to_screen(Point::new(100.0, 50.0)),
        Point::new(480.0, 270.0),
    );
    assert!(!e.can_undo());
    assert!(e.set_zoom(f64::NAN, None).is_err());
}

#[test]
fn alignment_and_distribution_use_rotated_bounds() {
    let mut a = object("a", 0.0, 0.0);
    a.rotation = 90.0;
    let mut e = engine(vec![a, object("b", 70.0, 20.0), object("c", 180.0, 50.0)]);
    e.select_all().unwrap();
    e.align(Alignment::Top, options()).unwrap();
    let r: Vec<_> = e.objects().iter().map(Object::aabb).collect();
    close(r[0].y, r[1].y);
    close(r[0].y, r[2].y);
    e.distribute(Distribution::Horizontal, options()).unwrap();
    let r: Vec<_> = e.objects().iter().map(Object::aabb).collect();
    close(r[1].x - r[0].right(), r[2].x - r[1].right());
}

#[test]
fn json_contract_and_invalid_import() {
    let mut e = engine(vec![object("a", 0.0, 0.0)]);
    let serialized = e.export_json().unwrap();
    let v: serde_json::Value = serde_json::from_str(&serialized).unwrap();
    assert_eq!(v["version"], 2);
    assert_eq!(v["objects"][0]["zIndex"], 0);
    assert!(v["objects"][0].get("data").is_none());
    let cmd: Command =
        serde_json::from_value(json!({"type":"updateObject","id":"a","patch":{"zIndex":2}}))
            .unwrap();
    e.execute(cmd, options()).unwrap();
    assert_eq!(e.objects()[0].z_index, 2);
    let before = e.scene().clone();
    assert!(e
        .import_json(r#"{"version":3,"world":{"mode":"infinite"},"objects":[]}"#)
        .is_err());
    assert_eq!(e.scene(), &before);
    e.import_json(&serialized).unwrap();
    assert_eq!(e.objects()[0].z_index, 0);
    assert!(!e.can_undo());
}

#[test]
fn malformed_and_duplicate_inputs_are_rejected() {
    let mut o = object("a", 0.0, 0.0);
    o.width = 0.0;
    assert!(Engine::new(World::default(), vec![o], Viewport::default()).is_err());
    assert!(Engine::new(
        World::default(),
        vec![object("a", 0.0, 0.0), object("a", 1.0, 1.0)],
        Viewport::default()
    )
    .is_err());
    let mut e = engine(vec![object("a", 0.0, 0.0)]);
    assert!(e.add(object("a", 1.0, 1.0), options()).is_err());
    assert!(e.select_multiple(&["a".into(), "missing".into()]).is_err());
    assert!(e.selected_ids().is_empty());
}

#[test]
fn history_limit_and_redo_invalidation() {
    let mut e = Engine::with_history_limit(
        World::default(),
        vec![object("a", 0.0, 0.0)],
        Viewport::default(),
        1,
    )
    .unwrap();
    e.move_to("a", Point::new(1.0, 0.0), options()).unwrap();
    e.move_to("a", Point::new(2.0, 0.0), options()).unwrap();
    e.undo().unwrap();
    assert_eq!(e.objects()[0].x, 1.0);
    assert!(!e.can_undo());
    assert!(e.can_redo());
    e.move_to("a", Point::new(3.0, 0.0), options()).unwrap();
    assert!(!e.can_redo());
}

#[test]
fn flat_groups_expand_selection_and_are_undoable() {
    let mut e = engine(vec![
        object("a", 0.0, 0.0),
        object("b", 80.0, 0.0),
        object("c", 160.0, 0.0),
    ]);
    e.execute(
        Command::Group {
            ids: vec!["a".into(), "b".into()],
            group_id: "g".into(),
        },
        options(),
    )
    .unwrap();
    e.execute(
        Command::Select {
            ids: vec!["a".into()],
            mode: SelectionMode::Replace,
            expand_groups: true,
        },
        options(),
    )
    .unwrap();
    assert_eq!(e.selected_ids(), &["a", "b"]);
    e.begin_drag("a", Point::new(0.0, 0.0), options()).unwrap();
    e.update_gesture(Point::new(20.0, 30.0), None).unwrap();
    e.end_gesture().unwrap();
    assert_eq!(e.objects()[1].x, 100.0);
    e.undo().unwrap();
    e.undo().unwrap();
    assert!(e.objects().iter().all(|o| o.group_id.is_none()));
    e.redo().unwrap();
    assert_eq!(e.objects()[0].group_id.as_deref(), Some("g"));
    e.execute(
        Command::Ungroup {
            group_id: "g".into(),
        },
        options(),
    )
    .unwrap();
    e.undo().unwrap();
    assert_eq!(e.objects()[1].group_id.as_deref(), Some("g"));
}

#[test]
fn selection_and_geometry_batch_roll_back_together() {
    let mut e = engine(vec![object("a", 0.0, 0.0), object("b", 80.0, 0.0)]);
    let select = Command::Select {
        ids: vec!["a".into()],
        mode: SelectionMode::Replace,
        expand_groups: false,
    };
    let invalid = Command::MoveTo {
        id: "missing".into(),
        position: Point::new(0.0, 0.0),
    };
    assert!(e.batch([select.clone(), invalid], options()).is_err());
    assert!(e.selected_ids().is_empty());
    e.batch(
        [
            select,
            Command::Translate {
                id: "a".into(),
                delta: Point::new(5.0, 10.0),
            },
        ],
        options(),
    )
    .unwrap();
    assert_eq!(e.selected_ids(), &["a"]);
    assert_eq!(e.objects()[0].x, 5.0);
    assert!(e.can_undo());
}

#[test]
fn marquee_intersects_rotated_rectangle_not_just_aabb() {
    let mut o = object("a", 0.0, 0.0);
    o.rotation = 45.0;
    let mut e = engine(vec![o]);
    let rect = Rect {
        x: 19.0,
        y: 9.0,
        width: 2.0,
        height: 2.0,
    };
    e.execute(
        Command::SelectIntersecting {
            rect,
            additive: false,
        },
        options(),
    )
    .unwrap();
    assert_eq!(e.selected_ids(), &["a"]);
    let rect = Rect {
        x: -1.0,
        y: -10.0,
        width: 1.0,
        height: 1.0,
    };
    e.execute(
        Command::SelectIntersecting {
            rect,
            additive: false,
        },
        options(),
    )
    .unwrap();
    assert!(e.selected_ids().is_empty());
}

#[test]
fn snap_guides_and_axis_lock_are_dynamic_and_clear_on_end() {
    let world = World::Infinite {
        origin: Origin::TopLeft,
        grid: Grid {
            enabled: true,
            snap: true,
            size: 16.0,
        },
    };
    let mut e = Engine::new(
        world,
        vec![object("a", 0.0, 0.0), object("b", 100.0, 100.0)],
        Viewport::default(),
    )
    .unwrap();
    e.begin_drag("a", Point::new(0.0, 0.0), options()).unwrap();
    let change = e
        .update_gesture_with_modifiers(
            Point::new(59.0, 20.0),
            GestureModifiers {
                axis_lock: true,
                ..Default::default()
            },
        )
        .unwrap();
    close(e.objects()[0].x, 60.0);
    close(e.objects()[0].y, 0.0);
    assert_eq!(
        change.guides,
        vec![Guide {
            axis: Axis::X,
            position: 100.0
        }]
    );
    e.update_gesture_with_modifiers(
        Point::new(59.0, 20.0),
        GestureModifiers {
            snap: Some(false),
            ..Default::default()
        },
    )
    .unwrap();
    close(e.objects()[0].x, 59.0);
    close(e.objects()[0].y, 20.0);
    assert!(e.guides().is_empty());
    e.end_gesture().unwrap();
    assert!(e.guides().is_empty());
}

#[test]
fn viewport_fit_padding_and_negative_grid_rounding() {
    let mut e = Engine::new(
        fixed(Grid::default()),
        vec![],
        Viewport {
            width: 400.0,
            height: 200.0,
            ..Default::default()
        },
    )
    .unwrap();
    e.fit_with_padding(20.0).unwrap();
    close(e.viewport().zoom, 1.6);
    let world = World::Infinite {
        origin: Origin::TopLeft,
        grid: Grid {
            enabled: true,
            snap: true,
            size: 16.0,
        },
    };
    let mut e = Engine::new(world, vec![object("a", 0.0, 0.0)], Viewport::default()).unwrap();
    e.move_to("a", Point::new(-8.0, -24.0), options()).unwrap();
    assert_eq!((e.objects()[0].x, e.objects()[0].y), (0.0, -16.0));
}

#[test]
fn group_patch_distinguishes_absent_null_and_group_id() {
    let empty: ObjectPatch = serde_json::from_str("{}").unwrap();
    let clear: ObjectPatch = serde_json::from_str(r#"{"groupId":null}"#).unwrap();
    let set: ObjectPatch = serde_json::from_str(r#"{"groupId":"g"}"#).unwrap();
    assert_eq!(empty.group_id, None);
    assert_eq!(clear.group_id, Some(None));
    assert_eq!(set.group_id, Some(Some("g".into())));
}

#[test]
fn layer_ranks_decrease_toward_front_and_legacy_scenes_migrate() {
    let mut a = object("a", 0.0, 0.0);
    a.z_index = 20;
    let mut b = object("b", 0.0, 0.0);
    b.z_index = 10;
    let mut c = object("c", 0.0, 0.0);
    c.z_index = -10;
    let mut e = engine(vec![a, b, c]);
    assert_eq!(e.hit_test(Point::new(5.0, 5.0)).unwrap().id, "c");
    e.layer("b", LayerOperation::BringForward, options())
        .unwrap();
    assert_eq!(e.get_object("b").unwrap().z_index, 0);
    assert_eq!(e.get_object("c").unwrap().z_index, 1);
    assert_eq!(e.get_object("a").unwrap().z_index, 2);
    e.layer("b", LayerOperation::SendBackward, options())
        .unwrap();
    assert_eq!(e.get_object("b").unwrap().z_index, 1);
    let mut legacy = serde_json::to_value(e.scene()).unwrap();
    legacy["version"] = json!(1);
    e.import_json(&legacy.to_string()).unwrap();
    assert_eq!(e.scene().version, 2);
    assert_eq!(e.hit_test(Point::new(5.0, 5.0)).unwrap().id, "a");
}
