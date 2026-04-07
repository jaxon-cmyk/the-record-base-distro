Place the static `fpcalc` binary here for the moderation pipeline.

Expected paths:
- macOS/Linux: `tools/bin/fpcalc`
- Windows: `tools/bin/fpcalc.exe`

You can also override the location with:
- `FPCALC_BINARY_PATH=/absolute/path/to/fpcalc`

The backend moderation pipeline now calls `tools/acoustid-probe.js`, which uses:
- `ffmpeg-static` for local audio normalization
- this repo-local `fpcalc` binary for Chromaprint fingerprint generation
