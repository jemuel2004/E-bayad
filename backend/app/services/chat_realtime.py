"""Realtime layer for chat: WebSocket connections, presence, typing and
call signaling (WebRTC offers/answers/ICE are relayed, media never touches
the server - it flows peer to peer).

Single-process by design, like the rest of this app (one uvicorn worker):
connections and active calls live in memory. Sync code (REST endpoints,
background jobs) pushes events through hub.publish(), which hands the send
to the event loop thread-safely.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Iterable

from fastapi import WebSocket

logger = logging.getLogger("ebayad")

RING_TIMEOUT_SECONDS = 45


class Connection:
    def __init__(self, websocket: WebSocket, user_id: int, user_info: dict[str, Any]):
        self.websocket = websocket
        self.user_id = user_id
        self.user_info = user_info
        self.contacts: set[int] = set()
        self._send_lock = asyncio.Lock()
        self.last_typing: dict[int, float] = {}

    async def send(self, payload: dict[str, Any]) -> bool:
        try:
            async with self._send_lock:
                await self.websocket.send_json(payload)
            return True
        except Exception:
            return False


class RealtimeHub:
    def __init__(self) -> None:
        self.loop: asyncio.AbstractEventLoop | None = None
        self._by_user: dict[int, set[Connection]] = defaultdict(set)

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self.loop = loop

    def add(self, conn: Connection) -> bool:
        first = not self._by_user.get(conn.user_id)
        self._by_user[conn.user_id].add(conn)
        return first

    def remove(self, conn: Connection) -> bool:
        conns = self._by_user.get(conn.user_id)
        if not conns:
            return False
        conns.discard(conn)
        if not conns:
            self._by_user.pop(conn.user_id, None)
            return True
        return False

    def is_online(self, user_id: int) -> bool:
        return bool(self._by_user.get(user_id))

    def online_among(self, user_ids: Iterable[int]) -> list[int]:
        return [uid for uid in set(user_ids) if self.is_online(uid)]

    def connections_for(self, user_id: int) -> list[Connection]:
        return list(self._by_user.get(user_id, ()))

    async def send_to_users(
        self,
        user_ids: Iterable[int],
        payload: dict[str, Any],
        exclude: Connection | None = None,
    ) -> None:
        targets = [
            conn
            for uid in set(user_ids)
            for conn in self.connections_for(uid)
            if conn is not exclude
        ]
        if targets:
            await asyncio.gather(*(conn.send(payload) for conn in targets))

    async def send_to_role(self, role: str, payload: dict[str, Any]) -> None:
        targets = [
            conn
            for conns in list(self._by_user.values())
            for conn in list(conns)
            if conn.user_info.get("role") == role
        ]
        if targets:
            await asyncio.gather(*(conn.send(payload) for conn in targets))

    def publish_to_role(self, role: str, payload: dict[str, Any]) -> None:
        """Thread-safe push to every connected user with this role."""
        if self.loop is None or self.loop.is_closed():
            return
        try:
            asyncio.run_coroutine_threadsafe(self.send_to_role(role, payload), self.loop)
        except RuntimeError:
            logger.debug("Realtime publish skipped: event loop not running.")

    def publish(self, user_ids: Iterable[int], payload: dict[str, Any]) -> None:
        """Thread-safe fire-and-forget push, for sync code."""
        if self.loop is None or self.loop.is_closed():
            return
        ids = list(set(user_ids))
        if not ids:
            return
        try:
            asyncio.run_coroutine_threadsafe(self.send_to_users(ids, payload), self.loop)
        except RuntimeError:
            logger.debug("Realtime publish skipped: event loop not running.")


hub = RealtimeHub()


# ---------------------------------------------------------------------------
# Calls
# ---------------------------------------------------------------------------


@dataclass
class Call:
    id: str
    conversation_id: int
    conversation_kind: str
    conversation_name: str | None
    media: str  # "video" | "audio"
    caller: dict[str, Any]
    member_ids: set[int]
    started_at: float = field(default_factory=time.monotonic)
    answered_at: float | None = None
    participants: dict[int, Connection] = field(default_factory=dict)
    declined_by: set[int] = field(default_factory=set)
    ring_task: asyncio.Task | None = None

    def summary(self) -> dict[str, Any]:
        return {
            "call_id": self.id,
            "conversation_id": self.conversation_id,
            "conversation_kind": self.conversation_kind,
            "conversation_name": self.conversation_name,
            "media": self.media,
            "caller": self.caller,
            "participant_ids": list(self.participants.keys()),
            "answered": self.answered_at is not None,
        }


# Set by the API layer: persists the call log message and returns it
# serialized (or None). Runs in a worker thread.
CallLogWriter = Callable[[int, int, str, str, int], Awaitable[dict[str, Any] | None]]


class CallRegistry:
    def __init__(self) -> None:
        self.calls: dict[str, Call] = {}
        self.by_conversation: dict[int, str] = {}
        self.write_log: CallLogWriter | None = None

    def get(self, call_id: str) -> Call | None:
        return self.calls.get(call_id)

    def for_conversation(self, conversation_id: int) -> Call | None:
        call_id = self.by_conversation.get(conversation_id)
        return self.calls.get(call_id) if call_id else None

    def ringing_for(self, user_id: int) -> list[Call]:
        return [
            c
            for c in self.calls.values()
            if user_id in c.member_ids and user_id not in c.participants
        ]

    async def _broadcast_state(self, call: Call, active: bool) -> None:
        await hub.send_to_users(
            call.member_ids,
            {
                "type": "call.state",
                "conversation_id": call.conversation_id,
                "active": active,
                "call": call.summary() if active else None,
            },
        )

    async def start(self, conn: Connection, context: dict[str, Any], conversation_id: int, media: str) -> None:
        existing = self.for_conversation(conversation_id)
        if existing is not None:
            await conn.send({"type": "call.exists", "call": existing.summary()})
            return
        call = Call(
            id=uuid.uuid4().hex,
            conversation_id=conversation_id,
            conversation_kind=context["kind"],
            conversation_name=context.get("name"),
            media="audio" if media == "audio" else "video",
            caller=conn.user_info,
            member_ids=set(context["member_ids"]),
        )
        call.participants[conn.user_id] = conn
        self.calls[call.id] = call
        self.by_conversation[conversation_id] = call.id
        call.ring_task = asyncio.create_task(self._ring_timeout(call.id))

        await conn.send({"type": "call.started", "call": call.summary()})
        await hub.send_to_users(
            call.member_ids - {conn.user_id}, {"type": "call.incoming", "call": call.summary()}
        )
        # The caller's other tabs shouldn't ring for their own call.
        await self._broadcast_state(call, True)

    async def _ring_timeout(self, call_id: str) -> None:
        try:
            await asyncio.sleep(RING_TIMEOUT_SECONDS)
        except asyncio.CancelledError:
            return
        call = self.calls.get(call_id)
        if call is not None and call.answered_at is None:
            await self.end(call, "missed")

    async def join(self, conn: Connection, call_id: str) -> None:
        call = self.calls.get(call_id)
        if call is None or conn.user_id not in call.member_ids:
            await conn.send({"type": "call.unavailable", "call_id": call_id})
            return
        current = call.participants.get(conn.user_id)
        if current is not None and current is not conn:
            await conn.send(
                {
                    "type": "call.error",
                    "call_id": call_id,
                    "message": "You're already in this call in another window.",
                }
            )
            return
        existing = [c for uid, c in call.participants.items() if uid != conn.user_id]
        call.participants[conn.user_id] = conn
        call.declined_by.discard(conn.user_id)
        if call.answered_at is None:
            call.answered_at = time.monotonic()
            if call.ring_task:
                call.ring_task.cancel()

        await conn.send(
            {
                "type": "call.joined",
                "call": call.summary(),
                "participants": [c.user_info for c in existing],
            }
        )
        for other in existing:
            await other.send(
                {"type": "call.participant_joined", "call_id": call.id, "user": conn.user_info}
            )
        # Stop the ringing in this user's other tabs/devices.
        for other_tab in hub.connections_for(conn.user_id):
            if other_tab is not conn:
                await other_tab.send({"type": "call.answered_elsewhere", "call_id": call.id})
        await self._broadcast_state(call, True)

    async def decline(self, conn: Connection, call_id: str) -> None:
        call = self.calls.get(call_id)
        if call is None or conn.user_id not in call.member_ids:
            return
        call.declined_by.add(conn.user_id)
        for participant in call.participants.values():
            await participant.send(
                {"type": "call.declined", "call_id": call.id, "user": conn.user_info}
            )
        # Stop ringing on the decliner's other tabs too.
        for tab in hub.connections_for(conn.user_id):
            if tab is not conn:
                await tab.send({"type": "call.answered_elsewhere", "call_id": call.id})
        everyone_else = call.member_ids - set(call.participants.keys())
        if call.answered_at is None and everyone_else and everyone_else <= call.declined_by:
            await self.end(call, "declined")

    async def leave(self, conn: Connection, call_id: str) -> None:
        call = self.calls.get(call_id)
        if call is None or call.participants.get(conn.user_id) is not conn:
            return
        del call.participants[conn.user_id]
        for participant in call.participants.values():
            await participant.send(
                {"type": "call.participant_left", "call_id": call.id, "user_id": conn.user_id}
            )
        if call.answered_at is None:
            # The caller hung up before anyone answered.
            if not call.participants:
                await self.end(call, "missed")
            return
        if len(call.participants) <= 1:
            await self.end(call, "completed")
        else:
            await self._broadcast_state(call, True)

    async def end(self, call: Call, status: str) -> None:
        if self.calls.pop(call.id, None) is None:
            return
        self.by_conversation.pop(call.conversation_id, None)
        if call.ring_task and not call.ring_task.done():
            call.ring_task.cancel()
        await hub.send_to_users(
            call.member_ids, {"type": "call.ended", "call_id": call.id, "reason": status}
        )
        await self._broadcast_state(call, False)

        duration = int(time.monotonic() - call.answered_at) if call.answered_at else 0
        if self.write_log is not None:
            try:
                message = await self.write_log(
                    call.conversation_id, call.caller["id"], call.media, status, duration
                )
            except Exception:
                logger.exception("Could not save the call log message.")
                message = None
            if message is not None:
                await hub.send_to_users(
                    call.member_ids,
                    {
                        "type": "message.new",
                        "conversation_id": call.conversation_id,
                        "message": message,
                    },
                )

    async def relay(self, conn: Connection, call_id: str, to_user_id: int, data: Any) -> None:
        call = self.calls.get(call_id)
        if call is None or call.participants.get(conn.user_id) is not conn:
            return
        target = call.participants.get(to_user_id)
        if target is not None:
            await target.send(
                {"type": "rtc.signal", "call_id": call_id, "from": conn.user_id, "data": data}
            )

    async def media_state(self, conn: Connection, call_id: str, audio: bool, video: bool) -> None:
        call = self.calls.get(call_id)
        if call is None or call.participants.get(conn.user_id) is not conn:
            return
        for uid, participant in call.participants.items():
            if uid != conn.user_id:
                await participant.send(
                    {
                        "type": "call.media",
                        "call_id": call_id,
                        "user_id": conn.user_id,
                        "audio": bool(audio),
                        "video": bool(video),
                    }
                )

    async def handle_disconnect(self, conn: Connection) -> None:
        for call in list(self.calls.values()):
            if call.participants.get(conn.user_id) is conn:
                await self.leave(conn, call.id)


calls = CallRegistry()
