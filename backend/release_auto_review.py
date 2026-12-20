"""TRB release decisions. Uncertain cases remain in the existing staff queue."""
from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal, Optional

KEY = "release_auto_review"
VERSION = 1


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Optional[Literal["paused", "preview", "automatic"]] = None
    approve_enabled: Optional[bool] = None
    correction_enabled: Optional[bool] = None
    submission_enabled: Optional[bool] = None
    minimum_accepted_releases: Optional[int] = Field(default=None, ge=1, le=100)
    maximum_risk_score: Optional[int] = Field(default=None, ge=0, le=44)


class ReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hold_for_staff: Optional[bool] = None


def defaults():
    return {"mode": "preview", "approve_enabled": True, "correction_enabled": False,
            "submission_enabled": False,
            "minimum_accepted_releases": 3, "maximum_risk_score": 44, "policy_version": VERSION}


def source_fingerprint(server, release):
    # Include lyrics, documents, disclosures and asset replacement versions in
    # addition to the delivery contract. Scan/decision bookkeeping is excluded.
    extra = {key: release.get(key) for key in (
        "audio_path", "artwork_uploaded_at", "audio_uploaded_at", "agreement_document_path",
        "agreement_document_uploaded_at", "agreement_document_url", "is_cover_song",
        "cover_song_license_payment_status", "cover_song_license_filing_status",
        "distribution_mode", "distribution_target", "submission_attachment_path",
        "apple_motion_artwork", "apple_motion_artwork_enabled", "ai_disclosure",
    )}
    extra["tracks"] = release.get("tracks") or []
    extra["delivery"] = server.build_toolost_source_fingerprint(release)
    return hashlib.sha256(json.dumps(extra, sort_keys=True, default=str, separators=(",", ":")).encode()).hexdigest()


async def settings(server):
    stored = await server.db.site_settings.find_one({"key": KEY}, {"_id": 0}) or {}
    result = {**defaults(), **{key: value for key, value in stored.items() if key in defaults()}}
    if result["mode"] not in {"paused", "preview", "automatic"}:
        result["mode"] = "paused"
    return {**result, "revision": stored.get("revision", "initial"),
            "updated_at": stored.get("updated_at"), "updated_by": stored.get("updated_by")}


def artwork_check(release):
    """Technical validation only; never infer copyright ownership from pixels."""
    path = str(release.get("artwork_path") or "")
    if not path or not Path(path).is_file():
        return {"result": "review", "reason": "Artwork could not be inspected locally; staff must verify it."}
    try:
        from PIL import Image
        with Image.open(path) as image:
            width, height = image.size
            if width != height or width < 1000 or width > 10000:
                return {"result": "correction", "reason": "Upload square artwork between 1000 and 10000 pixels on each side."}
            if image.mode not in {"RGB", "RGBA"}:
                return {"result": "correction", "reason": "Upload artwork in RGB color mode."}
            image.verify()
        return {"result": "pass", "reason": "Artwork file, dimensions and color mode passed technical checks."}
    except ImportError:
        return {"result": "review", "reason": "Artwork inspection is unavailable; staff must verify it."}
    except (PermissionError, OSError):
        return {"result": "review", "reason": "Artwork could not be decoded reliably; staff must inspect or request a replacement."}
    except Exception:
        return {"result": "review", "reason": "Artwork inspection could not finish; staff review is required."}


