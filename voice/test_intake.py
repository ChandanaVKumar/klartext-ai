import json
import os
import pathlib
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import intake


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("content-length", "0"))
        payload = json.loads(self.rfile.read(length).decode())
        token = self.headers.get("x-amtly-voice-token")
        self.server.seen.append((token, payload))  # type: ignore[attr-defined]
        if token != "test-callback":
            body = {"error": "wrong-token"}
            status = 401
        elif payload.get("action") == "context":
            body = {"ok": True, "status": "waiting", "fieldKey": "municipality", "choices": ["Berlin"], "revision": 3}
            status = 200
        elif payload.get("answer") == "Berlin":
            body = {"ok": True, "fieldKey": "municipality", "caseId": "case-1", "revision": 3}
            status = 200
        else:
            body = {"error": "duplicate"}
            status = 409
        encoded = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, fmt, *args):
        return


class IntakeTests(unittest.TestCase):
    def setUp(self):
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.seen = []
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        port = self.server.server_address[1]
        os.environ["AMTLY_VOICE_CALLBACK_URL"] = f"http://127.0.0.1:{port}/api/voice/callback"
        os.environ["MAZED_CALLBACK_TOKEN"] = "test-callback"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        os.environ.pop("AMTLY_VOICE_CALLBACK_URL", None)
        os.environ.pop("MAZED_CALLBACK_TOKEN", None)

    def test_loopback_round_trip_hides_the_token_from_the_tool_arguments(self):
        question = intake.load_intake("12345678")
        saved = intake.forward_confirmed_answer("12345678", "Berlin")
        self.assertEqual(question["fieldKey"], "municipality")
        self.assertEqual(saved["caseId"], "case-1")
        self.assertEqual(self.server.seen[0][0], "test-callback")
        self.assertNotIn("token", self.server.seen[1][1])
        with self.assertRaises(intake.IntakeError) as caught:
            intake.forward_confirmed_answer("12345678", "Hamburg")
        self.assertEqual(caught.exception.code, "duplicate")

    def test_rejects_a_non_loopback_callback(self):
        os.environ["AMTLY_VOICE_CALLBACK_URL"] = "https://example.test/api/voice/callback"
        with self.assertRaises(intake.IntakeError) as caught:
            intake.callback_url()
        self.assertEqual(caught.exception.code, "callback-not-loopback")

    def test_worker_source_stays_on_percept_and_livekit(self):
        text = pathlib.Path(__file__).with_name("agent.py").read_text()
        self.assertIn("record=False", text)
        self.assertIn("RealtimeModel", text)
        self.assertNotIn("stt=", text)
        self.assertNotIn("tts=", text)
        self.assertNotIn("vad=", text)
        lowered = text.lower()
        for banned in ("openai", "cartesia", "deepgram", "egress", "inference"):
            self.assertNotIn(banned, lowered)


if __name__ == "__main__":
    unittest.main()
