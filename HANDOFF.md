# Amtly handoff

Checkpoint for parallel work. `main` holds the scaffold and shared contracts. `feature/intelligence` holds Grok Build, planning, Shield, document reading, and Mazed pairing. The case workspace UI is not in this checkpoint.

Install and run from a clean clone:

```bash
pnpm install
cp .env.example .env.local
pnpm typecheck
pnpm dev
```

The dev server listens on `http://127.0.0.1:3271`. Production: `pnpm build && pnpm start`.

Copy the PDF.js worker before exercising upload code:

```bash
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/pdf.worker.min.mjs
```

That file is gitignored.

## Where to integrate

Branch `feature/application` from `main`. These contracts are the stable surface:

- `lib/domain.ts` — case, evidence, step, finding, receipt, and event records
- `lib/workflows/contracts.ts` — `requestSchema`, `proposalSchema`, `ALLOWED_MODELS`, `WorkflowError`
- `lib/ids.ts` — local dates and ids

Do not rename those exports without agreeing first. Dependencies already on `main` are the baseline (`next`, `react`, `zod`, `@cursor/sdk`, `pdfjs-dist`, `pdf-lib`, `ics`, `idb-keyval`, `lucide-react`, `vitest`, `@playwright/test`). Further dependency changes should be agreed before they land on `main`.

Intelligence code is implemented, not mounted in the page. Import it from `feature/intelligence`:

| Area | Entry |
|---|---|
| Letter reading | `readLetter`, `extractPlates`, `quoteExists` in `lib/letter.ts` |
| Case draft | `CaseAgent.start`, `CaseAgent.verify`, `CaseAgent.draft` in `lib/agent.ts` |
| Formation plan | `planFromText`, `stepsFor`, `nextQuestion`, `recomputeFormation` in `lib/procedures/graph.ts` |
| Shield | `buildShield` in `lib/shield/findings.ts` |
| Workflow | `runWorkflow` in `lib/workflows/run.ts` |
| Grok Build | `providerStatus`, `runGrokBuild` in `lib/server/grok-build.ts` |
| Voice pairing | `voiceStatus`, `startPairing`, `readPairing`, `answerPairing`, `endPairing` in `lib/server/voice.ts` |
| Federal text | `loadGuidance` in `lib/server/guidance.ts` |
| PDF pages | `extractPdf` in `lib/pdf-intake.ts` |

Early helpers that are not the shared contract also sit on `feature/intelligence`: `lib/state.ts`, `lib/seed.ts`, `lib/intake.ts`, `lib/service.ts`, `lib/exports.ts`, `lib/receipts.ts`, `lib/signatures.ts`. Use them or replace them from `feature/application`. `components/Artwork.tsx` is only the Berlin illustration.

## API routes

All of these are on `feature/intelligence`.

- `GET /api/cursor` — provider status
- `POST /api/cursor` — consented analysis, localhost and same-origin only
- `GET /api/voice` — Mazed availability
- `POST /api/voice` — `start`, `poll`, `end`, `answer`
- `POST /api/voice/callback` — callback authenticated with `MAZED_CALLBACK_TOKEN`
- `GET /api/guidance?id=` — federal service text, or a portal fallback
- `GET /api/catalogue?q=` — local service index
- `GET|PUT|DELETE /api/account` — encrypted storage only when both account env vars are set

## Live credentials and fixtures

No live provider call has been made from this checkpoint.

| Flow | Without credentials | With credentials |
|---|---|---|
| Grok Build analysis | `mode: "fixture"` from `runFixture` | `GROK_BUILD_API_KEY` or `CURSOR_API_KEY`, model `grok-4.7`, tools disabled |
| Scanned-page OCR | Page stays `pending` | Same Grok Build path, image sent only after consent |
| Mazed call | Simulated pairing and the local guided choices | `MAZED_API_KEY` and `MAZED_CALL_URL`; the hosted URL opens only from a click |
| Federal guidance | Fallback payload with the portal link when FIM is unreachable | Live `GET` to FIM for a known catalogue id |
| Account storage | Browser snapshot only | `AMTLY_DATA_DIR` and `AMTLY_ACCOUNT_SECRET` |

Fixture output is labeled `fixture` or `simulated`. Do not describe it as a live model or a live call.
