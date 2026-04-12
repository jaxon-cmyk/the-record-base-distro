import importlib
import os


os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

server = importlib.import_module("backend.server")


def test_registered_routes_are_exposed_in_openapi():
    spec = server.app.openapi()
    paths = spec.get("paths", {})

    missing_paths = []
    missing_methods = []

    for route in server.app.routes:
        route_methods = getattr(route, "methods", None)
        if not route_methods:
            continue
        path = getattr(route, "path", None)
        if not path or path.startswith("/openapi.json") or path.startswith("/docs") or path.startswith("/redoc"):
            continue

        expected_methods = {method.upper() for method in route_methods if method not in {"HEAD", "OPTIONS"}}
        if not expected_methods:
            continue

        openapi_entry = paths.get(path)
        if not openapi_entry:
            missing_paths.append(path)
            continue

        available_methods = {method.upper() for method in openapi_entry.keys()}
        route_missing_methods = sorted(expected_methods - available_methods)
        if route_missing_methods:
            missing_methods.append((path, route_missing_methods))

    assert not missing_paths, f"Routes missing from OpenAPI: {missing_paths}"
    assert not missing_methods, f"Route methods missing from OpenAPI: {missing_methods}"


def test_pre_save_route_exposes_get_and_post():
    spec = server.app.openapi()
    pre_save = spec.get("paths", {}).get("/api/public/releases/{release_ref}/pre-save")
    assert pre_save is not None, "Pre-save route should exist in OpenAPI"
    assert {"GET", "POST"}.issubset({method.upper() for method in pre_save.keys()})
