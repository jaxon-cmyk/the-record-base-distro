from pathlib import Path
import os
import sys
import pytest


ROOT = Path(__file__).resolve().parent
root_str = str(ROOT)
if root_str not in sys.path:
    sys.path.insert(0, root_str)


def pytest_collection_modifyitems(config, items):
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
