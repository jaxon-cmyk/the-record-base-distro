from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal, Mapping, Protocol, runtime_checkable


MessageChannel = Literal["email", "sms", "voice", "whatsapp"]


def _required_text(value: object, *, field_name: str, max_length: int | None = None) -> str:
    if value is None:
        raise ValueError(f"{field_name} is required")
    text = str(value).strip()
    if not text:
        raise ValueError(f"{field_name} is required")
    if max_length is not None and len(text) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters")
    return text


@dataclass(frozen=True)
class MessageDispatch:
    """Provider-neutral outbound message created from an outbox payload.

    Recipient and message content are intentionally excluded from ``repr`` so
    exception traces and ordinary diagnostic output do not disclose payloads.
    """

    message_id: str
    conversation_id: str
    contact_id: str
    channel: MessageChannel
    recipient: str = field(repr=False)
    body: str = field(repr=False)
    provider_mode: str
    idempotency_key: str
    correlation_id: str
    workflow_run_id: str | None = None
    subject: str | None = field(default=None, repr=False)

    def __post_init__(self) -> None:
        for field_name in ("message_id", "conversation_id", "contact_id"):
            _required_text(getattr(self, field_name), field_name=field_name, max_length=128)
        if self.channel not in {"email", "sms", "voice", "whatsapp"}:
            raise ValueError("channel is not supported")
        _required_text(self.recipient, field_name="recipient", max_length=1_000)
        _required_text(self.body, field_name="body")
        _required_text(self.provider_mode, field_name="provider_mode", max_length=64)
        _required_text(self.idempotency_key, field_name="idempotency_key", max_length=256)
        _required_text(self.correlation_id, field_name="correlation_id", max_length=256)
        if self.workflow_run_id is not None:
            _required_text(self.workflow_run_id, field_name="workflow_run_id", max_length=128)

    @classmethod
    def from_payload(cls, payload: Mapping[str, Any]) -> "MessageDispatch":
        if payload.get("direction", "outbound") != "outbound":
            raise ValueError("only outbound message dispatches are supported")
        channel = _required_text(payload.get("channel"), field_name="channel", max_length=32)
        if channel not in {"email", "sms", "voice", "whatsapp"}:
            raise ValueError("channel is not supported")
        workflow_run_id = payload.get("workflow_run_id")
        subject = payload.get("subject")
        return cls(
            message_id=_required_text(payload.get("message_id"), field_name="message_id"),
            conversation_id=_required_text(
                payload.get("conversation_id"), field_name="conversation_id"
            ),
            contact_id=_required_text(payload.get("contact_id"), field_name="contact_id"),
            channel=channel,  # type: ignore[arg-type]
            recipient=_required_text(payload.get("recipient"), field_name="recipient"),
            body=_required_text(payload.get("body"), field_name="body"),
            provider_mode=_required_text(
                payload.get("provider_mode"), field_name="provider_mode"
            ),
            idempotency_key=_required_text(
                payload.get("idempotency_key"), field_name="idempotency_key"
            ),
            correlation_id=_required_text(
                payload.get("correlation_id"), field_name="correlation_id"
            ),
            workflow_run_id=(
                _required_text(workflow_run_id, field_name="workflow_run_id")
                if workflow_run_id is not None
                else None
            ),
            subject=(str(subject).strip() if subject is not None else None),
        )


@dataclass(frozen=True)
class DispatchResult:
    provider: str
    channel: MessageChannel
    provider_message_id: str
    provider_status: str
    idempotency_key: str
    correlation_id: str
    accepted_at: datetime
    provider_idempotency: bool
    metadata: Mapping[str, str] = field(default_factory=dict, repr=False)


@runtime_checkable
class MessageProviderAdapter(Protocol):
    provider_name: str
    supported_channels: frozenset[MessageChannel]

    async def send(self, message: MessageDispatch) -> DispatchResult:
        """Submit one outbound message or raise ``ProviderDispatchError``."""
