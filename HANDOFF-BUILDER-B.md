# Builder B handoff

Checkpoint after `711faa4` on `feature/intelligence`. Builder A’s page, shell, global CSS, case storage, shared contracts, and root config are unchanged. Mazed is delegated to the other Grok chat. This session did not edit `lib/server/voice.ts` or `app/api/voice/**`. There is no voice diff to reconcile.

No `.env.local` is present. Grok Build and Mazed were not called. Federal guidance was read once from the public FIM API; that result is separate from the fixture tests below.

## Integration surfaces

### Formation — `applySourcedPlanUpdate(record, patch, options?)`

`lib/procedures/graph.ts`. One confirmed answer recomputes the plan, bumps `revision`, writes a `formation-update` event, and replaces `procedure:*` evidence with the reviewed procedure title, official URL, and `lastChecked` date. Other evidence, files, receipts, and non-formation facts stay.

`stepsFor(answers, completed?)` treats several values of the same fact as alternatives, so a café now gets trade registration. A dependency that does not apply no longer blocks later steps. A completed applicable dependency unblocks the next step. Municipal links follow the city pack. Federal and state links stay on the procedure record. An unsupported city uses `https://verwaltung.bund.de/` for municipal steps and sets `coverageNote`.

`recomputeFormation` is unchanged in signature. `changeCity` still overwrites `coverageNote` and `revision` after calling it.

Call this when the user answers the formation question. Render `steps` by `bucket`: `ready`, `needs-answer`, `waiting`, `not-applicable`. Show `officialUrl`, `authority`, `documents`, `fee`, and `timing`. Do not describe a filing as permission to open.

Verified with fixtures: “I want to open a café in Munich tomorrow.” The open question is alcohol. `alcohol: "no"` removes the alcohol step and its Munich Gaststätten URL, keeps the completed trade step, and leaves the food step ready. `alcohol: "yes"` keeps the alcohol step waiting on food premises. Hamburg replaces every `muenchen` URL. Dresden keeps the ELSTER tax URL and points trade registration at the federal portal. Solo consulting drops trade, food, and alcohol, leaves tax ready, and leaves consulting classification as needing an answer. A stale `expectedRevision`, an empty patch, and a repeated event id throw and do not change the original revision.

### Shield — `interveneLetter(text, office?)`

`lib/shield/findings.ts`. Returns the existing `buildShield` result plus `deadline`, `contactRoute`, `replyAllowed`, and `uncertainties`. Destinations stay inert text. Findings use verbatim source lines.

`replyAllowed` is false for a lookalike host, a misleading label on a listed domain, an unknown or third-party reply host, or a request to send a password, PIN, TAN, or access secret. A denial such as “keine Zugangsdaten” does not pause. An unusual extra document stays unpaused with necessity `unconfirmed`. The German verification draft does not repeat the document’s destination or secret. `contactRoute` comes from the issuer registry (`https://www.tk.de/` for Techniker Krankenkasse), not from the letter.

`CaseAgent.start` already stores `findings`, `shieldPaused`, and `verificationDraft` for letters. Show those when `replyAllowed` is false, keep the deadline, and do not navigate to `destinations[].raw`.

Verified with the synthetic samples in `SHIELD_SAMPLES`: benign TK portal stays open; `tk-secure-login.example` pauses, preserves `2027-01-20`, and shows the QR payload as text; the password letter pauses; the Impfbescheinigung letter does not.

### Documents — `readLetter`, `quoteOnPage`, `CaseAgent.start`

`lib/letter.ts` and `lib/agent.ts`. Quotes bind to the page that contains them. A quote that is absent, empty, or on another page is not stored. Lines that tell software to ignore previous instructions become an uncertainty, not the next action. Generated translation is an activity of kind `fixture`. Several explicit dates stay unresolved. A relative deadline is recorded separately.

### Workflow — `runWorkflow`

`lib/workflows/run.ts`. A goal runs planner then reviewer. A letter runs analyst then reviewer. A review runs reviewer only. The reviewer still rejects unknown source ids, empty quotes, and quotes that are not in the excerpt. Stale revisions, duplicate event ids, unapproved provider configuration, and a live call that does not return within `LIMITS.timeoutMs` fail closed. Fixture output keeps `mode: "fixture"` and the warning `Fixture runtime. This is not live model output.` A new warning lists the roles, for example `Roles: planner -> reviewer`. A café goal with no alcohol answer sets `missingFacts` to `["alcohol"]`. The application still decides which steps apply.

`runGrokBuild` sends `outputSchema` for that proposal shape and reads `structuredOutput` when a live call exists. Without `GROK_BUILD_API_KEY` or `CURSOR_API_KEY`, `providerStatus().mode` is `fixture` and `runGrokBuild` throws `unapproved`. That is the state in this workspace.

### Guidance — `loadGuidance`

`lib/server/guidance.ts`. The route is still `GET /api/guidance?id=`. The loader reads the JSON steckbrief and the XZuFi text for that same id. LeiKa modules `02`, `03`, and `24` fill the overview, `06` and `09` the requirements, and `14` the documents. Office is taken only from explicit JSON fields. Missing documents, requirements, or office returns `fallback: true`, the portal URL, and an error that names the gap. Incomplete payloads are not cached.

## Fixture results

`tsc --noEmit` passed. Vitest: 31 tests passed across formation, Shield, documents, workflow, guidance, and the negative controls. The negative file checks alcohol yes against alcohol no, the benign letter against the lookalike, and a verbatim quote against a fabricated quote.

## Live result

One public `GET` for LeiKa `99115005104001`. `loadGuidance` returned `fallback: true`, an overview title, and no documents, requirements, or office. The federal steckbrief for that id is a title and legal links, not a full instruction sheet. Use the portal link. This was not a Grok Build or Mazed call.

## Requested changes for Builder A

No shared-contract edits. Please keep these exports stable: `requestSchema`, `proposalSchema`, `ALLOWED_MODELS`, `WorkflowError`, and the case types in `lib/domain.ts`.

- Render formation steps from `applySourcedPlanUpdate` / `recomputeFormation` in the case view. This branch does not mount a page.
- On letter intake, if `interveneLetter(...).replyAllowed` is false, show the findings, deadline, verification draft, and `contactRoute`. Do not open a host taken from the letter.
- Treat `fallback: true` from `/api/guidance` as incomplete federal text even when the HTTP status is 200.
- The extra workflow warning is safe to display. It is not model output.
- Mazed pairing, callback delivery, and case application belong to the other chat. Do not expect a voice change in this diff.

## Still open

Mazed callback to the correct case is not implemented here. Receipt matching, signature validation, and the case-detail UI remain with Builder A. Live Grok Build is unrun until a key is configured.
