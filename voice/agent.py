"""Local Percept-1 intake worker.

Official quickstart shape: one LiveKit AgentSession, Percept-1 as the only
model, tools running in this process. No hosted worker and no recording.
"""

from __future__ import annotations

import json
from pathlib import Path

from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    ToolError,
    cli,
    function_tool,
)
from livekit.plugins import mazed

from intake import IntakeError, forward_confirmed_answer, load_intake

INSTRUCTIONS = """You are Klara, Klartext's English intake assistant.
Percept-1 understands English only, so speak English even if a place name is German.
Ask the caller to read the eight-digit pairing code on their Klartext screen.
Call load_intake_question with that code before asking anything else.
Ask only the single question it returns. If it lists choices, offer only those choices.
Ask the caller to confirm the answer, then call submit_confirmed_answer once.
Never invent a code, an answer, a municipality, or a case detail.
Never ask for the browser token, a password, or any other secret. The pairing code expires quickly.
If a tool returns an error, say that error briefly and stop.
Keep every reply to one or two short sentences."""


@function_tool
async def load_intake_question(pairing_code: str) -> str:
    """Load the one Klartext question for the pairing code the caller just read.

    Args:
        pairing_code: the eight-digit code shown on the Klartext screen
    """
    try:
        found = load_intake(pairing_code)
    except IntakeError as exc:
        raise ToolError(exc.code) from None
    return json.dumps(found)


@function_tool
async def submit_confirmed_answer(pairing_code: str, answer: str) -> str:
    """Send the caller's confirmed answer to Klartext. Use it once, after they confirm.

    Args:
        pairing_code: the eight-digit code shown on the Klartext screen
        answer: the answer the caller explicitly confirmed
    """
    try:
        saved = forward_confirmed_answer(pairing_code, answer)
    except IntakeError as exc:
        raise ToolError(exc.code) from None
    return json.dumps(saved)


def make_agent() -> Agent:
    return Agent(
        instructions=INSTRUCTIONS,
        tools=[load_intake_question, submit_confirmed_answer],
    )


def make_session(room=None) -> AgentSession:
    model_args = {"voice": "derek", "keyterms": ["Klartext", "Klara"]}
    if room is not None:
        model_args["room"] = room
    return AgentSession(
        llm=mazed.realtime.RealtimeModel(**model_args),
        user_away_timeout=None,
    )


async def start_intake(session: AgentSession, room):
    await session.start(agent=make_agent(), room=room, record=False)
    return session.generate_reply(
        instructions="Greet the caller in one short English sentence and ask for the eight-digit Klartext code. Do not call a tool yet.",
        tool_choice="none",
    )


server = AgentServer()


@server.rtc_session(agent_name="amtly-intake")
async def entrypoint(ctx: JobContext):
    await ctx.connect()
    session = make_session()
    await start_intake(session, ctx.room)


if __name__ == "__main__":
    load_dotenv(Path(__file__).resolve().parents[1] / ".env.local")
    cli.run_app(server)
