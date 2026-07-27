"""Standalone CRM API package.

This package intentionally has no imports from the legacy TRB backend.  The CRM
is deployed with its own database, secrets, cookies, and process boundary.
"""

__all__ = ["__version__"]

__version__ = "0.1.0"
