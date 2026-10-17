# TRB Developer API release payloads

This page describes the regular The Record Base Developer API at `/api/v1/releases` (`trb_test_` and `trb_live_` keys). It does not describe DistroGrid. POST creates a release; PATCH updates an existing release. A test key writes to an isolated sandbox and never delivers to stores. A live key uses the normal release workflow and staff review.

## Request fields

POST requires `title`, `genre`, `language`, and `release_date` as strings in the request model. All other fields below are optional in the request model. A complete live submission also needs the release metadata, rights declaration, artwork, and audio required by the submission validator. PATCH accepts every field listed below except those marked POST only. Omitting a PATCH field leaves it unchanged; send the complete `tracks` array when changing tracks, because it is replaced and normalized as a whole.

| Field | JSON type | Notes |
| --- | --- | --- |
| `title` | string | Release title. Required on POST. |
| `genre`, `language` | string | Required on POST. Language accepts supported names (including Yoruba, Igbo, Hausa, Swahili, Amharic, Somali, Zulu, Xhosa, and Nigerian Pidgin) or two/three-letter codes. Unknown names are rejected. |
| `release_date`, `original_release_date` | string | Use `YYYY-MM-DD`. The Developer API validates these dates. |
| `release_time` | string | Release time; default `00:00`. |
| `release_timezone` | string | Valid IANA timezone, such as `Africa/Lagos`. |
| `secondary_genre`, `release_version`, `license_type`, `license_info` | string | Optional descriptive metadata. |
| `release_format` | string | `Single`, `EP`, `Album`, or `Compilation` are recognized labels. A compilation flag is not a substitute for checking the completed delivery metadata. |
| `territories` | string or string[] | Territory names; an array is normalized to a comma-separated value. |
| `distribution_mode` | string | Music is the supported mode; video creation is currently rejected. |
| `primary_artists` | array of strings or artist objects | Artist objects use `name` and may include identity links such as `spotifyUri` and `appleId`. Also supply `tracks[].primary_artists` for every track; the Developer API requires this to avoid an empty delivery artist list. |
| `producers`, `songwriter_names` | string[] | Release-level defaults on creation. For PATCH, send the complete `tracks` array with track-level credits/producers so the delivery data is updated. |
| `credits` | array of objects | Each item needs `name` and `role`, or `roles` as a string array. Optional contributor details: `email`, `ipi`, `ipi_number`, `pro`, `publisher`, `share_percent`, `share`. Writer roles used by delivery include `Composer` and `Lyricist`; `Producer` is a production credit. There is no closed role enum at request parsing; other strings are not guaranteed DSP credit mappings. |
| `tracks` | object[] | Track structure is detailed below. |
| `upc`, `original_upc` | string | Digits only; 8, 12, 13, or 14 characters. Preserve leading zeroes by sending strings. |
| `isrc`, `original_isrc` | string | Release-level fallback or transfer metadata. Supply each recording's code in `tracks[].isrc`. Developer API writes require `CCXXXYYNNNNN`: two country letters, three registrant letters/numbers, two year digits, five designation digits, without separators. |
| `is_transfer`, `is_instrumental`, `explicit`, `is_explicit`, `is_cover_song`, `cover_song_license_requested`, `rights_certified` | boolean | For transfers, original date, UPC, and ISRC are checked before normal submission, plus a UPC and ISRC on every track. `is_cover_song` triggers the cover licensing payment workflow before live submission; the API does not bypass that checkout. |
| `p_line`, `c_line` | string | Full ℗ and © statements, including year and holder. Custom values depend on account plan; otherwise TRB derives the plan imprint. On export, the year in each supplied line becomes that line's separate P or C year; if a line has no year, the exporter falls back to the release year. No separate copyright year/holder fields exist on these endpoints. |
| `sublabel_name` | string | Requested sublabel/imprint. Whether it becomes the displayed label depends on account branding access. `label_name` is server derived. |
| `spotify_uri`, `apple_uri` | string | Artist identity links; new artists have no existing store identifiers. |
| `collaborator_splits` | object[] | Royalty split recipients and shares; this is separate from DSP writer credits. |
| `save_as_draft` | boolean | Keep a draft; PATCH may set it only while the release is a draft. |
| `defer_review_submission` | boolean | PATCH only; used when staging allowed asset changes. |
| `upload_mode` | `simple` or `normal` | Defaults to `normal`. |
| `delivery_store_mode`, `selected_delivery_stores`, `additional_delivery_services`, `additional_delivery_rights_confirmations` | string, string[], string[], object | Store selection and optional services, subject to account access and rights checks. |
| `apple_motion_artwork_enabled`, `social_media_sound_pack`, `social_media_sound_pack_rights_confirmed` | boolean | Account and rights gates may apply. `social_media_sound_pack` and its rights confirmation are POST/PATCH fields. |
| `priority_release_requested` | boolean | POST only; availability and billing depend on plan. |
| `is_new_artist`, `instagram_handle`, `tiktok_handle` | boolean, string, string | POST only. |
| `assigned_artist_key`, `assigned_artist_name`, `internal_notes`, `submitter_review_notes` | string | Workflow metadata; only send where appropriate to the account workflow. |
| `vevo_channel_action`, `vevo_channel_reference`, `video_beta_acknowledged` | string, string, boolean | Video workflow fields; video creation is currently unavailable. `vevo_channel_review_status` is POST only. |
| `marketing_settings` | object | Optional `theme_key`, `accent_color`, `headline`, `fan_message`, `enable_email_capture`. |
| `import_source` | string | POST only; some values require an enabled feature. |

