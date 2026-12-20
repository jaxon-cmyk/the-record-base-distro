"""Provider identity and restrictions for edits to an existing delivered release."""

import re
from datetime import datetime, timezone

from fastapi import HTTPException


DELIVERED_STATUSES = {"live", "released", "delivered", "distributed", "pending_distribution", "completed", "delivery_completed"}


def was_resubmitted_after_delivery(release):
    """Recover legacy reapprovals whose edit flags/baseline were discarded."""
    def timestamp(value):
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            return None
    if release.get("provider_edit_status") == "completed" or not has_prior_delivery_submission(release):
        return False
    delivery = [timestamp(release.get(key)) for key in ("exported_at", "distributed_at", "live_at", "toolost_production_submitted_at", "sent_without_api_at", "provider_edit_original_exported_at")]
    delivery = [value for value in delivery if value]
    submitted, approved = timestamp(release.get("submitted_at")), timestamp(release.get("approved_at"))
    return bool(delivery and submitted and approved and max(delivery) < submitted <= approved)


def existing_provider_release_id(release):
    return str(release.get("toolost_production_release_id") or release.get("toolost_provider_release_id") or "").strip()


def existing_provider_edit_url(release):
    provider_id = existing_provider_release_id(release)
    if not re.fullmatch(r"[1-9][0-9]*", provider_id):
        return None
    return f"https://toolost.com/uploader/edit-request/{provider_id}"


def has_prior_delivery_submission(release):
    """Require evidence that a production submission completed or staff marked it sent."""
    if release.get("ddex_test_release") or release.get("toolost_sandbox_test") or release.get("sandbox_test_release"):
        return False
    return bool(
        release.get("toolost_production_export_status") == "submitted"
        or "submitted" in (release.get("toolost_production_completed_stages") or [])
        or release.get("toolost_production_submitted_at")
        or release.get("sent_without_api") is True
        or release.get("sent_without_api_at")
        or release.get("distribution_method") == "manual_without_api"
        # Legacy records may only retain the confirmed remote catalog status.
        or str(release.get("toolost_provider_status") or "").lower() in DELIVERED_STATUSES
    )


def requires_existing_release_update(release):
    if release.get("ddex_test_release") or release.get("toolost_sandbox_test") or release.get("sandbox_test_release"):
        return False
    return (
        has_prior_delivery_submission(release)
        # Continue protecting the identifiers of releases already in a delivered
        # status, even if their original submission checkpoint is missing.
        or str(release.get("status") or "").lower() in DELIVERED_STATUSES
        # A preserved live/delivered baseline is evidence of an existing release.
        # Pending distribution alone may be an unsent draft awaiting its first export.
        or str(release.get("provider_edit_original_status") or "").lower() in (DELIVERED_STATUSES - {"pending_distribution"})
    )


def validate_existing_release_update(release, proposed):
    if not requires_existing_release_update(release):
        return
    if release.get("provider_edit_status") == "submitted":
        raise HTTPException(409, "The previous release update is awaiting provider processing. Wait for its completion before editing again.")
    if str(release.get("status") or "").startswith("takedown"):
        raise HTTPException(409, "This release has a takedown in progress or completed. Contact support before requesting edits.")
    # The provider explicitly excludes audio, label-name and C/P-year changes
    # from its live Edit Request feature. Stable identifiers are never edits.
    for key in ("upc", "isrc", "label_name", "sublabel_name", "release_format", "audio_path", "video_path"):
        if key == "release_format" and not release.get(key):
            continue
        if key == "audio_path":
            old_audio = release.get(key) or ((release.get("tracks") or [{}])[0].get("audio_path"))
            new_audio = proposed.get(key) or ((proposed.get("tracks") or [{}])[0].get("audio_path"))
            if old_audio == new_audio:
                continue
        if str(proposed.get(key) or "").strip() != str(release.get(key) or "").strip():
            raise HTTPException(409, f"{key.replace('_', ' ').capitalize()} cannot be changed through an existing-release update. Contact support.")
    for key in ("p_line", "c_line"):
        old_year = re.search(r"\b(?:19|20)\d{2}\b", str(release.get(key) or ""))
        new_year = re.search(r"\b(?:19|20)\d{2}\b", str(proposed.get(key) or ""))
        if (old_year.group() if old_year else None) != (new_year.group() if new_year else None):
            raise HTTPException(409, "Copyright and phonographic copyright years cannot be changed through a live Edit Request.")
    # Confirmed in the live portal editor. Release date is editable, but its
    # original date, preorder and timed-release settings are disabled.
    locked_settings = {
        "original_release_date": "", "preorder_date": "",
        "release_time": "00:00", "release_timezone": "",
        "license_type": "Copyright",
    }
    for key, default in locked_settings.items():
        old_value = release.get(key) or (release.get("time_zone") if key == "release_timezone" else None) or default
        new_value = proposed.get(key) or (proposed.get("time_zone") if key == "release_timezone" else None) or default
        old_value, new_value = str(old_value).strip(), str(new_value).strip()
        if key == "license_type":
            old_value, new_value = old_value.casefold().replace(" ", ""), new_value.casefold().replace(" ", "")
        if new_value != old_value:
            raise HTTPException(409, f"{key.replace('_', ' ').capitalize()} cannot be changed through a live Edit Request. Contact support.")
    old_tracks = release.get("tracks") or []
    new_tracks = proposed.get("tracks") or []
    if len(old_tracks) != len(new_tracks):
        raise HTTPException(409, "Tracks cannot be added or removed through an existing-release update.")
    for index, (old, new) in enumerate(zip(old_tracks, new_tracks), 1):
        for key in ("id", "track_number", "isrc", "audio_path", "atmos_audio_path", "instrumental_alternate_path"):
            if key == "id" and not old.get("id"):
                continue
            old_value = old.get(key) or (index if key == "track_number" else "")
            new_value = new.get(key) or (index if key == "track_number" else "")
            if old_value != new_value:
                raise HTTPException(409, "Existing track order, identifiers, and audio files must be preserved. Contact support for this change.")


def existing_release_review_fields(release, timestamp):
    if not requires_existing_release_update(release):
        return {}
    original_status = release.get("provider_edit_original_status") or release.get("status")
    if original_status not in DELIVERED_STATUSES:
        original_status = "live" if release.get("live_at") else "pending_distribution"
    return {
        "provider_edit_original_status": original_status,
        "provider_edit_original_exported_at": release.get("provider_edit_original_exported_at") or release.get("exported_at"),
        "provider_edit_status": "review_pending",
        "provider_edit_method": "manual_dashboard",
        "provider_edit_requested_at": timestamp,
        "provider_edit_reference": None,
        "provider_edit_fingerprint": None,
        "provider_edit_submitted_at": None,
        "provider_edit_completed_at": None,
    }
