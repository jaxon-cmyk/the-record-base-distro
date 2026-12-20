from backend.tests.test_api_contract import server
import re


def test_confirmed_policy_violation_has_fixed_fee_without_ban():
    policy = server.get_risk_strike_policy(1, "copyright_upload")

    assert policy["fee_amount"] == 50.0
    assert policy["ban_days"] == 0
    assert policy["investigation_required"] is False
    assert policy["action_label"] == "Takedown fee applied"


def test_repeat_policy_violation_opens_investigation_without_ban():
    policy = server.get_risk_strike_policy(2, "streaming_bots", paid_botting_confirmed=True)

    assert policy["fee_amount"] == 50.0
    assert policy["ban_days"] == 0
    assert policy["investigation_required"] is True
    assert policy["action_label"] == "Investigation opened"


def test_v101_terms_replace_saved_v8_fee_section_and_include_refund_rule():
    saved = {"sections": [
        {"title": "Takedown, Rights Violations, and Artificial Streaming Fees", "body": "Old $100 fee"},
        {"title": "Copyright Policy", "body": "Old $100 fee and account ban"},
        {"title": "User Conduct Policy", "body": "Old three-strike ban policy"},
        {"title": "Subscriptions, Checkout, and Plan Changes", "body": "Old subscription terms"},
    ]}
    terms = server.serialize_legal_page(saved, "terms")
    bodies = {re.sub(r"^\d+\. ", "", section["title"]): section["body"] for section in terms["sections"]}
    assert "Takedown, Rights Violations, and Artificial Streaming Fees" not in bodies
    assert "Copyright Policy" not in bodies
    assert "User Conduct Policy" not in bodies
    assert "plan has not been used" in bodies["Subscriptions, Checkout, and Plan Changes"]
    assert "$50 takedown fee" in bodies["Takedown, Copyright, and Artificial Streaming Fees"]