## `tracks[]`

Each track must be a JSON object with a nonempty `title`. Track numbers are assigned from array order, starting at 1; a submitted `track_number` is **not** authoritative. These artist-supplied keys are consumed by the track normalizer:

| Field | JSON type | Notes |
| --- | --- | --- |
| `title` | string | Required for each supplied track. |
| `id` | string | Existing track identifier when updating; otherwise generated. |
| `version` or `track_version` | string | Track version. |
| `isrc`, `iswc` | string | Recording and work identifiers. ISRC must use `CCXXXYYNNNNN` without separators on Developer API writes. |
| `primary_artists`, `featured_artists` | array of strings or artist objects | `primary_artists` is required on every supplied track. Featured artists should be separate from the title. |
| `credits` | object[] | `name` plus `role` or `roles`; use `Composer`, `Lyricist`, or `Producer` where applicable. |
| `songwriter_names`, `producers`, `remixers` | string[] | Track-specific names. |
| `genre`, `secondary_genre`, `language` | string | Per-track overrides; use `language` for multilingual releases. |
| `explicit` or `is_explicit`, `is_instrumental` or `instrumental`, `clean_version` or `cleanVersion` | boolean | Track declarations. |
| `lyrics` | string or object | An object may contain `text` or `content`; normalized to text. |
| `tiktok_start_time` | string | Preview start in `MM:SS`; seconds must be below 60. This is the named TikTok field, not a generic DSP preview setting. |
| `dolby_atmos_enabled` or `atmos_enabled`, `atmos_secondary_isrc`, `atmos_source_certified`, `atmos_sync_confirmed` | boolean/string | Atmos metadata; Atmos audio has a separate upload route. |
| `apple_digital_master_enabled` or `apple_digital_master`, `apple_digital_master_email` or `adm_email` | boolean/string | Apple Digital Masters metadata; supporting assets have separate routes. |
| `ai_usage`, `ai_tool`, `ai_plan`, `ai_paid_plan_active_at_creation`, `ai_generated_vocals`, `ai_generated_instrumental`, `lyrics_origin`, `ai_rights_confirmed` | string/boolean | Track AI disclosure. `ai_usage` is `none`, `ai_assisted`, or `ai_generated`; other values and rights checks apply when AI is declared. |

`tracks` is typed as an array of objects at the HTTP boundary. The Developer API rejects unknown track keys with 422, then normalizes supported fields. A submitted `track_number` is accepted for compatibility but array order determines the saved number. Read the draft from GET to confirm normalization. Audio and artwork must be uploaded through their dedicated routes; paths or URLs in `tracks` do not attach media.

## Explicitly unsupported names

