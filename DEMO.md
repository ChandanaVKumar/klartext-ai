# Amtly demo

Run `pnpm install --frozen-lockfile`, `pnpm build`, then `pnpm exec next start --hostname 127.0.0.1 --port 3271`. Run `pnpm test` and `pnpm typecheck` from the integration checkout. With the preview running, use `AMTLY_PREVIEW_URL=http://127.0.0.1:3271 node tests/browser/demo-smoke.mjs` for the Chrome smoke test.

- **Plan a move.** Use Describe a task and the Berlin move with a vehicle case. Change the city in the parent and inspect the child's reset steps.
- **Plan a business.** Enter “I want to open a café in Berlin” and change the alcohol answer. Inspect the remaining steps and official links.
- **Review a letter.** Use the fictional permit or a text PDF. Review the extracted text. The local verifier rejects a mismatched or unreadable plate. Approve an edited sample reply, then download the PDF, answer sheet and calendar entry.
- **Check a suspicious letter.** Use a synthetic request from `SHIELD_SAMPLES` in `lib/shield/findings.ts`. Check the evidence and safe verification steps before approving anything.
- **Reconcile a follow-up.** Paste a receipt with matching reference, explicit receipt date and document list. Review the sender and confirm. Paste a follow-up for local comparison.

## Data handling

The private browser workflow uses local PDF text extraction and deterministic checks. Images and scanned pages require user transcription here. Cases and exports are local to the browser profile. This is not encrypted browser storage. The server account API and external voice callbacks are disabled. The browser has no microphone or camera permission from this app. Keep deployments intended for private use bound to localhost.

## Optional private Grok analysis

The default is fixture mode, even with a provider key in the process. Review the categories shown under **Review what AI can see**. To make one approved live call, verify billing, set `AMTLY_ENABLE_PRIVATE_GROK=1` with the event Grok Build user key in a private local environment, restart, and click **Analyze these categories**. Verify that usage is covered by the grant. The API accepts only fixed categories. The provider adapter rejects free text, URLs, identifiers, dates and files. One live attempt is permitted per server process. Turn the switch off and restart after the demo. This protects the values in the source letter while allowing broad case categories to be sent over the wire.

The bundled Mazed worker is a separate integration artifact, not started by this app. The worker previously joined a room, but spoken output was not verified. Voice in this private workspace is guided text. Do not send real case information to a model for a demo.