def decide(release, context, config):
    checks = []

    def check(code, passed, reason, failure="review"):
        checks.append({"code": code, "result": "pass" if passed else failure, "reason": reason})

    check("staff_hold", not release.get("auto_review_manual_hold"), "Staff requested a manual decision.")
    check("distrogrid_staff_review", not release.get("distrogrid_quality_queue_at"), "DistroGrid label approvals require a staff decision in the TRB queue.")
    check("account", context.get("owner_clear") is True, "Account permissions or restrictions need staff review.")
    check("verification", str(release.get("verification_status") or "").lower() not in {"requested", "responded", "internal_review"}, "Artist verification requires staff review.")
    check("escalation", release.get("senior_review_status") != "escalated", "This release is escalated for senior review.")
    check("rights", release.get("rights_certified") is True, "The artist must confirm the required release rights.")
    check("disclosures", not context.get("prohibited_material"), "A disclosed material restriction requires staff review.")
    check("licensing", not (release.get("is_cover_song") or release.get("agreement_document_path") or release.get("agreement_document_url")), "Cover licensing or an uploaded agreement requires staff review.")
    profile = context.get("risk") or {}
    counts = profile.get("counts") or {}
    accepted = counts.get("approved", 0) + counts.get("distributed", 0)
    check("history", accepted >= config["minimum_accepted_releases"], f"At least {config['minimum_accepted_releases']} previously accepted releases are required for automatic approval.")
    check("risk", isinstance(profile.get("automated_score"), (int, float)) and profile["automated_score"] <= config["maximum_risk_score"] and not counts.get("risk_strikes"), "Account history or active risk strikes require staff review.")
    details = release.get("moderation_details") or {}
    scan = details.get("scan_decision") or {}
    check("scan_version", details.get("auto_review_source_fingerprint") == context.get("source_fingerprint"), "Run moderation again: its results must match this exact release revision.")
    check("moderation", release.get("moderation_status") == "CLEARED" and scan.get("scan_status") == "auto_cleared" and scan.get("passed") is True and not scan.get("risk_signals"), "Audio verification is incomplete, flagged, or needs additional review.")
    scanned = details.get("tracks") or []
    tracks = release.get("tracks") or []
    check("track_coverage", bool(tracks) and len(scanned) == len(tracks) and {t.get("track_number") for t in scanned} == set(range(1, len(tracks) + 1)), "Every track must have a completed moderation result.")
    check("audio", bool(scanned) and all((t.get("audio_qc") or {}).get("passed") is True and not (t.get("audio_qc") or {}).get("warnings") and not (t.get("audio_qc") or {}).get("findings") and (t.get("free_ai") or {}).get("passed") is True and (t.get("audio_source_scan") or {}).get("passed") is True for t in scanned), "One or more tracks need audio, disclosure, or rights checks.")
    check("delivery_readiness", not context.get("preflight_review"), "; ".join(context.get("preflight_review") or []) or "Delivery prerequisites passed.")
    check("metadata", not context.get("metadata_errors"), "; ".join(context.get("metadata_errors") or []) or "Required metadata passed validation.", failure="correction")
    checks.append({"code": "artwork", **context.get("artwork", {"result": "review", "reason": "Artwork inspection is unavailable."})})
    check("special_delivery", not release.get("apple_motion_artwork_enabled") and not any(t.get("dolby_atmos_enabled") or t.get("atmos_audio_path") for t in tracks) and not release.get("additional_delivery_services"), "Supplemental assets or special delivery services require staff review.")
    if context.get("existing_release"):
        check("edit_scope", False, "Existing-release edits require staff review before entering Release edits.")
        check("edit_submission", release.get("provider_edit_status") != "submitted", "The prior edit is already awaiting processing.")
    reviews = [c for c in checks if c["result"] == "review"]
    corrections = [c for c in checks if c["result"] == "correction"]
    decision = "staff_review" if reviews else "needs_correction" if corrections else "approve"
    return {"decision": decision, "checks": checks, "reasons": [c["reason"] for c in reviews + corrections],
            "source_fingerprint": context["source_fingerprint"], "policy_version": VERSION,
            "settings_revision": config["revision"], "mode": config["mode"],
            "route": "regular_queue" if decision == "staff_review" else "release_edits" if context.get("existing_release") and decision == "approve" else "export" if decision == "approve" else "corrections"}


