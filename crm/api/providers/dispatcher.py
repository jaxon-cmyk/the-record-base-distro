from __future__ import annotations

from typing import Any, Mapping

from .contracts import (
    DispatchResult,
    MessageChannel,
    MessageDispatch,
    MessageProviderAdapter,
)
from .errors import ProviderDispatchError, ProviderErrorKind, ProviderFailure
from .sandbox import SandboxMessageAdapter


class MessageDispatcher:
    """Resolve replaceable adapters by ``(provider_mode, channel)``."""

    def __init__(self) -> None:
        self._adapters: dict[tuple[str, MessageChannel], MessageProviderAdapter] = {}

    def register(
        self,
        *,
        provider_mode: str,
        channel: MessageChannel,
        adapter: MessageProviderAdapter,
    ) -> None:
        mode = provider_mode.strip()
        if not mode:
            raise ValueError("provider_mode is required")
        if channel not in adapter.supported_channels:
            raise ValueError(
                f"{adapter.provider_name} does not advertise support for {channel}"
            )
        self._adapters[(mode, channel)] = adapter

    async def dispatch(self, message: MessageDispatch) -> DispatchResult:
        adapter = self._adapters.get((message.provider_mode, message.channel))
        if adapter is None:
            raise ProviderDispatchError(
                ProviderFailure(
                    provider=message.provider_mode,
                    kind=ProviderErrorKind.UNSUPPORTED,
                    retryable=False,
                    delivery_unknown=False,
                    idempotency_key=message.idempotency_key,
                    correlation_id=message.correlation_id,
                )
            )
        return await adapter.send(message)


def sandbox_dispatcher() -> MessageDispatcher:
    dispatcher = MessageDispatcher()
    adapter = SandboxMessageAdapter()
    for channel in adapter.supported_channels:
        dispatcher.register(provider_mode="sandbox", channel=channel, adapter=adapter)
    return dispatcher


_DEFAULT_DISPATCHER = sandbox_dispatcher()


async def dispatch_message(
    payload: MessageDispatch | Mapping[str, Any],
    *,
    dispatcher: MessageDispatcher | None = None,
) -> DispatchResult:
    """Dispatch an outbox payload through an explicitly selected provider.

    The module default deliberately contains only the no-network sandbox
    adapter. Production providers must be registered with dedicated CRM
    credentials by the worker bootstrap; there is no TRB credential fallback.
    """

    message = (
        payload if isinstance(payload, MessageDispatch) else MessageDispatch.from_payload(payload)
    )
    return await (dispatcher or _DEFAULT_DISPATCHER).dispatch(message)

