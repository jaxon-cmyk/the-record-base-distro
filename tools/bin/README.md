Place the static `fpcalc` binary here for the moderation pipeline.

Expected paths:
- macOS/Linux: `tools/bin/fpcalc`
- Windows: `tools/bin/fpcalc.exe`

You can also override the location with:
- `FPCALC_BINARY_PATH=/absolute/path/to/fpcalc`
- `FFMPEG_BINARY_PATH=/absolute/path/to/ffmpeg`

The backend moderation pipeline now calls `tools/acoustid-probe.js`, which uses:
- a system or configured `ffmpeg` binary for local audio normalization
- this repo-local `fpcalc` binary for Chromaprint fingerprint generation
