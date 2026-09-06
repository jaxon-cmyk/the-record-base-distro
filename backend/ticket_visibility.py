"""Customer-safe ticket data shared by the web, mobile, and developer APIs."""


def customer_ticket_view(ticket: dict) -> dict:
    """Keep public messages and status changes without staff notes or AI analysis."""
    public_ticket = dict(ticket)
    public_ticket.pop("ai_assist", None)
    public_ticket.pop("ai_assist_updated_at", None)
    history = []
    for event in ticket.get("status_history") or []:
        event_type = event.get("type")
        if event_type not in {"created", "reply", "status_change"}:
            continue
        # Staff can attach an internal note to a status update. Never expose it
        # through the public timeline, even though the status itself is public.
        note = event.get("note")
        if event_type == "status_change":
            note = "Ticket status updated"
        history.append({
            "id": event.get("id"),
            "type": event_type,
            "status": event.get("status"),
            "note": note,
            "created_at": event.get("created_at"),
        })
    public_ticket["status_history"] = history
    return public_ticket