async def assess(server, release, config):
    owner = await server.get_release_owner(release)
    risk = {}
    if owner:
        history = await server.db.releases.find({"user_id": release.get("user_id"), "id": {"$ne": release["id"]}}, {"_id": 0}).to_list(length=5000)
        strikes = await server.db.account_risk_strikes.find({"user_id": str(owner.get("_id") or owner.get("id")), "status": {"$ne": "removed"}}, {"_id": 0}).to_list(length=100)
        risk = server.build_owner_risk_profile(history, {**owner, "_risk_strikes": strikes})
    metadata_errors = []
    preflight_review = []
    try:
        server.validate_toolost_release_preflight(release)
    except HTTPException as exc:
        # Provider/runtime configuration failures need review rather than rejection.
        for reason in str(exc.detail).replace("delivery API preflight failed: ", "").split("; "):
            target = preflight_review if any(word in reason.lower() for word in ("ffmpeg", "local audio", "local dolby", "public artwork url")) else metadata_errors
            target.append(reason)
    try:
        datetime.strptime(str(release.get("release_date") or ""), "%Y-%m-%d")
    except ValueError:
        metadata_errors.append("Choose a valid release date.")
    context = {"owner_clear": bool(owner) and not owner.get("banned_at") and not server.is_manual_review_active(owner),
               "risk": risk, "source_fingerprint": source_fingerprint(server, release),
               "prohibited_material": server.has_prohibited_ai_material(release),
               "existing_release": server.requires_existing_release_update(release),
               "metadata_errors": metadata_errors, "preflight_review": preflight_review,
               "artwork": await asyncio.to_thread(artwork_check, release)}
    decision = decide(release, context, config)
    return decision, owner


async def run(server, release_id):
    config = await settings(server)
    if config["mode"] == "paused":
        return None
    release = await server.db.releases.find_one({"id": release_id}, {"_id": 0})
    if not release or release.get("status") != "pending" or any(release.get(k) for k in ("toolost_sandbox_test", "sandbox_test_release", "ddex_test_release", "tenant_id", "distrogrid_tenant_id", "imported_from_catalog")):
        return None
    if server.is_video_distribution_release(release):
        return None
    if server.is_toolost_export_lock_active(release):
        return None
    try:
        decision, owner = await assess(server, release, config)
    except Exception:
        server.logger.exception("Auto Review checks unavailable for %s", release_id)
        decision = {"decision": "staff_review", "checks": [{"code": "checks_unavailable", "result": "review", "reason": "A required check could not finish. Staff review is required."}],
                    "reasons": ["A required check could not finish. Staff review is required."],
                    "source_fingerprint": source_fingerprint(server, release), "policy_version": VERSION,
                    "settings_revision": config["revision"], "mode": config["mode"], "route": "regular_queue"}
    # A paused/changed policy during evaluation invalidates any action.
    latest = await settings(server)
    if latest != config:
        return None
    now = datetime.now(timezone.utc).isoformat()
    decision["checked_at"] = now
    decision["action"] = "preview" if config["mode"] == "preview" else "staff_review"
    action = None
    if config["mode"] == "automatic":
        if decision["decision"] == "approve" and config["approve_enabled"]:
            action = "approved"
        elif decision["decision"] == "needs_correction" and config["correction_enabled"]:
            action = "rejected"
    fields = {"auto_review": decision}
    if action:
        decision["action"] = action
        fields.update({"status": action, "edit_pending_review": False, "updated_at": now})
        if action == "approved":
            fields.update({"approved_at": now, "approved_by": "system:auto-review", "approval_override": False,
                           "approval_decision_source": "auto_review", "approval_reviewed_at": now})
        else:
            fields.update({"rejected_at": now, "rejected_by": "system:auto-review",
                           "rejection_reason": "Updates required: " + "; ".join(decision["reasons"])})
    query = server.toolost_release_unlocked_query(release_id, {
        "status": "pending", "updated_at": release.get("updated_at"),
        "moderation_checked_at": release.get("moderation_checked_at"),
        "moderation_details": release.get("moderation_details"),
        "auto_review_manual_hold": release.get("auto_review_manual_hold"),
        "auto_review": release.get("auto_review"),
        "verification_status": release.get("verification_status"),
        "senior_review_status": release.get("senior_review_status"),
    })
    previous = release.get("auto_review") or {}
    # Do not fill history every 30 seconds with the same preview recommendation.
    signature = lambda value: {k: v for k, v in value.items() if k != "checked_at"}
    if signature(previous) == signature(decision) and not action:
        await server.db.releases.update_one(query, {"$set": {"auto_review.checked_at": now}})
        return decision
    if action:
        decision["release_title"] = release.get("title") or "Your release"
        decision["notification_event_key"] = f"auto_review:{release_id}:{decision['source_fingerprint']}:{now}:{action}"
        decision["notification_status"] = "pending"
    update = {"$set": fields, "$push": {"auto_review_history": {"$each": [decision], "$slice": -50}}}
    if action:
        update["$push"]["moderation_history"] = {"status": action, "reason": "Auto Review: " + ("All required checks passed." if action == "approved" else fields["rejection_reason"]), "checked_at": now, "policy_version": VERSION, "source_fingerprint": decision["source_fingerprint"]}
    result = await server.db.releases.update_one(query, update)
    if not result.matched_count:
        return None
    if action:
        updated = {**release, **fields}
        if action == "approved":
            await server._store_internal_approved_catalog_entries(updated)
            asyncio.create_task(server._store_chromaprint_catalog_entries_background(updated))
            await server.ensure_release_in_store(updated, source="auto_review_approved", actor=server.automated_release_system_actor())
        else:
            await server._delete_internal_approved_catalog_entries(release_id)
            await server._delete_chromaprint_catalog_entries(release_id)
        await send_decision_notices(server, {**updated, "auto_review_history": [decision]})
    return decision