These names are **not** Developer API release fields: `contains_covers`, `is_compilation`, `preview_start_time`, `audio_language`, `presale_date`, `pre_order_date`, `subgenre`, `imprint_label_name`, `copyright_year`, `copyright_c_holder`, `copyright_p_holder`, `copyright_p_year`, and `contributors`. Use `is_cover_song`, `release_format`, `tracks[].tiktok_start_time`, `tracks[].language`, `secondary_genre`, `sublabel_name`, full `c_line`/`p_line`, and `credits` where they correspond. `composers[]` and `lyricists[]` are not separate request arrays. The model has a `preorder_date` field, but this Developer API does not currently deliver it to DSPs, so it returns 422 rather than accepting an ineffective pre-order date.

`label_name` is also not a POST/PATCH request field. It is set from the account's brand or eligible `sublabel_name`. Nonempty release-level `featured_artists` and `remixers` are rejected by the Developer API: put them in `tracks[]` so they attach to the right recording. The Developer API returns 422 for unsupported top-level and track field names instead of silently dropping them. It also checks UPC, ISRC, date, language, and release-format values before saving.

`generate_codes` is present in the older POST model but has no Developer API code-generation effect, so it is rejected. Release-level `ai_usage`, `ai_tools`, `ai_plans`, `ai_generated_vocals`, `ai_generated_instrumental`, and `ai_track_count` are derived from track disclosures and are rejected when supplied; put AI disclosure on each track.

## Transfer example

```json
{
  "title": "River Lights",
  "genre": "Afrobeats",
  "secondary_genre": "Pop",
  "language": "English",
  "release_date": "2026-12-04",
  "release_time": "00:00",
  "release_timezone": "Africa/Lagos",
  "release_format": "Single",
  "license_type": "Copyright",
  "territories": ["Worldwide"],
  "primary_artists": [{"name": "Example Artist", "isNewArtist": false}],
  "sublabel_name": "Example Imprint",
  "is_transfer": true,
  "original_release_date": "2024-06-14",
  "original_upc": "012345678905",
  "original_isrc": "NGABC2400001",
  "upc": "012345678905",
  "p_line": "℗ 2024 Example Rights Holder",
  "c_line": "© 2024 Example Rights Holder",
  "rights_certified": true,
  "is_cover_song": false,
  "save_as_draft": true,
  "tracks": [{
    "title": "River Lights",
    "isrc": "NGABC2400001",
    "primary_artists": [{"name": "Example Artist", "isNewArtist": false}],
    "featured_artists": ["Guest Artist"],
    "language": "Yoruba",
    "explicit": false,
    "credits": [
      {"name": "Example Composer", "role": "Composer"},
      {"name": "Example Lyricist", "role": "Lyricist"},
      {"name": "Example Producer", "role": "Producer"}
    ],
    "producers": ["Example Producer"],
    "tiktok_start_time": "00:30"
  }]
}
```

PATCH can update the same editable fields while the draft is open. Send the full track array if changing track metadata:

```json
{
  "sublabel_name": "Example Imprint",
  "release_format": "Single",
  "secondary_genre": "Pop",
  "is_transfer": true,
  "original_release_date": "2024-06-14",
  "original_upc": "012345678905",
  "original_isrc": "NGABC2400001",
  "upc": "012345678905",
  "c_line": "© 2024 Example Rights Holder",
  "p_line": "℗ 2024 Example Rights Holder",
  "tracks": [{
    "id": "TRACK_ID_FROM_GET",
    "title": "River Lights",
    "isrc": "NGABC2400001",
    "primary_artists": ["Example Artist"],
    "featured_artists": ["Guest Artist"],
    "language": "Yoruba",
    "explicit": false,
    "credits": [
      {"name": "Example Composer", "role": "Composer"},
      {"name": "Example Lyricist", "role": "Lyricist"},
      {"name": "Example Producer", "role": "Producer"}
    ],
    "tiktok_start_time": "00:30"
  }]
}
```

Production editing after submission is status and review dependent, and may trigger another review. Sandbox releases cannot be changed after sandbox submission. Do not treat PATCH as a way to alter an approved or delivered release without review.

Sandbox submission checks rights certification, primary artists, supported release/track languages, writer credits, transfer codes, artwork, and audio for **every** track. It does not deliver to DSPs or simulate a completed cover license payment. For cover releases, expect the live licensing checkout before the release can enter review.
