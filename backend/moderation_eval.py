from __future__ import annotations

import argparse
import asyncio
import contextlib
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from typing import Any, AsyncIterator, Dict, Iterable, Iterator, List, Optional

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from fastapi import HTTPException


DEFAULT_FIXTURE_PATH = Path(__file__).resolve().parent / "tests" / "fixtures" / "moderation_eval_cases.json"
DEFAULT_REPORT_PATH = Path(__file__).resolve().parent.parent / "test_reports" / "moderation_eval_report.json"
_SERVER = None


def _get_server():
    global _SERVER
    if _SERVER is None:
        from backend import server as backend_server
        _SERVER = backend_server
    return _SERVER


@contextlib.contextmanager
def _patched_attr(target: Any, name: str, value: Any) -> Iterator[None]:
    sentinel = object()
    original = getattr(target, name, sentinel)
    setattr(target, name, value)
    try:
        yield
    finally:
        if original is sentinel:
            delattr(target, name)
        else:
            setattr(target, name, original)


def load_eval_cases(path: Path) -> List[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(payload, dict):
        cases = payload.get("cases") or []
    else:
        cases = payload
    if not isinstance(cases, list):
        raise ValueError("Moderation evaluation fixtures must be a list or a dict with a 'cases' list.")
    normalized: List[dict] = []
    for case in cases:
        if not isinstance(case, dict):
            raise ValueError("Each moderation evaluation case must be an object.")
        normalized.append(case)
    return normalized


def _normalize_scan_status(result: dict) -> str:
    return result.get("scan_status") or ("source_mismatch" if result.get("passed") is False else "needs_review")


def _provider_lookup_result(provider_config: dict, key: str) -> Any:
    if provider_config.get("error"):
        raise HTTPException(status_code=int(provider_config.get("status_code") or 502), detail=provider_config["error"])
    return provider_config.get(key)


@contextlib.contextmanager
def patched_provider_environment(case: dict) -> Iterator[None]:
    backend_server = _get_server()
    providers = case.get("providers") or {}
    spotify = providers.get("spotify") or {}
    apple = providers.get("apple_music") or {}

    async def fake_internal_match(release: dict, track_target: dict):
        return providers.get("internal_match")

    async def fake_internal_title_similarity(release: dict, track_target: dict):
        return None

    async def fake_spotify_find_track_by_isrc(isrc: Optional[str]):
        return _provider_lookup_result(spotify, "track_isrc")

    async def fake_spotify_find_album_by_upc(upc: Optional[str]):
        return _provider_lookup_result(spotify, "album_upc")

    async def fake_spotify_search_track_by_title_artist(title: Optional[str], artist_text: Optional[str]):
        return _provider_lookup_result(spotify, "search")

    async def fake_apple_find_song_by_isrc(isrc: Optional[str]):
        return _provider_lookup_result(apple, "track_isrc")

    async def fake_apple_find_album_by_upc(upc: Optional[str]):
        return _provider_lookup_result(apple, "album_upc")

    async def fake_apple_search_song_by_title_artist(title: Optional[str], artist_text: Optional[str]):
        return _provider_lookup_result(apple, "search")

    with contextlib.ExitStack() as stack:
        # Evaluation fixtures fully define their provider responses. Keep live
        # public-web evidence out of deterministic/offline harness runs.
        stack.enter_context(_patched_attr(backend_server, "WEB_EVIDENCE_ENABLED", False))
        stack.enter_context(_patched_attr(backend_server, "_find_internal_approved_catalog_match", fake_internal_match))
        stack.enter_context(_patched_attr(backend_server, "_find_internal_approved_catalog_title_similarity", fake_internal_title_similarity))
        stack.enter_context(_patched_attr(backend_server, "spotify_is_configured", lambda: bool(spotify.get("configured", True))))
        stack.enter_context(_patched_attr(backend_server, "apple_music_is_configured", lambda: bool(apple.get("configured", True))))
        stack.enter_context(_patched_attr(backend_server, "spotify_find_track_by_isrc", fake_spotify_find_track_by_isrc))
        stack.enter_context(_patched_attr(backend_server, "spotify_find_album_by_upc", fake_spotify_find_album_by_upc))
        stack.enter_context(_patched_attr(backend_server, "spotify_search_track_by_title_artist", fake_spotify_search_track_by_title_artist))
        stack.enter_context(_patched_attr(backend_server, "apple_music_find_song_by_isrc", fake_apple_find_song_by_isrc))
        stack.enter_context(_patched_attr(backend_server, "apple_music_find_album_by_upc", fake_apple_find_album_by_upc))
        stack.enter_context(_patched_attr(backend_server, "apple_music_search_song_by_title_artist", fake_apple_search_song_by_title_artist))
        yield


async def run_eval_case(case: dict) -> dict:
    release = case.get("release") or {}
    track = case.get("track") or {}
    expected = case.get("expected") or {}
    mode = (case.get("mode") or "metadata_match").strip()
    track_results = case.get("track_results") or []
    backend_server = _get_server()

    with patched_provider_environment(case):
        if mode == "audio_scan":
            result = await backend_server.run_audio_source_scan(release, track)
        elif mode == "release_decision":
            result = backend_server.build_release_audio_scan_decision(track_results)
        else:
            result = await backend_server.run_metadata_match_check(release, track)

    actual = {
        "passed": result.get("passed"),
        "scan_status": _normalize_scan_status(result),
        "provider": result.get("provider"),
        "confidence": result.get("confidence"),
        "reason": result.get("reason"),
        "sources_checked": result.get("sources_checked") or [],
        "warnings": result.get("warnings") or [],
        "evidence_type": result.get("evidence_type"),
        "evidence_count": len(result.get("evidence") or []),
        "risk_signals_count": len(result.get("risk_signals") or []),
    }

    checks = {
        "passed": expected.get("passed") is None or actual["passed"] == expected.get("passed"),
        "scan_status": expected.get("scan_status") is None or actual["scan_status"] == expected.get("scan_status"),
        "provider": expected.get("provider") is None or actual["provider"] == expected.get("provider"),
        "evidence_type": expected.get("evidence_type") is None or actual["evidence_type"] == expected.get("evidence_type"),
    }

    return {
        "name": case.get("name") or "unnamed-case",
        "mode": mode,
        "expected": expected,
        "expected_passed": expected.get("passed"),
        "actual": actual,
        "checks": checks,
        "ok": all(checks.values()),
    }


async def evaluate_cases(cases: Iterable[dict]) -> dict:
    results = [await run_eval_case(case) for case in cases]
    summary = {
        "total": len(results),
        "passed": sum(1 for item in results if item["ok"]),
        "failed": sum(1 for item in results if not item["ok"]),
        "auto_cleared": sum(1 for item in results if item["actual"]["scan_status"] == "auto_cleared"),
        "needs_review": sum(1 for item in results if item["actual"]["scan_status"] == "needs_review"),
        "provider_unavailable": sum(1 for item in results if item["actual"]["scan_status"] == "provider_unavailable"),
        "source_mismatch": sum(1 for item in results if item["actual"]["scan_status"] == "source_mismatch"),
        "sample_or_reuse": sum(1 for item in results if item["actual"].get("evidence_type") == "sample_or_reuse"),
        "false_clears": sum(1 for item in results if item["expected_passed"] is False and item["actual"]["passed"] is True),
        "false_flags": sum(1 for item in results if item["expected_passed"] is True and item["actual"]["passed"] is False),
        "review_rate": round(sum(1 for item in results if item["actual"]["scan_status"] in {"needs_review", "provider_unavailable"}) / len(results), 4) if results else 0.0,
        "results": results,
    }
    return summary


def _print_summary(summary: dict) -> None:
    print(f"cases: {summary['total']}")
    print(f"passed: {summary['passed']}")
    print(f"failed: {summary['failed']}")
    print(f"auto_cleared: {summary['auto_cleared']}")
    print(f"needs_review: {summary['needs_review']}")
    print(f"provider_unavailable: {summary['provider_unavailable']}")
    print(f"source_mismatch: {summary['source_mismatch']}")
    print(f"sample_or_reuse: {summary.get('sample_or_reuse', 0)}")
    print(f"false_clears: {summary.get('false_clears', 0)}")
    print(f"false_flags: {summary.get('false_flags', 0)}")
    print(f"review_rate: {summary.get('review_rate', 0.0):.2%}")
    for result in summary["results"]:
        status = "ok" if result["ok"] else "fail"
        actual = result["actual"]
        print(f"- {result['name']} ({result['mode']}): {status} [{actual['scan_status']}] conf={actual['confidence']!r}")


def build_report_payload(summary: dict, fixtures_path: Path) -> dict:
    return {
        "report_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "fixtures_path": str(fixtures_path),
        "summary": summary,
    }


def render_markdown_report(report: dict) -> str:
    summary = report["summary"]
    lines = [
        "# Moderation Evaluation Report",
        "",
        f"- Generated at: {report['generated_at']}",
        f"- Fixtures: `{report['fixtures_path']}`",
        f"- Cases: {summary['total']}",
        f"- Passed: {summary['passed']}",
        f"- Failed: {summary['failed']}",
        f"- Auto-cleared: {summary['auto_cleared']}",
        f"- Needs review: {summary['needs_review']}",
        f"- Provider unavailable: {summary['provider_unavailable']}",
        f"- Source mismatch: {summary['source_mismatch']}",
        f"- Sample or reuse signals: {summary.get('sample_or_reuse', 0)}",
        f"- False clears: {summary.get('false_clears', 0)}",
        f"- False flags: {summary.get('false_flags', 0)}",
        f"- Review rate: {summary.get('review_rate', 0.0):.2%}",
        "",
        "## Cases",
        "",
    ]
    for result in summary["results"]:
        actual = result["actual"]
        lines.extend(
            [
                f"- `{result['name']}` ({result['mode']}): {'ok' if result['ok'] else 'fail'}",
                f"  - scan status: `{actual['scan_status']}`",
                f"  - confidence: `{actual['confidence']!r}`",
            ]
        )
        if actual.get("reason"):
            lines.append(f"  - reason: {actual['reason']}")
    lines.append("")
    return "\n".join(lines)


def write_report(report: dict, output_path: Path, format_name: str = "json") -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if format_name == "markdown":
        output_path.write_text(render_markdown_report(report), encoding="utf-8")
    else:
        output_path.write_text(json.dumps(report, indent=2, sort_keys=True), encoding="utf-8")
    return output_path


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Run the moderation evaluation harness.")
    parser.add_argument(
        "--fixtures",
        type=Path,
        default=DEFAULT_FIXTURE_PATH,
        help="Path to moderation evaluation fixture JSON.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print the raw JSON summary instead of a human-readable report.",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help=f"Write the full report to a file (defaults to {DEFAULT_REPORT_PATH}).",
    )
    parser.add_argument(
        "--report-format",
        choices=["json", "markdown"],
        default="json",
        help="File format to use when exporting a report.",
    )
    args = parser.parse_args(argv)

    cases = load_eval_cases(args.fixtures)
    summary = asyncio.run(evaluate_cases(cases))
    report = build_report_payload(summary, args.fixtures)

    if args.report is not None:
        output_path = args.report
    else:
        output_path = DEFAULT_REPORT_PATH
    if output_path:
        write_report(report, output_path, args.report_format)

    if args.json:
        print(json.dumps(report, indent=2, sort_keys=True))
    else:
        _print_summary(summary)
    return 0 if summary["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
