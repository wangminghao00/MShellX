use flate2::{Decompress, FlushDecompress, Status};

use crate::errors::{AppError, Result};

#[derive(Debug)]
pub struct ZrleDecoder {
    inner: Decompress,
}

#[derive(Debug)]
pub struct ZlibDecoder {
    inner: Decompress,
}

#[derive(Debug)]
pub struct TightDecoder {
    zlibs: [Decompress; 4],
}

impl TightDecoder {
    pub fn new() -> Self {
        Self {
            zlibs: [
                Decompress::new(true),
                Decompress::new(true),
                Decompress::new(true),
                Decompress::new(true),
            ],
        }
    }

    pub fn reset_stream(&mut self, stream_id: usize) {
        self.zlibs[stream_id] = Decompress::new(true);
    }

    pub fn decompress_into(
        &mut self,
        stream_id: usize,
        compressed: &[u8],
        expected_size: usize,
    ) -> Result<Vec<u8>> {
        let mut output = Vec::with_capacity(expected_size);
        let mut offset = 0usize;

        while output.len() < expected_size {
            let before_in = self.zlibs[stream_id].total_in();
            let before_out = self.zlibs[stream_id].total_out();
            let remaining = expected_size - output.len();
            let mut buffer = vec![0_u8; remaining.min(8192)];
            let status = self.zlibs[stream_id]
                .decompress(
                    if offset < compressed.len() {
                        &compressed[offset..]
                    } else {
                        &[]
                    },
                    &mut buffer,
                    FlushDecompress::Sync,
                )
                .map_err(|error| {
                    AppError::Other(format!("Decode VNC Tight zlib stream failed: {error}"))
                })?;
            let consumed = (self.zlibs[stream_id].total_in() - before_in) as usize;
            let produced = (self.zlibs[stream_id].total_out() - before_out) as usize;
            output.extend_from_slice(&buffer[..produced]);
            offset += consumed;

            if matches!(status, Status::StreamEnd) && output.len() >= expected_size {
                break;
            }

            if consumed == 0 && produced == 0 {
                return Err(AppError::Other(
                    "VNC Tight decoder stalled without consuming input".to_string(),
                ));
            }
        }

        if output.len() != expected_size {
            return Err(AppError::Other(format!(
                "Invalid VNC Tight payload: expected {expected_size} bytes, got {}",
                output.len()
            )));
        }

        Ok(output)
    }
}

impl ZrleDecoder {
    pub fn new() -> Self {
        Self {
            inner: Decompress::new(true),
        }
    }

    pub fn decompress_chunk(&mut self, compressed: &[u8]) -> Result<Vec<u8>> {
        let mut output = Vec::new();
        let mut offset = 0usize;

        loop {
            let before_in = self.inner.total_in();
            let before_out = self.inner.total_out();
            let mut buffer = [0_u8; 8192];
            let status = self
                .inner
                .decompress(
                    if offset < compressed.len() {
                        &compressed[offset..]
                    } else {
                        &[]
                    },
                    &mut buffer,
                    FlushDecompress::Sync,
                )
                .map_err(|error| {
                    AppError::Other(format!("Decode VNC ZRLE zlib stream failed: {error}"))
                })?;
            let consumed = (self.inner.total_in() - before_in) as usize;
            let produced = (self.inner.total_out() - before_out) as usize;
            output.extend_from_slice(&buffer[..produced]);
            offset += consumed;

            if matches!(status, Status::StreamEnd) {
                break;
            }

            if consumed == 0 && produced == 0 {
                return Err(AppError::Other(
                    "VNC ZRLE decoder stalled without consuming input".to_string(),
                ));
            }
        }

        Ok(output)
    }
}

impl ZlibDecoder {
    pub fn new() -> Self {
        Self {
            inner: Decompress::new(true),
        }
    }

    pub fn decompress_into(&mut self, compressed: &[u8], expected_size: usize) -> Result<Vec<u8>> {
        let mut output = Vec::with_capacity(expected_size);
        let mut offset = 0usize;

        while output.len() < expected_size {
            let before_in = self.inner.total_in();
            let before_out = self.inner.total_out();
            let remaining = expected_size - output.len();
            let mut buffer = vec![0_u8; remaining.min(8192)];
            let status = self
                .inner
                .decompress(
                    if offset < compressed.len() {
                        &compressed[offset..]
                    } else {
                        &[]
                    },
                    &mut buffer,
                    FlushDecompress::Sync,
                )
                .map_err(|error| {
                    AppError::Other(format!("Decode VNC Zlib stream failed: {error}"))
                })?;
            let consumed = (self.inner.total_in() - before_in) as usize;
            let produced = (self.inner.total_out() - before_out) as usize;
            output.extend_from_slice(&buffer[..produced]);
            offset += consumed;

            if matches!(status, Status::StreamEnd) && output.len() >= expected_size {
                break;
            }

            if consumed == 0 && produced == 0 {
                return Err(AppError::Other(
                    "VNC Zlib decoder stalled without consuming input".to_string(),
                ));
            }
        }

        if output.len() != expected_size {
            return Err(AppError::Other(format!(
                "Invalid VNC Zlib payload: expected {expected_size} bytes, got {}",
                output.len()
            )));
        }

        Ok(output)
    }
}
