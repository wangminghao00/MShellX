# MShellX Performance Sample

Generated: 2026-03-24 12:23:14 +08:00
Host: DJWANG

| Check | Command | Duration (s) |
| --- | --- | ---: |
| build-web | `pnpm build:web` | 27.74 |
| cargo-check | `cargo check --manifest-path src-tauri/Cargo.toml` | 1.07 |
| scheduler-tests | `pnpm test:rust:scheduler` | 1.5 |
| contract-tests | `pnpm test:rust:contracts` | 1.41 |

## Notes

- This is a local sample, not a hard threshold.
- Compare against future runs on the same machine first.
