from __future__ import annotations

import asyncio
from pathlib import Path

from backend.moderation_eval import (
    DEFAULT_FIXTURE_PATH,
    build_report_payload,
    evaluate_cases,
    load_eval_cases,
    write_report,
)


def test_load_eval_cases_round_trips_fixture():
    cases = load_eval_cases(DEFAULT_FIXTURE_PATH)
    assert len(cases) >= 6
    assert all("name" in case for case in cases)


def test_evaluate_cases_reports_expected_summary():
    cases = load_eval_cases(DEFAULT_FIXTURE_PATH)
    summary = asyncio.run(evaluate_cases(cases))

    assert summary["total"] == len(cases)
    assert summary["failed"] == 0
    assert summary["passed"] == len(cases)
    assert summary["auto_cleared"] >= 1
    assert summary["needs_review"] >= 1
    assert summary["provider_unavailable"] >= 1
    assert summary["source_mismatch"] >= 1
    assert summary["sample_or_reuse"] >= 1
    assert summary["false_clears"] == 0
    assert summary["false_flags"] == 0


def test_write_report_exports_json_and_markdown(tmp_path):
    cases = load_eval_cases(DEFAULT_FIXTURE_PATH)
    summary = asyncio.run(evaluate_cases(cases))
    report = build_report_payload(summary, DEFAULT_FIXTURE_PATH)

    json_path = tmp_path / "moderation_eval_report.json"
    markdown_path = tmp_path / "moderation_eval_report.md"

    write_report(report, json_path, "json")
    write_report(report, markdown_path, "markdown")

    json_text = json_path.read_text(encoding="utf-8")
    markdown_text = markdown_path.read_text(encoding="utf-8")

    assert '"report_version": 1' in json_text
    assert "Moderation Evaluation Report" in markdown_text
    assert "Cases:" in markdown_text
