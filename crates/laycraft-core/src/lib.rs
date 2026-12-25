//! Renderer- and content-independent 2D editing engine.
//!
//! Coordinates are World units, with X right, Y down and clockwise degrees.
//! Object positions refer to the unrotated top-left corner.
mod engine;
mod geometry;
mod history;
mod model;

pub use engine::*;
pub use geometry::*;
pub use model::*;
