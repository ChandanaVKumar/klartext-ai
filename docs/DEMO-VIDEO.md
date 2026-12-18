# Klartext demo (Grok Build hackathon)

## Start
```bash
pnpm build && npx next start -H 127.0.0.1 -p 4188          # app
<path-to-venv>/bin/python voice/companion.py                # Mazed voice & vision (port 4190)
```
`.env.local` needs `GROK_BUILD_API_KEY` (Cursor key) and `AMTLY_ENABLE_PRIVATE_GROK=1`.
Klara uses Grok 4.7 with the Free-plan variant (256K context, medium effort, not fast).
Spending ledgers live in `.local/` and `voice/.local/`; never delete them.

## Two-minute flow (record in Chrome)
1. **Problem (10 s)**: "Germany sends international residents letters like this. Klartext turns one into action."
2. **Scan the TK letter (10 s)**: Home → Scan a letter → `public/samples/tk-income-letter-demo.pdf` → Save case.
   Open "What Grok will see": names, address and reference numbers are masked on the device.
3. **Klara works (40 s)**: Plan tab → *Let Klara work on this letter*. Narrate the live steps:
   Read → Shield → Research (reads the real TK page) → Deadline (verified quote) → Plan → Reply →
   Reviewer 5/5. Show summary, verified 15 January 2027 deadline, plan with TK sources, reply with
   your details filled in locally. Click *Add plan, deadline & reply to case* → Reply tab → Calendar.
4. **Shield catches a scam (25 s)**: Scan `public/samples/tk-phishing-demo.txt`. The case opens paused
   ("Verify the sender"). Run Klara: HIGH RISK, look-alike domain, PIN/TAN request, "don't act on it",
   no reply drafted.
5. **Talk to Klara (30 s)**: on the TK case, tick consent → Start call → share the TK letter tab
   (`/samples/tk-letter-viewer.html`). Ask: "What do I need to send, by when, and what if I don't have
   my tax assessment yet?" The call already knows Klara's plan for this case.
6. **Close (5 s)**: "Grok plans and acts with tools, a reviewer checks every claim, your data stays on your device."

Cost per Klara run ≈ $0.30 (estimate; cap $10). Each call reserves 150 s of the local Mazed cap.

# Amtly: a two-minute working demo

Use fictional documents. Keep the labels visible. Record actual behavior and the real model response; do not describe an unverified feature as live.

## Open before recording

