"""Create consistent, rotating SQLite backups. Uploaded media stays in StateDirectory."""
import os
import sqlite3
import time
from pathlib import Path

root = Path(os.environ.get("SELAH_STATE_DIR", "/var/lib/selah"))
backups = root / "backups"
backups.mkdir(exist_ok=True)
target = backups / (time.strftime("selah-%Y%m%dT%H%M%SZ", time.gmtime()) + ".sqlite3")
with sqlite3.connect(root / "selah.sqlite3") as source:
    with sqlite3.connect(target) as output:
        source.backup(output)
for file in backups.glob("selah-*.sqlite3"):
    if file.stat().st_mtime < time.time() - 14 * 86400:
        file.unlink()
print("Selah database backup complete")
