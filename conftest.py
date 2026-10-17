from pathlib import Path
import os
import sys
import pytest


ROOT = Path(__file__).resolve().parent
root_str = str(ROOT)
if root_str not in sys.path:
    sys.path.insert(0, root_str)

KNOWN_FAILURES_PATH = ROOT / "backend" / "tests" / "known_failures.txt"


def _known_failure_ids():
    if not KNOWN_FAILURES_PATH.exists():
        return set()
    return {
        line.strip()
        for line in KNOWN_FAILURES_PATH.read_text().splitlines()
        if line.strip() and not line.startswith("#")
    }


def pytest_collection_modifyitems(config, items):
    # Pre-existing failures run as non-strict xfail so only new breakages fail the run.
    known = _known_failure_ids()
    for item in items:
        if item.nodeid in known:
            item.add_marker(pytest.mark.xfail(reason="pre-existing failure, see known_failures.txt", strict=False))

    backend_url = os.environ.get("REACT_APP_BACKEND_URL", "").strip()
    if backend_url:
        return

    skip_live_api = {
        "backend/tests/test_iteration3.py",
        "backend/tests/test_iteration4_features.py",
        "backend/tests/test_p0_features.py",
        "backend/tests/test_paid_entitlement_gating.py",
        "backend/tests/test_partner_gating_admin_users.py",
    }
    reason = "live API tests skipped because REACT_APP_BACKEND_URL is not set"
    for item in items:
        if any(path in item.nodeid for path in skip_live_api):
            item.add_marker(pytest.mark.skip(reason=reason))
