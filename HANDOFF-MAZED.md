# Mazed handoff

Percept-1 is a LiveKit realtime model. This branch does not use a hosted Mazed call URL. `MAZED_CALL_URL` is ignored. `MAZED_API_URL` is optional and defaults to `https://percept.mazed.ai`.

Browser pairing stays simulated. `GET /api/voice` keeps `live: false` and `mode: "simulated"` and does not return a call URL. A room join from the smoke test is not treated as a verified call.

## Credentials

Server-side only, in gitignored `.env.local`. Never put them in the browser, a room name, or a tool argument.

| Name | Required for a room | Notes |
|---|---|---|
| `MAZED_API_KEY` | Yes | Percept-1 beta key. The plugin sends it only to `https://percept.mazed.ai`. |
| `LIVEKIT_URL` | Yes | Public LiveKit project URL. Percept-1 connects to it from Mazed's network, so a localhost server cannot work. |
| `LIVEKIT_API_KEY` | Yes | Used in this process to mint Percept-1's room token. |
| `LIVEKIT_API_SECRET` | Yes | Stays in this process. The plugin does not send the secret to Mazed. |
| `MAZED_CALLBACK_TOKEN` | For answer delivery | Authenticates the worker's loopback POST. Not a LiveKit or Mazed credential. |
| `MAZED_API_URL` | No | Set only if Mazed gives a different API host. |
| `AMTLY_VOICE_CALLBACK_URL` | No | Defaults to `http://127.0.0.1:3271/api/voice/callback`. The worker refuses any host other than loopback. |

Python 3.10+ is required. This worktree used Python 3.12.7. Install the worker packages with:

```bash
python3 -m venv voice/.venv
voice/.venv/bin/pip install -r voice/requirements.txt
```

The wheel is `https://percept.mazed.ai/downloads/livekit_plugins_mazed-0.1.0-py3-none-any.whl` with `livekit-agents~=1.8`. The virtualenv is gitignored.

## Worker

`voice/agent.py` follows the Percept-1 quickstart. One `AgentSession`, `llm=mazed.realtime.RealtimeModel(voice="derek")`, no `stt`, `tts`, `vad`, or second model. `session.start(..., record=False)`. English only.

From the repo root, after the env file is present:

```bash
voice/.venv/bin/python voice/agent.py dev
```

`dev` runs locally and registers with the LiveKit project. It does not deploy a hosted worker. Do not enable LiveKit Inference, change the project plan, or start a recording.

The agent name is `amtly-intake`. Join from the LiveKit Agent Console or an existing LiveKit frontend, by an explicit action. This server never opens a window and never returns a Mazed URL.

## Browser contract

Unchanged actions on `POST /api/voice`, same-origin: `start`, `poll`, `end`, `answer`. Added actions: `provider-end` and `ack`.

`start` returns the eight-digit code, the browser token, `expiresAt`, `caseId`, `revision`, `fieldKey`, `choices`, and `handoff.callUrl: null`. The token is for `poll`, `end`, `ack`, `answer`, and `provider-end` only. It is not spoken and is not sent to Mazed or LiveKit.

`end` cancels the pairing. Later answers return `cancelled`. `provider-end` only records that the room should be closed. It does not cancel the pairing.

The code expires after 10 minutes. A second answer returns `duplicate` and leaves the first answer in place. A poll whose `revision` differs from the revision captured at `start` returns `stale` and does not deliver the answer. The browser confirms by `ack`. Until then, `poll` returns the answer once it exists, with `caseId`, `revision`, and `deliveryId`. After `ack`, `poll` omits the answer.

## Worker tools and callback

Both tools run in the worker process. Percept-1 sees their name, description, and result. It does not see the callback token.

1. `load_intake_question(pairing_code)` after the caller reads the eight-digit code.
2. Ask only that question. If `choices` is present, offer those choices.
3. `submit_confirmed_answer(pairing_code, answer)` once, after the caller confirms.

Each tool POSTs JSON to the loopback callback:

```http
POST /api/voice/callback
x-amtly-voice-token: <MAZED_CALLBACK_TOKEN>
content-type: application/json
```

Context body: `{"action":"context","code":"<8 digits>"}`.

Answer body: `{"action":"answer","code":"<8 digits>","answer":"<confirmed answer>"}`.

There is no browser token in either body. Header mismatch returns `401` `wrong-token`. A second answer returns `409` `duplicate`. Expiry, cancellation, a mismatched case, a bad choice, and a mismatched revision return `400` with `expired`, `cancelled`, `case`, `malformed`, or `stale`.

Pairing state is in memory in one Node process.

## Smoke test

`voice/smoke.py` opens one short room with the same session startup, waits for a `percept-1` participant and a spoken reply, then closes the session and deletes the room. It does not deploy, record, or select another model.

Observed on this worktree after the LiveKit room-list check:

- Percept-1 joined the room.
- The session reached `listening`.
- No assistant transcript and no `speaking` state appeared within 25 seconds of the join.
- The room was deleted afterward.

That is a join without an answer. Do not describe it as a completed call.
