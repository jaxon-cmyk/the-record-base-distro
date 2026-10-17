"""Account IP enforcement. Only use the ASGI server's trusted client address."""
from datetime import datetime, timezone
import ipaddress
import uuid


def normalize_moderation_ip(value):
    try:
        address = ipaddress.ip_address(str(value or '').strip())
        if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
            address = address.ipv4_mapped
        # Never turn an unconfigured local reverse proxy into an account ban.
        if not address.is_global or address.is_multicast or '%' in str(address):
            return None
        return str(address)
    except ValueError:
        return None


def moderation_request_ip(request):
    # Uvicorn resolves proxy headers only from --forwarded-allow-ips peers.
    # Reading X-Forwarded-For here would let clients spoof another user's IP.
    return normalize_moderation_ip(request.client.host if request and request.client else None)


def moderation_event(action, reason, actor_id, **extra):
    return {"id": uuid.uuid4().hex, "action": action, "reason": reason,
            "actor_id": str(actor_id), "created_at": datetime.now(timezone.utc).isoformat(), **extra}


async def enforce_account_ip(database, user, address, protected_roles):
    """Atomically record one permanent ban per rule generation and account."""
    if not address:
        return user
    rule = await database.moderation_ip_bans.find_one({"_id": address, "active": True})
    if rule and str(user.get("role") or "").lower() not in protected_roles:
        if user.get("moderation_ip_ban_id") != rule["rule_id"] or not user.get("banned_at") or user.get("banned_until"):
            event = moderation_event("auto_ip_ban", rule["reason"], "system", ip_address=address, rule_id=rule["rule_id"])
            fields = {"banned_at": event["created_at"], "banned_until": None,
                      "banned_reason": rule["reason"], "banned_by": "system:ip_ban",
                      "moderation_ip_ban_id": rule["rule_id"], "moderation_action": "ip_ban",
                      "updated_at": event["created_at"]}
            await database.users.update_one(
                {"_id": user["_id"], "role": {"$nin": list(protected_roles)},
                 "$or": [{"moderation_ip_ban_id": {"$ne": rule["rule_id"]}},
                         {"banned_at": None}, {"banned_until": {"$ne": None}}]},
                {"$set": fields, "$push": {"moderation_history": {"$each": [event], "$slice": -100}}},
            )
            user = await database.users.find_one({"_id": user["_id"]}) or user
    if user.get("moderation_last_ip") != address:
        await database.users.update_one({"_id": user["_id"]}, {"$set": {
            "moderation_last_ip": address, "moderation_ip_seen_at": datetime.now(timezone.utc).isoformat()}})
        user = {**user, "moderation_last_ip": address}
    return user
