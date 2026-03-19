use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DesktopFrameSlotLease {
    pub slot_id: u32,
    pub generation: u64,
    pub len: usize,
    pub capacity: usize,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct DesktopFrameSlotDescriptor {
    pub slot_id: u32,
    pub generation: u64,
    pub len: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DesktopFrameSlotError {
    InvalidConfig,
    NoFreeSlots,
    PayloadTooLarge { requested: usize, capacity: usize },
    InvalidLease,
}

#[derive(Debug, Clone)]
pub struct DesktopFrameSlotPool {
    inner: Arc<Mutex<DesktopFrameSlotPoolState>>,
    slot_capacity: usize,
}

#[derive(Debug)]
struct DesktopFrameSlotPoolState {
    slots: Vec<DesktopFrameSlot>,
    free: VecDeque<usize>,
}

#[derive(Debug)]
struct DesktopFrameSlot {
    bytes: Vec<u8>,
    generation: u64,
    len: usize,
    leased: bool,
}

impl DesktopFrameSlotPool {
    pub fn new(slot_count: usize, slot_capacity: usize) -> Result<Self, DesktopFrameSlotError> {
        if slot_count == 0 || slot_capacity == 0 {
            return Err(DesktopFrameSlotError::InvalidConfig);
        }

        let mut slots = Vec::with_capacity(slot_count);
        let mut free = VecDeque::with_capacity(slot_count);
        for slot_id in 0..slot_count {
            slots.push(DesktopFrameSlot {
                bytes: vec![0_u8; slot_capacity],
                generation: 0,
                len: 0,
                leased: false,
            });
            free.push_back(slot_id);
        }

        Ok(Self {
            inner: Arc::new(Mutex::new(DesktopFrameSlotPoolState { slots, free })),
            slot_capacity,
        })
    }

    pub fn slot_capacity(&self) -> usize {
        self.slot_capacity
    }

    pub fn slot_count(&self) -> usize {
        self.inner
            .lock()
            .map(|guard| guard.slots.len())
            .unwrap_or_default()
    }

    pub fn available_slots(&self) -> usize {
        self.inner
            .lock()
            .map(|guard| guard.free.len())
            .unwrap_or_default()
    }

    pub fn try_write_with<F>(
        &self,
        required_len: usize,
        write: F,
    ) -> Result<DesktopFrameSlotLease, DesktopFrameSlotError>
    where
        F: FnOnce(&mut [u8]) -> usize,
    {
        if required_len > self.slot_capacity {
            return Err(DesktopFrameSlotError::PayloadTooLarge {
                requested: required_len,
                capacity: self.slot_capacity,
            });
        }

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| DesktopFrameSlotError::InvalidLease)?;
        let slot_index = guard
            .free
            .pop_front()
            .ok_or(DesktopFrameSlotError::NoFreeSlots)?;
        let slot = guard
            .slots
            .get_mut(slot_index)
            .ok_or(DesktopFrameSlotError::InvalidLease)?;
        slot.leased = true;
        let written = write(&mut slot.bytes[..required_len]);
        if written > required_len {
            slot.leased = false;
            guard.free.push_front(slot_index);
            return Err(DesktopFrameSlotError::PayloadTooLarge {
                requested: written,
                capacity: required_len,
            });
        }
        slot.generation = slot.generation.saturating_add(1);
        slot.len = written;
        Ok(DesktopFrameSlotLease {
            slot_id: slot_index as u32,
            generation: slot.generation,
            len: written,
            capacity: self.slot_capacity,
        })
    }

    pub fn with_slot_bytes<R, F>(
        &self,
        lease: DesktopFrameSlotLease,
        read: F,
    ) -> Result<R, DesktopFrameSlotError>
    where
        F: FnOnce(&[u8]) -> R,
    {
        let guard = self
            .inner
            .lock()
            .map_err(|_| DesktopFrameSlotError::InvalidLease)?;
        let slot = guard
            .slots
            .get(lease.slot_id as usize)
            .ok_or(DesktopFrameSlotError::InvalidLease)?;
        if !slot.leased || slot.generation != lease.generation || slot.len != lease.len {
            return Err(DesktopFrameSlotError::InvalidLease);
        }
        Ok(read(&slot.bytes[..slot.len]))
    }

    pub fn release(&self, lease: DesktopFrameSlotLease) -> Result<(), DesktopFrameSlotError> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| DesktopFrameSlotError::InvalidLease)?;
        let slot = guard
            .slots
            .get_mut(lease.slot_id as usize)
            .ok_or(DesktopFrameSlotError::InvalidLease)?;
        if !slot.leased || slot.generation != lease.generation || slot.len != lease.len {
            return Err(DesktopFrameSlotError::InvalidLease);
        }
        slot.leased = false;
        slot.len = 0;
        guard.free.push_back(lease.slot_id as usize);
        Ok(())
    }
}

