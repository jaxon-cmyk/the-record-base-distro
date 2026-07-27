from __future__ import annotations

import asyncio
import hashlib
from datetime import datetime, timezone

from .contracts import DispatchResult, MessageChannel, MessageDispatch
from .errors import ProviderDispatchError, ProviderErrorKind, ProviderFailure


class SandboxMessageAdapter:
    provider_name = "sandbox"
    supported_channels: frozenset[MessageChannel] = frozenset(
        {"email", "sms", "voice", "whatsapp"}
    )

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._dispatch_hashes: dict[tuple[str, str], str] = {}
        self._results: dict[tuple[str, str], DispatchResult] = {}

    @staticmethod
    def _message_hash(message: MessageDispatch) -> str:
        digest = hashlib.sha256()
        for value in (
            message.message_id,
            message.conversation_id,
            message.contact_id,
            message.channel,
            message.recipient,
            message.body,
            message.provider_mode,
            message.correlation_id,
            message.workflow_run_id or "",
            message.subject or "",
        ):
            encoded = value.encode("utf-8")
            digest.update(len(encoded).to_bytes(8, "big"))
            digest.update(encoded)
        return digest.hexdigest()

    async def send(self, message: MessageDispatch) -> DispatchResult:
        if message.channel not in self.supported_channels:
            raise ProviderDispatchError(
                ProviderFailure(
                    provider=self.provider_name,
                    kind=ProviderErrorKind.UNSUPPORTED,
                    retryable=False,
                    delivery_unknown=False,
                    idempotency_key=message.idempotency_key,
                    correlation_id=message.correlation_id,
                )
            )

        cache_key = (message.channel, message.idempotency_key)
        message_hash = self._message_hash(message)
        async with self._lock:
            previous_hash = self._dispatch_hashes.get(cache_key)
            if previous_hash is not None:
                if previous_hash != message_hash:
                    raise ProviderDispatchError(
                        ProviderFailure(
                            provider=self.provider_name,
                            kind=ProviderErrorKind.CONFLICT,
                            retryable=False,
                            delivery_unknown=False,
                            idempotency_key=message.idempotency_key,
                            correlation_id=message.correlation_id,
                            provider_code="idempotency_conflict",
                        )
                    )
                return self._results[cache_key]

            provider_message_id = "sandbox_" + hashlib.sha256(
                f"{message.channel}:{message.idempotency_key}".encode("utf-8")
            ).hexdigest()[:32]
            result = DispatchResult(
                provider=self.provider_name,
                channel=message.channel,
                provider_message_id=provider_message_id,
                provider_status="accepted",
                idempotency_key=message.idempotency_key,
                correlation_id=message.correlation_id,
                accepted_at=datetime.now(timezone.utc),
                provider_idempotency=True,
                metadata={"mode": "sandbox"},
            )
            # Retain only a digest and the normalized result, never the recipient
            # or message body.
            self._dispatch_hashes[cache_key] = message_hash
            self._results[cache_key] = result
            return result

