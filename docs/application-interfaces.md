# Application interfaces for feature/intelligence

This branch renders cases and calls the routes already named in `HANDOFF.md`. When a route is absent it shows a labeled fixture. Please keep these response shapes.

## `GET /api/guidance?id=`

```ts
{ id: string; source: string; fallback: boolean; fields: { overview?: string; documents?: string; requirements?: string; office?: string }; error?: string }
```

The screen prints `fields.overview` and links `source`. It does not open the link by itself.

## `GET /api/catalogue?q=`

```ts
{ services: { id: string; titleDe: string; titleEn: string }[] }
```

## `GET /api/cursor` and `POST /api/cursor`

The request body matches `requestSchema` in `lib/workflows/contracts.ts`. The screen reads:

```ts
{ mode: "live" | "fixture"; proposal: WorkflowProposal }
```

## `GET /api/voice`

```ts
{ live: boolean; mode: "live" | "simulated"; reason?: string; callUrl?: string }
```

The hosted call URL must stay closed until the person clicks it. This branch only displays the status.

## Case fields the UI already edits

`lib/domain.ts` is unchanged. The application writes `city`, `steps`, `checklist`, `completedStepIds`, `files`, `reply`, `contact`, `approval`, `receipts`, `findings`, `activity`, and child `stale` flags.

Replace these fixture helpers when your branch is merged. Do not import them from the application if you keep the logic on your side:

- `caseFromReviewedText` should call `CaseAgent.start` / `readLetter`
- `plateVerdict` should call `CaseAgent.verify`
- `fixtureFormationSteps` should call `planFromText` / `recomputeFormation`
- `fixtureFindings` should call `buildShield`
- `fixtureMoveSteps` can follow your official resolver, using service `99115005104001`

Approval, checklist completion, city invalidation of linked cases, and PDF / calendar downloads stay in `lib/app/state.ts` and `lib/app/exports.ts`.