impl DesktopFrameSlotLease {
    pub fn descriptor(self) -> DesktopFrameSlotDescriptor {
        DesktopFrameSlotDescriptor {
            slot_id: self.slot_id,
            generation: self.generation,
            len: self.len,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{DesktopFrameSlotDescriptor, DesktopFrameSlotError, DesktopFrameSlotPool};

    #[test]
    fn rejects_invalid_slot_pool_config() {
        assert_eq!(
            DesktopFrameSlotPool::new(0, 4096).unwrap_err(),
            DesktopFrameSlotError::InvalidConfig
        );
        assert_eq!(
            DesktopFrameSlotPool::new(2, 0).unwrap_err(),
            DesktopFrameSlotError::InvalidConfig
        );
    }

    #[test]
    fn writes_reads_and_releases_slot_contents() {
        let pool = DesktopFrameSlotPool::new(2, 32).unwrap();
        let lease = pool
            .try_write_with(5, |buffer| {
                buffer.copy_from_slice(b"hello");
                5
            })
            .unwrap();

        let bytes = pool
            .with_slot_bytes(lease, |buffer| buffer.to_vec())
            .unwrap();
        assert_eq!(bytes, b"hello");
        assert_eq!(pool.available_slots(), 1);

        pool.release(lease).unwrap();
        assert_eq!(pool.available_slots(), 2);
        assert_eq!(
            pool.with_slot_bytes(lease, |buffer| buffer.len())
                .unwrap_err(),
            DesktopFrameSlotError::InvalidLease
        );
    }

    #[test]
    fn reuses_slot_with_incremented_generation() {
        let pool = DesktopFrameSlotPool::new(1, 16).unwrap();
        let first = pool
            .try_write_with(3, |buffer| {
                buffer.copy_from_slice(b"one");
                3
            })
            .unwrap();
        pool.release(first).unwrap();

        let second = pool
            .try_write_with(3, |buffer| {
                buffer.copy_from_slice(b"two");
                3
            })
            .unwrap();

        assert_eq!(first.slot_id, second.slot_id);
        assert!(second.generation > first.generation);
        assert_eq!(
            pool.with_slot_bytes(first, |buffer| buffer.to_vec())
                .unwrap_err(),
            DesktopFrameSlotError::InvalidLease
        );
        assert_eq!(
            pool.with_slot_bytes(second, |buffer| buffer.to_vec())
                .unwrap(),
            b"two"
        );
    }

    #[test]
    fn enforces_capacity_and_free_slot_budget() {
        let pool = DesktopFrameSlotPool::new(1, 4).unwrap();
        assert_eq!(
            pool.try_write_with(8, |_| 0).unwrap_err(),
            DesktopFrameSlotError::PayloadTooLarge {
                requested: 8,
                capacity: 4,
            }
        );

        let lease = pool
            .try_write_with(4, |buffer| {
                buffer.copy_from_slice(&[1, 2, 3, 4]);
                4
            })
            .unwrap();
        assert_eq!(
            pool.try_write_with(1, |_| 1).unwrap_err(),
            DesktopFrameSlotError::NoFreeSlots
        );
        pool.release(lease).unwrap();
    }

    #[test]
    fn lease_descriptor_preserves_slot_identity_without_capacity() {
        let pool = DesktopFrameSlotPool::new(1, 16).unwrap();
        let lease = pool
            .try_write_with(3, |buffer| {
                buffer.copy_from_slice(b"abc");
                3
            })
            .unwrap();

        assert_eq!(
            lease.descriptor(),
            DesktopFrameSlotDescriptor {
                slot_id: lease.slot_id,
                generation: lease.generation,
                len: 3,
            }
        );

        pool.release(lease).unwrap();
    }
}
