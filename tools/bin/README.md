Place the static `fpcalc` binary here for the Chromaprint moderation catalog.

Expected paths:
- macOS/Linux: `tools/bin/fpcalc`
- Windows: `tools/bin/fpcalc.exe`

You can also override the location with:
- `FPCALC_BINARY_PATH=/absolute/path/to/fpcalc`
- `FFMPEG_BINARY_PATH=/absolute/path/to/ffmpeg`
- `FFPROBE_BINARY_PATH=/absolute/path/to/ffprobe`
- `ADM_AFCONVERT_PATH=/usr/bin/afconvert`
- `ADM_AFCLIP_PATH=/absolute/path/to/afclip`

The backend moderation pipeline now uses `fpcalc` directly to generate Chromaprint fingerprints for approved releases.

AI Mastering runs an automatic Apple Digital Masters terminal preflight for source-profile-eligible masters. The preferred worker runs on macOS with Apple's current `afconvert` and `afclip` tools available, and `afconvert -hf` exposes the AAC encoder for the `m4af` container. It generates a temporary Sound Check CAF, encodes a 256 kbps Apple AAC audition, checks the PCM and AAC files for clipping, stores only the pass/fail stages, and removes the temporary audition files. If Apple's encoder is unavailable, the worker automatically uses its required FFmpeg installation to make a 256 kbps AAC compatibility audition and measure its decoded EBU R128 true peak. That fallback can confirm AAC compatibility but cannot replace Apple-native audition for official ADM delivery.
