# Context interviews, local fact ledger and sponsor integrations

## Current behavior

`lib/interview.ts` chooses a moving, business or vehicle interview from the case kind. Goal recognition accepts generic business-starting and car-buying requests, not only café keywords. Relevant questions branch on confirmed answers: temporary versus permanent residence, domestic registration, online identity route, café alcohol/premises/hiring/legal form, or used/new/import/address vehicle tasks.

This is a deterministic policy layer around the agent, not a claim that a general model has independently verified every requirement. Other sectors and unreviewed municipalities are routed to official starting points and marked for individual review. The detailed company graph covers café and consulting; a different regulated profession needs a reviewed sector pack. The moving exception check is provisional and cites §27 BMG, including assigned-accommodation caveats.

`Snapshot.profile` stores only selected categorical facts, confirmation time and origin case. It is optional for existing snapshots. Settings controls suggestions; each fact must be explicitly remembered and later confirmed before reuse. No exact citizenship, permit number, address or identity document is requested. The ledger and case answers are local IndexedDB data, unencrypted in the browser. Forgetting a reusable fact removes it from the ledger, not the original case. Delete the case to remove its saved answers.

An answer is validated against the applicable question choices. Revision checks reject stale updates. Correcting an earlier answer clears downstream answers, checklist confirmations and approval. Changing municipality clears checklist confirmations and invalidates dependent cases. Approval remains blocked while contextual answers or municipality are missing.

## Mazed audio/vision companion

The call runs inside the app (`components/VoiceCall.tsx`, on the case screen and in the Call Amtly dialog). The browser joins the LiveKit room directly; `app/api/voice/call` relays start/stop/status to the local companion over loopback (via `node:http`, because port 4190 is on fetch's blocked-port list). Provider keys and the call budget stay in the companion. The app's Permissions-Policy allows camera, microphone and display capture for its own origin only; each still needs an explicit user action. `voice/companion.py` uses Percept-1 and LiveKit only; it creates no Grok, OpenAI or Anthropic call. Context is passed as one of four fixed categories, not as the saved profile or a raw case.

Set these **server-only** fields in the root `.env.local`:

```dotenv
AMTLY_ENABLE_VOICE=1
MAZED_API_KEY=
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
```

Install/build locally:

```sh
python3 -m venv voice/.venv
voice/.venv/bin/pip install -r voice/requirements.txt
npm --prefix voice/web install
npm --prefix voice/web run build
pnpm voice   # = voice/.venv/bin/python voice/companion.py
```

The companion listens at `http://127.0.0.1:4190`. A user must explicitly start the call after resolving microphone permission. Camera/screen sharing has separate consent and can be stopped independently. No recording is enabled and no transcript is persisted. The latest assistant caption may be held in RAM if supplied by the pinned plugin. Live media is **not locally redacted**; the UI and demo guide require fictional or already redacted material. This does not replace the strict document-to-Grok category boundary.

The companion uses the pinned official standalone Mazed plugin. Video is published as a LiveKit camera or screen-share track. Local hard stops cap each call at two minutes, with a durable 150-second reservation. At most ten reservations can be created through this installation. Concurrent calls, automatic retries and silent restarts are blocked. A reservation left unfinished by a crash disables fresh calls until the old provider room and usage are checked. Do not remove the ledger to bypass the limit. The current model may not deliver captions; audio transport alone does not establish semantic visual accuracy. Human validation against the fictional letter is required before claiming that demonstration succeeded.

Voice answers currently stay in the conversation. They do not update a saved profile, submit a form, book a slot or mutate a case automatically. Confirm conclusions in the case workspace.

## Olostep and Apify

`POST /api/sources` accepts only `{source, provider}` with strict enums and a 512-byte body limit. URLs come from a fixed public-source registry. Uploaded text, identifiers, arbitrary URLs, municipality free text and ledger values are rejected. The response is displayed as untrusted text, not executed or treated as an authority decision.

Environment gates (off in the example file):

```dotenv
AMTLY_ENABLE_SPONSOR_LOOKUP=0
AMTLY_SPONSOR_NO_PAYMENT_CONFIRMED=0
OLOSTEP_API_KEY=
APIFY_TOKEN=
```

Only enable the gates after confirming the intended free accounts, grants and absence of paid billing. Both keys are excluded from Git. A cache avoids repeat fetches within one running process. Persistent reservations are shared across server processes using a filesystem lock. A corrupted ledger or an existing lock blocks spending. No refunds are assumed after failures.

- Olostep: read-only credit preflight, minimum 1,000 available credits, one-page Markdown scrape with no AI extraction; 10-credit reservation per request, 100-credit local total. The account showed 1,000,000 promotional credits plus 500 setup credits before testing.
- Apify: Free-plan and usage-limit preflight, pinned official Website Content Crawler build `0.3.114`, `cheerio`, one page, concurrency one, zero request retries, 30-second actor timeout, no automatic restart. The actor requires Apify's default datacenter proxy; no residential group is requested. `maxTotalChargeUsd=0.1` caps each run; local reservation total is $0.50. Dataset retrieval returns at most one item.
- Apify's account limit was $55 with $50 event credit plus the $5 free allowance, and no card saved in the supplied dashboard. The API refused lowering the account cap because the account is Free; it was not upgraded. The app adds the smaller per-run and local caps above.

There are no purchase, top-up, refill, subscription or paid fallback API calls. The meters cover this local installation only and cannot account for another tool or machine using the same account. Do not deploy this filesystem ledger across isolated serverless instances; use a shared transactional store before a hosted rollout.

## Verification

Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `node tests/browser/demo-smoke.mjs` against the local production preview. Unit tests cover distinct interviews, conditional questions, explicit saved-fact reuse, correction invalidation, stale rejection, budget exhaustion, concurrent reservations, unreadable ledgers and provider-off behavior. Existing privacy tests ensure original personal values cannot enter the Grok request.

Browser smoke checks local PDFs, attachment matching, approvals/downloads, linked cases, company questions, suspicious-letter pause, receipts, persistence and the closed-category payload. It makes no third-party browser requests and does not start voice calls or sponsor refreshes.

Official references consulted:

- https://www.gesetze-im-internet.de/bmg/__27.html
- https://service.berlin.de/dienstleistung/120686/
- https://service.berlin.de/dienstleistung/120882/
- https://service.berlin.de/dienstleistung/329036/
- https://docs.olostep.com/balance-billing/balance-and-billing
- https://docs.olostep.com/features/scrapes
- https://docs.apify.com/api/v2/actors-runs-post
- https://docs.apify.com/api/v2/users-me-limits-put

## Live checks in this session

Olostep returned the official Berlin registration page; the subsequent balance was 1,000,499 credits. Apify returned a one-page crawl of the same official page with its per-run cap; the account usage check showed approximately $0.000328 at that time. A first rejected attempt did not launch an actor, but its local reservation was conservatively retained.

Two automated fictional audio/video sessions verified audio transport (38.8 and 38.4 seconds) without obtaining usable captions. The user subsequently tested voice and visual sharing in Chrome and confirmed that it worked well and the answers were good. This is a human functional check, not a benchmark or proof of arbitrary-document accuracy. Orca screen sharing was not usable in that test; use Chrome for the demo. Browser media is bundled locally with livekit-client 2.26.3.
