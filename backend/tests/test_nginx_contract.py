from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[2]
NGINX_CONFIG = REPO_ROOT / "ops" / "nginx" / "therecordbase.conf"


def test_awards_spa_route_bypasses_static_asset_directory_collision():
    config = NGINX_CONFIG.read_text(encoding="utf-8")

    # The IP fallback, public host, and admin host all serve the same React build.
    assert config.count("location = /awards {") == 3
    assert config.count("location = /awards/ {") == 3
    assert config.count("try_files /index.html =404;") >= 6
