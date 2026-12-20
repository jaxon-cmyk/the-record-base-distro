#!/usr/bin/env python3
"""Safely provision DistroGrid tenant domains after DNS verification.

The public API may only enqueue an already-owned tenant hostname. This worker
runs as root because Nginx and Certbot require it, but it verifies the CNAME
and reports every state change back through a token-protected loopback route.
No tenant input is ever interpolated into a shell command.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


QUEUE_DIR = Path(os.getenv("DISTROGRID_DOMAIN_QUEUE_DIR", "/var/lib/therecordbase/distrogrid-domain-queue"))
API_URL = os.getenv("DISTROGRID_DOMAIN_API_URL", "http://127.0.0.1:8001/api/distrogrid/internal/domains").rstrip("/")
TOKEN = os.getenv("DISTROGRID_DOMAIN_PROVISION_TOKEN", "")
TARGET = os.getenv("DISTROGRID_DOMAIN_CNAME_TARGET", "wl.therecordbase.com").strip().lower().rstrip(".")
PROVISIONER = os.getenv("DISTROGRID_DOMAIN_PROVISIONER", "/home/ubuntu/the-record-base-distro/ops/deploy/provision-white-label-domain.sh")
HOSTNAME_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def iso_after(seconds: int) -> str:
    return (utc_now() + timedelta(seconds=seconds)).isoformat()


def normalized_hostname(value: Any) -> str:
    return str(value or "").strip().lower().rstrip(".")


def safe_detail(value: str) -> str:
    cleaned = " ".join(str(value or "").replace("\x00", " ").split())
    return cleaned[:900]


def load_job(path: Path) -> dict[str, Any] | None:
    try:
        job = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Skipping unreadable domain job {path.name}: {safe_detail(str(exc))}", file=sys.stderr)
        return None
    host = normalized_hostname(job.get("hostname"))
    tenant_id = str(job.get("tenant_id") or "").strip()
    if job.get("version") != 1 or not tenant_id or not HOSTNAME_RE.fullmatch(host):
        print(f"Skipping invalid domain job {path.name}", file=sys.stderr)
        return None
    if normalized_hostname(job.get("cname_target")) != TARGET:
        print(f"Skipping domain job with an unexpected CNAME target: {path.name}", file=sys.stderr)
        return None
    job["hostname"] = host
    job["tenant_id"] = tenant_id
    return job


def write_job(path: Path, job: dict[str, Any]) -> None:
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(json.dumps(job, separators=(",", ":")), encoding="utf-8")
    os.replace(temporary, path)


def next_attempt_is_due(job: dict[str, Any]) -> bool:
    value = str(job.get("next_attempt_at") or "")
    if not value:
        return True
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")) <= utc_now()
    except ValueError:
        return True


def cname_is_ready(hostname: str) -> bool:
    try:
        result = subprocess.run(
            ["/usr/bin/dig", "+short", hostname, "CNAME"],
            text=True, capture_output=True, check=False, timeout=20,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"DNS lookup failed for {hostname}: {safe_detail(str(exc))}", file=sys.stderr)
        return False
    answers = {normalized_hostname(line) for line in result.stdout.splitlines() if line.strip()}
    return TARGET in answers


def report(job: dict[str, Any], state: str, detail: str | None = None) -> None:
    if not TOKEN:
        raise RuntimeError("DISTROGRID_DOMAIN_PROVISION_TOKEN is not configured")
    body = json.dumps({"hostname": job["hostname"], "state": state, "detail": safe_detail(detail or "") or None}).encode("utf-8")
    request = Request(
        f"{API_URL}/{job['tenant_id']}/provision-result", data=body, method="POST",
        headers={"Content-Type": "application/json", "X-DistroGrid-Domain-Token": TOKEN},
    )
    try:
        with urlopen(request, timeout=20) as response:
            if response.status not in {200, 201}:
                raise RuntimeError(f"domain status endpoint returned {response.status}")
    except HTTPError as exc:
        raise RuntimeError(f"domain status endpoint returned {exc.code}") from exc
    except URLError as exc:
        raise RuntimeError(f"domain status endpoint is unavailable: {safe_detail(str(exc.reason))}") from exc


def defer(path: Path, job: dict[str, Any], *, state: str, detail: str, seconds: int) -> None:
    try:
        report(job, state, detail)
    except RuntimeError as exc:
        print(f"Could not report {job['hostname']} status: {safe_detail(str(exc))}", file=sys.stderr)
    attempts = int(job.get("attempts") or 0) + 1
    job.update({"attempts": attempts, "last_error": safe_detail(detail), "next_attempt_at": iso_after(seconds), "updated_at": utc_now().isoformat()})
    write_job(path, job)


def provision(path: Path, job: dict[str, Any]) -> None:
    hostname = job["hostname"]
    if not cname_is_ready(hostname):
        defer(
            path, job, state="dns_pending",
            detail=f"Waiting for the CNAME for {hostname} to point to {TARGET}.", seconds=300,
        )
        return
    try:
        report(job, "provisioning")
    except RuntimeError as exc:
        defer(path, job, state="error", detail=str(exc), seconds=300)
        return
    try:
        result = subprocess.run(
            [PROVISIONER, hostname, TARGET], text=True, capture_output=True, check=False, timeout=720,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        delay = min(3600, 300 * (2 ** min(int(job.get("attempts") or 0), 3)))
        defer(path, job, state="error", detail=f"Certificate setup did not complete: {safe_detail(str(exc))}", seconds=delay)
        return
    if result.returncode != 0:
        output = safe_detail(result.stderr or result.stdout or "Certificate setup did not complete.")
        delay = min(3600, 300 * (2 ** min(int(job.get("attempts") or 0), 3)))
        defer(path, job, state="error", detail=output, seconds=delay)
        return
    try:
        report(job, "active", "HTTPS certificate is active and will renew automatically.")
    except RuntimeError as exc:
        defer(path, job, state="error", detail=str(exc), seconds=300)
        return
    path.unlink(missing_ok=True)
    print(f"Provisioned DistroGrid custom domain: {hostname}")


def main() -> int:
    if not TOKEN:
        print("DISTROGRID_DOMAIN_PROVISION_TOKEN is required", file=sys.stderr)
        return 2
    if not Path(PROVISIONER).is_file():
        print(f"Domain provisioner is missing: {PROVISIONER}", file=sys.stderr)
        return 2
    QUEUE_DIR.mkdir(parents=True, exist_ok=True)
    for path in sorted(QUEUE_DIR.glob("*.json")):
        job = load_job(path)
        if job and next_attempt_is_due(job):
            provision(path, job)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
