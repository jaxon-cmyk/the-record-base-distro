from copy import deepcopy

from backend.ticket_visibility import customer_ticket_view


def test_customer_view_hides_private_notes_and_ai_analysis_without_mutating_staff_data():
    ticket = {
        "id": "ticket-1",
        "subject": "Artwork update",
        "messages": [{"id": "message-1", "message": "Please resubmit the cover."}],
        "ai_assist": {"summary": "Private staff analysis"},
        "ai_assist_updated_at": "2026-09-05",
        "status_history": [
            {"id": "1", "type": "created", "status": "new", "note": "Ticket opened"},
            {"id": "2", "type": "internal_note", "note": "Private review details"},
            {"id": "3", "type": "assignment_change", "note": "Private handoff details"},
            {"id": "4", "type": "status_change", "status": "resolved", "note": "Private reason", "actor_id": "staff-1"},
            {"id": "5", "type": "reply", "status": "waiting_on_artist", "note": "Please resubmit the cover."},
            {"id": "6", "type": "future_internal_event", "note": "Private future data"},
        ],
    }
    original = deepcopy(ticket)
    result = customer_ticket_view(ticket)
    assert ticket == original
    assert "ai_assist" not in result
    assert "ai_assist_updated_at" not in result
    assert "Private" not in str(result)
    assert [event["id"] for event in result["status_history"]] == ["1", "4", "5"]
    assert result["status_history"][1]["status"] == "resolved"
    assert result["status_history"][1]["note"] == "Ticket status updated"
    assert "actor_id" not in result["status_history"][1]
    assert result["messages"] == original["messages"]
    assert result["status_history"][-1]["note"] == "Please resubmit the cover."


def test_customer_view_accepts_legacy_tickets_without_a_timeline():
    result = customer_ticket_view({"id": "legacy", "message": "Original request"})
    assert result == {"id": "legacy", "message": "Original request", "status_history": []}
