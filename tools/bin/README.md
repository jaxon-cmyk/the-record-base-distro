Place the static `fpcalc` binary here for the Chromaprint moderation catalog.

Expected paths:
- macOS/Linux: `tools/bin/fpcalc`
- Windows: `tools/bin/fpcalc.exe`

You can also override the location with:
- `FPCALC_BINARY_PATH=/absolute/path/to/fpcalc`
- `FFMPEG_BINARY_PATH=/absolute/path/to/ffmpeg`

The backend moderation pipeline now uses `fpcalc` directly to generate Chromaprint fingerprints for approved releases.