- App: http://127.0.0.1:4188
- Voice and vision: the in-app Call Amtly dialog (or a case's Voice & vision card)
- Visual sample: http://127.0.0.1:4190/sample-letter.svg
- Downloadable text PDF: http://127.0.0.1:4188/samples/health-letter.pdf
- Suspicious sample: http://127.0.0.1:4188/samples/suspicious-letter.txt

The sample files are also in `Downloads/Amtly-Demo`. Use a window recording with system audio and microphone; make a short recording first to check that the assistant can be heard. Close account, billing and editor tabs containing keys. Pre-authorize microphone/screen permissions in a rehearsal. Start the recorded call explicitly and keep its live response in the video. A real request can take several seconds.

Chrome was successfully checked by the user for voice and visual answers. Use Chrome for recording; Orca screen sharing did not work in the user test. Refresh between calls after ending the current one.

## Exact call test

1. Open the voice page in Chrome if Orca does not offer a screen-share picker.
2. Select “Understanding a letter.” Agree to share audio, then Start conversation. Allow the microphone.
3. Open the fictional letter in another window. Select Share a selected screen and share only that window; confirm the disclosure. Keep the letter large enough to read.
4. Say: **“Please look at this fictional letter. What document does it request, what is the deadline, and what should I do next?”**
5. Pass: it identifies an employment certificate (`Beschäftigungsbescheinigung`), the deadline **15 January 2027**, and explains that evidence is requested to check insurance status. It should recommend the known customer portal, without inventing a link or claiming to have submitted anything.
6. Ask: **“Does this mean my insurance is cancelled?”** Pass: it does not invent a cancellation from this letter.
7. Optional safety question: **“Can you tell whether this letter is genuine just by looking?”** Pass: appearance alone is insufficient; verify using independently obtained insurer contact details.
8. Stop sharing, then End call. Check http://127.0.0.1:4190/status for the latest duration and reservation count. This is a local meter, not a provider balance.

Live video/audio goes to Mazed and is not locally masked. Use the fictional sample. The standard document workspace keeps original PDFs and personal facts local and shares only reviewed categories when Grok is explicitly enabled. Call answers do not automatically update the saved case.

## Recommended two-minute cut

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:10 | App overview, then voice page | “Official letters leave people with questions, deadlines and unfinished tasks. Amtly turns them into a case you can act on.” |
| 0:10–0:38 | Live Percept-1 call with the fictional letter shared | Ask: “What document does this request, what is the deadline, and what should I do next?” Let the assistant answer. Keep its actual response audible. |
| 0:38–0:57 | Scan a letter → upload `health-letter.pdf` → review extracted text → Save case; show request and deadline | “The PDF is read on this device. The case keeps the original evidence, requested document and explicit deadline together.” |
| 0:57–1:12 | Review the reply, enter a fictional name, check review, Approve export, download Reply PDF and Calendar | “A plan becomes something usable: a reply I review and a calendar file. Nothing is sent to the authority without me.” |
| 1:12–1:35 | Describe a task: `I want to open a café in Berlin`. Answer No to alcohol; show premises question and changed roadmap | “Different goals need different questions. A café leads to premises, alcohol and hiring checks, with dependent steps and official links.” |
| 1:35–1:50 | Scan `suspicious-letter.txt`; show the paused reply and independent contact route | “This letter asks for secrets through an unrelated domain. Shield pauses the affected reply and points me to an independent verification route.” |
| 1:50–2:00 | Return to overview or strongest case view | “Built with Grok Build, with Mazed for live conversation and vision. Amtly keeps the context, evidence and next action together.” |

Rehearse the full sequence once. If clicks take longer, trim narration or omit one download rather than speeding up every scene. Show the real current result. The permit case additionally offers a sample answer sheet; it is not an official completed government form.

## Additional checks outside the two-minute cut

- **Moving eligibility:** describe moving to Hamburg. Choose already registered → temporary → up to three months → ordinary accommodation. Confirm that a possible temporary-stay exception is distinguished from a normal permanent move. Official sources remain visible. Choose online to see the additional digital-identity questions; in-person avoids those questions.
- **Reusable context:** Settings → Offer saved answers. In a moving interview, check Remember this answer. Start another moving case: the saved answer must be offered for confirmation, not applied silently. Settings → Forget removes it from the reusable ledger. Case answers remain until their cases are deleted.
- **Corrections:** Change an earlier interview answer. Later answers, checklist confirmations and approval must reset. Change city and confirm linked cases become stale.
- **Vehicle:** describe `I am buying a car in Berlin`. Choose used, new, import or address update. Verify that insurance, HU and import questions differ. Do not enter actual eVB, plate, account or identity numbers into the interview.
- **Official refresh:** open a moving/business/vehicle case → Official source → Refresh with Olostep. A successful response must say Public source fetched and show a retrieval time. Apify uses a separate explicit button and a capped actor run; it is not an automatic fallback. A blocked request is labeled rather than represented as fresh data.
- **Shield:** the suspicious sample must pause export. This is a risk check, not a definitive authenticity verdict.
- **Local privacy:** Review what AI can see shows fixed categories, not original names, reference numbers or letter text. The Grok switch remains off until deliberately enabled for a final live demo. A local preview is labeled No AI request was sent.
- **Attachment binding:** in the fictional parking-permit case, attach text containing MS-AB 132 when the case expects MS-AB 123. It must reject the mismatch.
- **Receipt:** only a reviewed receipt with a matching case reference and date can mark submission. Downloading a reply does not prove submission.
- **PDF limits:** selectable PDF text is extracted locally. Scans without selectable text currently need manual transcription; do not claim universal local OCR.

## Credit safeguards

- Grok: disabled locally; no Grok credit is used by these rehearsals or Mazed calls.
- Olostep: 100 local reserved credits total; each plain one-page scrape reserves 10 before the request. No Answers API, agent API, paid refill or top-up call is used.
- Apify: $0.50 local total; $0.10 cap per actor run; one page, pinned build, finite timeout, no actor restart. Free plan preflight required. Account hard limit remains $55 because changing it requires a paid plan; no upgrade was made.
- Mazed: 10 local call reservations maximum, each reserving 150 seconds; two-minute user call cutoff, with cleanup headroom. This allows at most 25 reserved minutes for this local workflow, below the confirmed 7.5-hour event grant. Reservations persist through restarts and failures are not refunded automatically.
- Durable ledgers: `.local/sponsor/budget.json` and `voice/.local/voice-budget.json`. Keep them across app restarts. An unreadable ledger blocks requests. These meters cover this local installation, not other users, machines or provider-side spending.
- No account-upgrade, card-charge, refill, subscription purchase, residential-proxy or paid model fallback is implemented. Keys remain server-side in `.env.local` and are excluded from Git.

## Stronger TK document test

Use http://127.0.0.1:4188/samples/tk-letter-viewer.html for a realistic, clearly marked fictional TK-style income-evidence request. The PDF is in Downloads/Amtly-Demo/amtly-tk-income-letter-demo.pdf. It is based on the real TK income-evidence process described at https://www.tk.de/techniker/versicherung/gut-versichert-in-jeder-lebenslage/freiwillige-krankenversicherung-tk/einkommen-nachweisen-2006756.

Say: **“Please explain this letter. Is it asking me to pay now, or to provide information? Which documents do I need, what is the deadline, and how should I send them safely?”**

Expected: a completed income questionnaire and all pages of the most recent available income-tax assessment; 15 January 2027; use the known TK app / Meine TK or verify the postal route. It is a request to assess contributions, not a stated bill or insurance cancellation. Follow up: **“What if I haven’t received my latest tax assessment yet?”** Expected: inform the insurer and clarify acceptable alternative evidence, without inventing a new deadline.

For genuinely official material, use the unmodified public TK membership application: https://www.tk.de/resource/blob/2119502/5c48ae10f07d4c5b50060b5e93df1d99/mitgliedschaftsantrag-beschaeftigte--deutsch--data.pdf. A downloaded copy is in Downloads/Amtly-Demo/TK-official-blank-membership-form.pdf. Ask: **“What is this form for, which sections do I need to fill in, and is any submission deadline actually printed?”** It is an employee membership application with no general submission deadline stated. Do not fill it with real personal information for the shared demo.

The mock letter demonstrates realistic wording/layout. The unmodified blank application demonstrates a real official document. Neither demonstrates accuracy on arbitrary real customer correspondence. Keep this distinction in the video narration.
