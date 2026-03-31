use std::collections::VecDeque;

use bytes::Bytes;
use serde::{Deserialize, Serialize};

use crate::errors::{AppError, Result};

use super::{
    DesktopFrameRecordKindV2, DesktopFrameSlotDescriptor, DesktopFrameSlotLease,
    DesktopFrameSlotPool,
};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopFrameRingEntryDescriptor {
    pub sequence: u64,
    pub kind: DesktopFrameRecordKindV2,
    pub len: usize,
    pub slot: Option<DesktopFrameSlotDescriptor>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct DesktopFrameRingStats {
    pub queue_depth: u32,
    pub backlog: u32,
    pub dropped_frames: u64,
    pub latest_sequence: u64,
}

#[derive(Debug)]
pub struct DesktopFrameRingEntry {
    pub descriptor: DesktopFrameRingEntryDescriptor,
    pub data: DesktopFrameData,
}

#[derive(Debug)]
pub enum DesktopFrameData {
    Slot {
        pool: DesktopFrameSlotPool,
        lease: Option<DesktopFrameSlotLease>,
        descriptor: DesktopFrameSlotDescriptor,
    },
    Owned {
        bytes: Bytes,
    },
}

#[derive(Debug)]
pub struct DesktopFrameRing {
    entries: VecDeque<DesktopFrameRingEntry>,
    capacity: usize,
    dropped_frames: u64,
    next_sequence: u64,
    latest_sequence: u64,
}

impl DesktopFrameRing {
    pub fn new(capacity: usize) -> Self {
        Self {
            entries: VecDeque::with_capacity(capacity.max(1)),
            capacity: capacity.max(1),
            dropped_frames: 0,
            next_sequence: 0,
            latest_sequence: 0,
        }
    }

    pub fn push(
        &mut self,
        kind: DesktopFrameRecordKindV2,
        data: DesktopFrameData,
    ) -> DesktopFrameRingEntryDescriptor {
        match kind {
            DesktopFrameRecordKindV2::SurfaceReset => {
                self.drop_matching(|queued_kind| {
                    matches!(
                        queued_kind,
                        DesktopFrameRecordKindV2::SurfaceReset
                            | DesktopFrameRecordKindV2::FullFrame
                            | DesktopFrameRecordKindV2::FullFrameChunk
                            | DesktopFrameRecordKindV2::PatchBatch
                            | DesktopFrameRecordKindV2::FrameEnd
                    )
                });
            }
            DesktopFrameRecordKindV2::FullFrame => {
                self.drop_matching(|queued_kind| {
                    matches!(
                        queued_kind,
                        DesktopFrameRecordKindV2::FullFrame
                            | DesktopFrameRecordKindV2::FullFrameChunk
                            | DesktopFrameRecordKindV2::PatchBatch
                            | DesktopFrameRecordKindV2::FrameEnd
                    )
                });
            }
            DesktopFrameRecordKindV2::FrameEnd => {}
            DesktopFrameRecordKindV2::FullFrameChunk => {}
            DesktopFrameRecordKindV2::CursorShape => {
                self.drop_matching(|queued_kind| {
                    matches!(queued_kind, DesktopFrameRecordKindV2::CursorShape)
                });
            }
            DesktopFrameRecordKindV2::PatchBatch => {}
        }

        let descriptor = DesktopFrameRingEntryDescriptor {
            sequence: self.next_sequence.saturating_add(1),
            kind,
            len: data.len(),
            slot: data.slot_descriptor(),
        };
        self.next_sequence = descriptor.sequence;
        self.latest_sequence = descriptor.sequence;
        self.entries
            .push_back(DesktopFrameRingEntry { descriptor, data });
        while self.entries.len() > self.capacity {
            if !self.drop_one_for_budget() {
                break;
            }
        }
        descriptor
    }

    pub fn pop_front(&mut self) -> Option<DesktopFrameRingEntry> {
        self.entries.pop_front()
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }

    pub fn stats(&self) -> DesktopFrameRingStats {
        let queue_depth = self.entries.len() as u32;
        DesktopFrameRingStats {
            queue_depth,
            backlog: queue_depth,
            dropped_frames: self.dropped_frames,
            latest_sequence: self.latest_sequence,
        }
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    pub fn next_sequence_hint(&self) -> u64 {
        self.next_sequence.saturating_add(1)
    }

    pub fn has_pending_renderable(&self) -> bool {
        self.entries.iter().any(|entry| {
            matches!(
                    entry.descriptor.kind,
                    DesktopFrameRecordKindV2::SurfaceReset
                        | DesktopFrameRecordKindV2::FullFrame
                        | DesktopFrameRecordKindV2::FullFrameChunk
                        | DesktopFrameRecordKindV2::PatchBatch
                        | DesktopFrameRecordKindV2::FrameEnd
                )
            })
    }

    pub fn has_pending_priority_renderable(&self) -> bool {
        self.entries.iter().any(|entry| {
            matches!(
                entry.descriptor.kind,
                DesktopFrameRecordKindV2::SurfaceReset
                    | DesktopFrameRecordKindV2::FullFrame
                    | DesktopFrameRecordKindV2::FullFrameChunk
                    | DesktopFrameRecordKindV2::FrameEnd
            )
        })
    }

    pub fn clear_renderables(&mut self) {
        self.drop_matching(|queued_kind| {
            matches!(
                queued_kind,
                DesktopFrameRecordKindV2::SurfaceReset
                    | DesktopFrameRecordKindV2::FullFrame
                    | DesktopFrameRecordKindV2::FullFrameChunk
                    | DesktopFrameRecordKindV2::PatchBatch
                    | DesktopFrameRecordKindV2::FrameEnd
            )
        });
    }

    pub fn clear_patch_batches(&mut self) {
        self.drop_matching(|queued_kind| matches!(queued_kind, DesktopFrameRecordKindV2::PatchBatch));
    }

    pub fn record_drop(&mut self, count: u64) {
        self.dropped_frames = self.dropped_frames.saturating_add(count);
    }

    #[cfg(test)]
    pub fn descriptors(&self) -> Vec<DesktopFrameRingEntryDescriptor> {
        self.entries.iter().map(|entry| entry.descriptor).collect()
    }

    fn drop_matching<F>(&mut self, mut predicate: F)
    where
        F: FnMut(DesktopFrameRecordKindV2) -> bool,
    {
        let before = self.entries.len();
        self.entries
            .retain(|entry| !predicate(entry.descriptor.kind));
        self.dropped_frames += before.saturating_sub(self.entries.len()) as u64;
    }

    pub fn drop_one_for_budget(&mut self) -> bool {
        for kind in [
            DesktopFrameRecordKindV2::CursorShape,
            DesktopFrameRecordKindV2::PatchBatch,
            DesktopFrameRecordKindV2::SurfaceReset,
            DesktopFrameRecordKindV2::FrameEnd,
            DesktopFrameRecordKindV2::FullFrameChunk,
            DesktopFrameRecordKindV2::FullFrame,
        ] {
            if let Some(index) = self
                .entries
                .iter()
                .position(|entry| entry.descriptor.kind == kind)
            {
                let _ = self.entries.remove(index);
                self.dropped_frames += 1;
                return true;
            }
        }

        false
    }
}

impl DesktopFrameData {
    pub fn len(&self) -> usize {
        match self {
            Self::Slot { descriptor, .. } => descriptor.len,
            Self::Owned { bytes } => bytes.len(),
        }
    }

    pub fn slot_descriptor(&self) -> Option<DesktopFrameSlotDescriptor> {
        match self {
            Self::Slot { descriptor, .. } => Some(*descriptor),
            Self::Owned { .. } => None,
        }
    }

    pub fn into_bytes(mut self) -> Result<Bytes> {
        match &mut self {
            Self::Slot {
                pool,
                lease,
                descriptor,
            } => {
                let lease = lease.take().ok_or_else(|| {
                    AppError::Other("Desktop frame slot payload already released".to_string())
                })?;
                let bytes = pool
                    .with_slot_bytes(lease, Bytes::copy_from_slice)
                    .map_err(|error| {
                        AppError::Other(format!(
                            "Read desktop frame slot payload failed for slot {} gen {} len {}: {error:?}",
                            descriptor.slot_id,
                            descriptor.generation,
                            descriptor.len,
                        ))
                    });
                let _ = pool.release(lease);
                bytes
            }
            Self::Owned { bytes } => Ok(bytes.clone()),
        }
    }
}

impl Drop for DesktopFrameData {
    fn drop(&mut self) {
        if let Self::Slot { pool, lease, .. } = self {
            if let Some(lease) = lease.take() {
                let _ = pool.release(lease);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{DesktopFrameData, DesktopFrameRing};
    use crate::protocols::shared::desktop::{DesktopFrameRecordKindV2, DesktopFrameSlotPool};

    fn slot_frame(pool: &DesktopFrameSlotPool, bytes: &[u8]) -> DesktopFrameData {
        let lease = pool
            .try_write_with(bytes.len(), |buffer| {
                buffer[..bytes.len()].copy_from_slice(bytes);
                bytes.len()
            })
            .unwrap();
        DesktopFrameData::Slot {
            pool: pool.clone(),
            descriptor: lease.descriptor(),
            lease: Some(lease),
        }
    }

    #[test]
    fn full_frame_replaces_pending_full_frames_and_patches() {
        let pool = DesktopFrameSlotPool::new(4, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[1]),
        );
        ring.push(DesktopFrameRecordKindV2::FullFrame, slot_frame(&pool, &[2]));
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[3]),
        );

        ring.push(DesktopFrameRecordKindV2::FullFrame, slot_frame(&pool, &[4]));

        let queued_kinds = ring
            .descriptors()
            .into_iter()
            .map(|entry| entry.kind)
            .collect::<Vec<_>>();
        assert_eq!(queued_kinds, vec![DesktopFrameRecordKindV2::FullFrame]);
        assert_eq!(ring.stats().dropped_frames, 3);
    }

    #[test]
    fn cursor_shape_keeps_only_latest_pending_record() {
        let pool = DesktopFrameSlotPool::new(3, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, &[1]),
        );
        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, &[2]),
        );
        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, &[3]),
        );

        let queued = ring.descriptors();
        assert_eq!(queued.len(), 1);
        assert_eq!(queued[0].kind, DesktopFrameRecordKindV2::CursorShape);
        assert_eq!(ring.stats().dropped_frames, 2);
    }

    #[test]
    fn queue_budget_drops_oldest_replaceable_records_first() {
        let pool = DesktopFrameSlotPool::new(9, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::SurfaceReset,
            slot_frame(&pool, &[0]),
        );
        for index in 0..8 {
            ring.push(
                DesktopFrameRecordKindV2::PatchBatch,
                slot_frame(&pool, &[index as u8 + 1]),
            );
        }

        assert_eq!(ring.len(), 8);
        assert_eq!(
            ring.descriptors()[0].kind,
            DesktopFrameRecordKindV2::SurfaceReset
        );
        assert_eq!(ring.stats().dropped_frames, 1);
    }

    #[test]
    fn dropping_slot_backed_frame_releases_slot_budget() {
        let pool = DesktopFrameSlotPool::new(2, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, b"a"),
        );
        assert_eq!(pool.available_slots(), 1);

        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, b"b"),
        );

        assert_eq!(pool.available_slots(), 1);
    }

    #[test]
    fn descriptors_capture_sequence_and_slot_metadata() {
        let pool = DesktopFrameSlotPool::new(1, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        let descriptor = ring.push(
            DesktopFrameRecordKindV2::FullFrame,
            slot_frame(&pool, b"abcd"),
        );

        assert_eq!(descriptor.sequence, 1);
        assert_eq!(descriptor.kind, DesktopFrameRecordKindV2::FullFrame);
        assert_eq!(descriptor.len, 4);
        assert_eq!(descriptor.slot.map(|slot| slot.slot_id), Some(0));
    }

    #[test]
    fn pending_patch_is_dropped_when_renderable_is_already_queued() {
        let pool = DesktopFrameSlotPool::new(4, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[1]),
        );

        assert!(ring.has_pending_renderable());
        ring.record_drop(1);

        assert_eq!(ring.len(), 1);
        assert_eq!(ring.stats().dropped_frames, 1);
    }

    #[test]
    fn patch_batches_are_not_treated_as_priority_renderables() {
        let pool = DesktopFrameSlotPool::new(4, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[1]),
        );

        assert!(ring.has_pending_renderable());
        assert!(!ring.has_pending_priority_renderable());
    }

    #[test]
    fn clear_patch_batches_preserves_priority_records_and_cursor() {
        let pool = DesktopFrameSlotPool::new(8, 16).unwrap();
        let mut ring = DesktopFrameRing::new(8);
        ring.push(
            DesktopFrameRecordKindV2::CursorShape,
            slot_frame(&pool, &[1]),
        );
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[2]),
        );
        ring.push(
            DesktopFrameRecordKindV2::SurfaceReset,
            slot_frame(&pool, &[3]),
        );
        ring.push(
            DesktopFrameRecordKindV2::PatchBatch,
            slot_frame(&pool, &[4]),
        );

        ring.clear_patch_batches();

        let queued_kinds = ring
            .descriptors()
            .into_iter()
            .map(|entry| entry.kind)
            .collect::<Vec<_>>();
        assert_eq!(
            queued_kinds,
            vec![
                DesktopFrameRecordKindV2::CursorShape,
                DesktopFrameRecordKindV2::SurfaceReset,
            ]
        );
    }
}
