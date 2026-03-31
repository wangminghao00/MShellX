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
                self.inner = Decompress::new(true);
                break;
            }

            if offset >= compressed.len() {
                if produced == 0 {
                    break;
                }
                continue;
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

#[cfg(test)]
mod tests {
    use flate2::{write::ZlibEncoder, Compress, Compression, FlushCompress};
    use std::io::Write;

    use super::ZrleDecoder;

    fn compress_sync_chunks(chunks: &[&[u8]]) -> Vec<Vec<u8>> {
        let mut compressor = Compress::new(Compression::default(), true);
        let mut encoded_chunks = Vec::with_capacity(chunks.len());

        for chunk in chunks {
            let mut chunk_offset = 0usize;
            let mut encoded = Vec::new();

            loop {
                let before_in = compressor.total_in();
                let before_out = compressor.total_out();
                let mut buffer = [0_u8; 128];
                compressor
                    .compress(
                        &chunk[chunk_offset..],
                        &mut buffer,
                        FlushCompress::Sync,
                    )
                    .expect("sync-flush compression should succeed");
                let consumed = (compressor.total_in() - before_in) as usize;
                let produced = (compressor.total_out() - before_out) as usize;
                encoded.extend_from_slice(&buffer[..produced]);
                chunk_offset += consumed;

                if chunk_offset >= chunk.len() && produced == 0 {
                    break;
                }

                assert!(
                    consumed != 0 || produced != 0,
                    "sync-flush compressor stalled while building test payload"
                );
            }

            encoded_chunks.push(encoded);
        }

        encoded_chunks
    }

    fn compress_full_stream(payload: &[u8]) -> Vec<u8> {
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
        encoder
            .write_all(payload)
            .expect("zlib encoder should accept payload");
        encoder.finish().expect("zlib encoder should finish")
    }

    #[test]
    fn zrle_decoder_accepts_sync_flushed_continuation_streams() {
        let payloads = [b"tile-one".as_slice(), b"tile-two".as_slice()];
        let encoded = compress_sync_chunks(&payloads);
        let mut decoder = ZrleDecoder::new();

        assert_eq!(
            decoder
                .decompress_chunk(&encoded[0])
                .expect("first chunk should decode"),
            payloads[0]
        );
        assert_eq!(
            decoder
                .decompress_chunk(&encoded[1])
                .expect("second chunk should decode"),
            payloads[1]
        );
    }

    #[test]
    fn zrle_decoder_resets_after_stream_end_for_independent_streams() {
        let first = compress_full_stream(b"first-rect");
        let second = compress_full_stream(b"second-rect");
        let mut decoder = ZrleDecoder::new();

        assert_eq!(
            decoder
                .decompress_chunk(&first)
                .expect("first standalone stream should decode"),
            b"first-rect"
        );
        assert_eq!(
            decoder
                .decompress_chunk(&second)
                .expect("second standalone stream should decode"),
            b"second-rect"
        );
    }
}