async def process_queue(server):
    config = await settings(server)
    if config["mode"] == "paused":
        return
    query = {"status": "pending", "toolost_sandbox_test": {"$ne": True}, "tenant_id": {"$exists": False}, "distrogrid_tenant_id": {"$exists": False}}
    releases = await server.db.releases.find(query, {"id": 1, "_id": 0}).sort("auto_review.checked_at", 1).limit(25).to_list(length=25)
    for release in releases:
        try:
            await run(server, release["id"])
        except asyncio.CancelledError:
            raise
        except Exception:
            server.logger.exception("Auto Review failed for %s; retained in regular queue", release["id"])


async def send_decision_notices(server, release):
    now = datetime.now(timezone.utc).isoformat()
    for notice in release.get("auto_review_history") or []:
        key = notice.get("notification_event_key")
        if not key or notice.get("notification_status") not in {"pending", "failed"} or (notice.get("notification_retry_at") or "") > now:
            continue
        approved = notice.get("action") == "approved"
        result = await server.send_release_owner_lifecycle_email_once(
            release={**release, "title": notice.get("release_title") or release.get("title")}, event_key=key,
            subject="Release approved: {{release_title}}" if approved else "Updates needed: {{release_title}}",
            heading="Your release is approved" if approved else "Your release needs updates",
            message="Your release passed TRB review and is ready for the next step." if approved else "Updates required: " + "; ".join(notice.get("reasons") or []),
            category="release_updates", essential=True, require_reservation=True,
            action_label="View your release", action_url=f"{server.FRONTEND_URL}/music/{release['id']}/command-center")
        sent = result.get("sent") or result.get("reason") == "already_sent"
        from datetime import timedelta
        await server.db.releases.update_one({"id": release["id"]}, {"$set": {
            "auto_review_history.$[notice].notification_status": "sent" if sent else "failed",
            "auto_review_history.$[notice].notification_retry_at": None if sent else (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat(),
            "auto_review_history.$[notice].notification_result": "sent" if sent else result.get("reason", "delivery_failed"),
            "auto_review_history.$[notice].notification_last_attempt_at": now,
        }}, array_filters=[{"notice.notification_event_key": key}])


async def process_followups(server):
    now = datetime.now(timezone.utc).isoformat()
    query = {"auto_review_history": {"$elemMatch": {
        "notification_event_key": {"$exists": True}, "notification_status": {"$in": ["pending", "failed"]},
        "$or": [{"notification_retry_at": {"$exists": False}}, {"notification_retry_at": {"$lte": now}}],
    }}}
    pending = await server.db.releases.find(query, {"_id": 0}).limit(25).to_list(length=25)
    for release in pending:
        try:
            await send_decision_notices(server, release)
        except Exception:
            server.logger.exception("Auto Review decision email failed for %s", release["id"])
    config = await settings(server)
    if config["mode"] != "automatic" or not config["submission_enabled"]:
        return
    approved = await server.db.releases.find({"status": "approved", "auto_review.action": "approved",
        "automated_delivery_status": {"$nin": ["sending", "submitted", "export_failed"]}}, {"id": 1}).limit(10).to_list(length=10)
    for release in approved:
        try:
            await server.run_automated_release_delivery_pipeline(release["id"], enabled_by_auto_review=True)
        except Exception:
            server.logger.exception("Auto Review delivery failed for %s; retained in export queue", release["id"])
