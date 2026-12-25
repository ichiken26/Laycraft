use crate::{ObjectPatch, Scene};
use std::collections::{HashMap, VecDeque};

/// A bounded history. Applying a snapshot difference rather than replacing the
/// whole scene preserves unrelated non-recorded updates (e.g. external motion).
#[derive(Debug)]
pub(crate) struct Entry {
    pub before: Scene,
    pub after: Scene,
}
impl Entry {
    pub fn apply(&self, scene: &mut Scene, redo: bool) {
        let (from, to) = if redo {
            (&self.before, &self.after)
        } else {
            (&self.after, &self.before)
        };
        if from.world != to.world {
            scene.world = to.world.clone();
        }
        let source: HashMap<_, _> = from.objects.iter().map(|o| (o.id.as_str(), o)).collect();
        let target: HashMap<_, _> = to.objects.iter().map(|o| (o.id.as_str(), o)).collect();
        scene
            .objects
            .retain(|o| !source.contains_key(o.id.as_str()) || target.contains_key(o.id.as_str()));
        for (i, object) in to.objects.iter().enumerate() {
            if let Some(previous) = source.get(object.id.as_str()) {
                if let Some(current) = scene.objects.iter_mut().find(|o| o.id == object.id) {
                    ObjectPatch::between(previous, object).apply(current);
                }
            } else if !scene.objects.iter().any(|o| o.id == object.id) {
                // Restore insertion order relative to the surviving scene objects.
                let index = to.objects[i + 1..]
                    .iter()
                    .find_map(|next| scene.objects.iter().position(|o| o.id == next.id))
                    .unwrap_or(scene.objects.len());
                scene.objects.insert(index, object.clone());
            }
        }
    }
}

#[derive(Debug)]
pub(crate) struct History {
    undo: VecDeque<Entry>,
    redo: Vec<Entry>,
    limit: usize,
}
impl History {
    pub fn new(limit: usize) -> Self {
        Self {
            undo: VecDeque::new(),
            redo: Vec::new(),
            limit,
        }
    }
    pub fn record(&mut self, before: Scene, after: Scene) {
        if before == after || self.limit == 0 {
            return;
        }
        self.redo.clear();
        self.undo.push_back(Entry { before, after });
        if self.undo.len() > self.limit {
            self.undo.pop_front();
        }
    }
    pub fn can_undo(&self) -> bool {
        !self.undo.is_empty()
    }
    pub fn can_redo(&self) -> bool {
        !self.redo.is_empty()
    }
    pub fn peek(&self, redo: bool) -> Option<&Entry> {
        if redo {
            self.redo.last()
        } else {
            self.undo.back()
        }
    }
    pub fn advance(&mut self, redo: bool) {
        if redo {
            if let Some(entry) = self.redo.pop() {
                self.undo.push_back(entry);
            }
        } else if let Some(entry) = self.undo.pop_back() {
            self.redo.push(entry);
        }
    }
    pub fn clear(&mut self) {
        self.undo.clear();
        self.redo.clear();
    }
}
