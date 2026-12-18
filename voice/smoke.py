"""One short local Percept-1 room. Not a unit test and not a hosted deploy.

Prints one redacted result line, then deletes the room.
"""

from __future__ import annotations

import asyncio
import contextlib
import datetime
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env.local")
os.environ.setdefault("LIVEKIT_LOG_LEVEL", "error")

REQUIRED = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")


def redact(text: str) -> str:
    cleaned = text
    for name in (*REQUIRED, "MAZED_CALLBACK_TOKEN", "MAZED_API_URL"):
        value = os.environ.get(name, "").strip()
        if value:
            cleaned = cleaned.replace(value, "[redacted]")
    return " ".join(cleaned.split())[:240]


def report(joined: str, answered: str, text_chars: int, state: str, error: str) -> None:
    print(
        f"SMOKE joined={joined} answered={answered} text_chars={text_chars} state={state} error={redact(error)}",
        flush=True,
    )


async def run() -> int:
    missing = [name for name in REQUIRED if not os.environ.get(name, "").strip()]
    if missing:
        report("no", "no", 0, "none", "missing " + ",".join(missing))
        return 1

    import logging

    captured: list[str] = []

    class Capture(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            if record.levelno >= logging.ERROR:
                captured.append(record.getMessage())

    logging.getLogger().addHandler(Capture())
    logging.getLogger().setLevel(logging.ERROR)

    from livekit import api, rtc
    from livekit.plugins.mazed import PerceptError

    from agent import make_session, start_intake

    room_name = f"amtly-smoke-{secrets.token_hex(4)}"
    lk = api.LiveKitAPI()
    room = rtc.Room()
    session = None
    joined = "no"
    answered = "no"
    states: list[str] = []
    text_chars = 0
    error = ""
    code = 1
    try:
        await lk.room.create_room(
            api.CreateRoomRequest(
                name=room_name,
                empty_timeout=45,
                departure_timeout=5,
                max_participants=3,
            )
        )
        token = (
            api.AccessToken()
            .with_identity("amtly-caller")
            .with_name("Klartext caller")
            .with_ttl(datetime.timedelta(minutes=5))
            .with_grants(
                api.VideoGrants(
                    room_join=True,
                    room=room_name,
                    can_publish=True,
                    can_subscribe=True,
                    can_publish_data=True,
                )
            )
            .to_jwt()
        )
        await room.connect(os.environ["LIVEKIT_URL"], token)
        joined_ev = asyncio.Event()
        reply_ev = asyncio.Event()

        def percept_present() -> bool:
            return any(identity.startswith("percept-1") for identity in room.remote_participants)

        def on_participant(participant) -> None:
            if participant.identity.startswith("percept-1"):
                joined_ev.set()

        def on_state(ev) -> None:
            state = getattr(ev, "new_state", "")
            if state and state not in states:
                states.append(state)
            if state == "speaking":
                reply_ev.set()

        def on_item(ev) -> None:
            nonlocal answered, text_chars
            item = ev.item
            if getattr(item, "role", None) != "assistant":
                return
            content = (item.text_content or "").strip()
            if content:
                answered = "yes"
                text_chars = len(content)
                reply_ev.set()

        room.on("participant_connected", on_participant)
        session = make_session(room)
        session.on("agent_state_changed", on_state)
        session.on("conversation_item_added", on_item)
        await start_intake(session, room)
        if percept_present():
            joined_ev.set()
        await asyncio.wait_for(joined_ev.wait(), 40)
        joined = "yes"
        await asyncio.wait_for(reply_ev.wait(), 25)
        if answered != "yes" and "speaking" in states:
            answered = "yes"
        code = 0 if answered == "yes" else 2
    except asyncio.TimeoutError:
        joined = "yes" if joined == "yes" or percept_present() else "no"
        error = "timed out waiting for " + ("a reply" if joined == "yes" else "Percept-1 to join")
        if captured:
            error = captured[-1]
        code = 2 if joined == "yes" else 1
    except (PerceptError, Exception) as exc:
        error = type(exc).__name__ + ": " + str(exc)
        code = 1
    finally:
        if session is not None:
            with contextlib.suppress(Exception):
                await session.aclose()
        with contextlib.suppress(Exception):
            await room.disconnect()
        with contextlib.suppress(Exception):
            await lk.room.delete_room(api.DeleteRoomRequest(room=room_name))
        with contextlib.suppress(Exception):
            await lk.aclose()
    if captured and not error:
        error = captured[-1]
    report(joined, answered, text_chars, ",".join(states) or "none", error)
    return code


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run()))
