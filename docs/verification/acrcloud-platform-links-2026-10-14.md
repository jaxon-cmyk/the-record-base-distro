# ACRCloud platform coverage and branding — 2026-10-14

Production update deployed with rollback snapshot `/home/ubuntu/trb-rollbacks/platform-logos-20261014T185118Z`.

## Behavior

- Queries all nine services listed in ACRCloud Metadata API: Spotify, Apple Music, YouTube, Deezer, Tidal, Gaana, AWA, KKBOX, SoundCloud. Two concurrent batches obey five-platform maximum.
- Preserves YouTube and YouTube Music as separate destinations when returned. Combines batch results using ISRC, otherwise exact title/artist; never combines different ISRCs. Partial failures retain available results with an artist-visible warning.
- Artist editor supports ten destination fields and locally served logos, with branded match review chips. All returned destinations apply to a draft; existing saved overrides survive automatic refresh.
- Bio Link music destinations, public campaigns, and ordinary release smart links use platform logos. Campaign and smart-link buttons use white full-width rows and Listen actions.
- Released campaigns refresh missing destinations even with an existing Spotify URL and no pending fans. A metadata outage does not block known Spotify saves.
- Automatic pre-saving remains Spotify only. ACRCloud provides metadata and listening links, not fan authorization or saves for other services. Only available release-specific links appear publicly.

## Evidence

- Focused regression suite: 51 passed across pre-save campaigns, Bio Links, and smart-link lookup tests; five existing deprecation warnings.
- Backend Python compilation passed. Local and production CRACO builds reported Compiled successfully using DISABLE_ESLINT_PLUGIN=true; no lint-success claim.
- Production deployed from fresh production source baseline, narrow feature-file hash guards, complete source/build rollback, retained older hashed assets.
- systemd therecordbase-backend active; public /api/ returned The Record Base API after restart.
- Main bundle `/static/js/main.90adefe2.js` SHA256 matches built artifact. All ten live logo assets match their source files.
- Signed-in production editor displayed all ten destination fields. Every logo loaded with positive naturalWidth.
- Real ACRCloud ISRC lookup USIR10211036 returned Without Me / Eminem with Spotify, Deezer, YouTube Music, Gaana. Applying links populated the Gaana URL https://gaana.com/song/without-me-134. Test draft discarded without saving or publishing.
- Existing public campaign https://therecordbase.com/pre-save/c/jaxon-west-walk-with-him-2 displayed Spotify, Apple Music, Deezer, YouTube Music, AWA links with loaded logos.
- Local all-destination fixture rendered ten correct destination hrefs; 390px viewport had no horizontal overflow, all ten logos loaded. Fixture not published.
- Screenshots: artifacts/bio-links-editor-2026-10-14/live-all-platforms.jpg and live-public-platform-buttons.jpg.

## Sources

https://docs.acrcloud.com/reference/metadata-api
https://www.acrcloud.com/music-metadata/

Brand asset provenance is stored in frontend/public/platform-logos/sources.json. No third-party image loading is needed for destination logos.
