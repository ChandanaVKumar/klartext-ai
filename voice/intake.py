"""Forward one confirmed answer from the local worker to Klartext over loopback."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from urllib.parse import urlparse

DEFAULT_CALLBACK = "http://127.0.0.1:3271/api/voice/callback"
KNOWN_ERRORS = {"wrong-token", "duplicate", "expired", "cancelled", "stale", "malformed", "case"}


class IntakeError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def callback_url() -> str:
    raw = os.environ.get("AMTLY_VOICE_CALLBACK_URL", "").strip()
    if not raw:
        return DEFAULT_CALLBACK
    parsed = urlparse(raw)
    if (
        parsed.scheme != "http"
        or parsed.hostname not in {"127.0.0.1", "localhost"}
        or parsed.username
        or parsed.password
        or parsed.query
        or parsed.fragment
        or parsed.path.rstrip("/") != "/api/voice/callback"
    ):
        raise IntakeError("callback-not-loopback")
    port = f":{parsed.port}" if parsed.port else ""
    return f"http://{parsed.hostname}{port}/api/voice/callback"


def _post(payload: dict) -> dict:
    token = os.environ.get("MAZED_CALLBACK_TOKEN", "").strip()
    if not token:
        raise IntakeError("callback-token-missing")
    request = urllib.request.Request(
        callback_url(),
        data=json.dumps(payload).encode(),
        headers={
            "content-type": "application/json",
            "x-amtly-voice-token": token,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            body = json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        try:
            body = json.loads(error.read().decode())
        except (json.JSONDecodeError, OSError):
            raise IntakeError("amtly-unavailable") from None
        code = body.get("error") if isinstance(body, dict) else None
        raise IntakeError(code if code in KNOWN_ERRORS else "rejected") from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        raise IntakeError("amtly-unavailable") from None
    if not isinstance(body, dict):
        raise IntakeError("rejected")
    return body


def load_intake(pairing_code: str) -> dict:
    body = _post({"action": "context", "code": pairing_code.strip()})
    return {
        "status": body.get("status"),
        "fieldKey": body.get("fieldKey"),
        "choices": body.get("choices") or [],
        "goal": body.get("goal"),
        "municipality": body.get("municipality"),
        "caseId": body.get("caseId"),
        "revision": body.get("revision"),
    }


def forward_confirmed_answer(pairing_code: str, answer: str) -> dict:
    body = _post({
        "action": "answer",
        "code": pairing_code.strip(),
        "answer": answer.strip(),
    })
    return {
        "ok": body.get("ok") is True,
        "fieldKey": body.get("fieldKey"),
        "caseId": body.get("caseId"),
        "revision": body.get("revision"),
    }
