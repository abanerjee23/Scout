# Workbench review — 8 October 2026

Scope: review the current local build against Scout's vision and architecture, repair confirmed gaps, and apply the owner's supplied CFIN frontend reference. Previous uncommitted provider-validation work is retained. BUILD_PLAN and historical validation are unchanged. No paid model calls, deployment, external messages or new Gmail scans are part of this review.

## Findings and changes

| Finding | Resolution |
| --- | --- |
| The frontend did not use the requested visual system | Full-width slate navigation, dark title panels, grey canvas, white work areas, bundled Inter, teal controls and violet Scout annotations. Desktop/mobile browser verification covers actual API-backed workflows. |
| Saved reports still showed a new-report prompt | Saved report context replaces intake; New report explicitly starts a fresh proposal. |
| Unchanged submitted lines could supersede a manager hold | Submission preview excludes unchanged pending/held revisions. Explicit returned/corrected resubmission remains supported. Regression verifies the original line and discussion survive. |
| Policy guidance was employee-only | Migration 0009 separates question histories by persona and binds manager questions to submitted line IDs. Worker context uses immutable submitted facts; it never reads newer employee draft facts for manager guidance. |
| An approved report could acquire a new draft while retaining an approved label | Adding/restoring unresolved work reopens partial status without changing prior releases. Pending submitted reviews also prevent a terminal approved report label. |
| Workspace updates and preview confirmation could drift | Expense mutations refresh shared state and invalidate the open submission preview. Resolved clarification prompts are cleared. Navigation preserves mounted workspace state. |
| Local shell selected Node 18 despite the documented Node requirement | Verification uses installed Node 22 explicitly. No global machine configuration changed. |

## Verification

- Full PostgreSQL backend regression: **402 passed**, zero skips (218.49 seconds).
- Latest review/status regression after the final status correction: **17 passed**, zero skips (31.89 seconds), including the added approved-report/new-draft regression.
- Full Chromium suite: **22 passed**, zero skips, two workers (2.2 minutes). Includes desktop/mobile reference journeys, manager policy questions, preview invalidation, partial approval/resubmission, retained original downloads and cross-persona/session restrictions.
- TypeScript/Vite production build passes under installed Node 22. Ruff and `git diff --check` pass. npm install reports zero vulnerabilities.
- Fixture integrity: 24 cases, no model calls. Worker configuration check passes.
- Local database: migration `0009_manager_policy` applied after a private public-schema backup; `alembic check` reports no new operations. HTTP readiness reports 0009.
- Local packaged API and validation worker restarted. Browser inspection confirms the new design at `http://localhost:8000`; existing session reports remain accessible. Paid extraction/policy execution stays disabled. The final build includes the wording-only correction from “Prepared draft total” to “Prepared claim total”, since a prepared line may already be awaiting manager approval.

The first browser pass found duplicate React sibling keys in the new Scout panels and inherited local Gmail configuration in the test server. The keys were corrected; both browser servers now explicitly disable real Gmail/model settings before injecting test adapters. The complete rerun passes. Tests were not weakened or silently skipped.

PostgreSQL and browser journeys use disposable schemas and fake A1/A3/FX adapters; these establish application behaviour, not live model accuracy. No application records or budget counters were reset. The 402-case full run preceded the last report-status refinement; the 17-case focused run verifies that refinement.

Visual evidence (ignored local artifacts): `workbench-final-desktop.png`, `workbench-expense-desktop.png`, `workbench-expense-mobile.png`, `workbench-manager-desktop.png` and `workbench-manager-mobile.png` under `artifacts/local/`. The original inline receipt in browser tests is explicitly synthetic test data. The final screenshot is the real local app.

Commands used:

```sh
REQUIRE_POSTGRES_TESTS=true uv run --frozen --env-file .env pytest -q
REQUIRE_POSTGRES_TESTS=true uv run --frozen --env-file .env pytest -q backend/tests/test_review.py
PATH=/opt/homebrew/opt/node@22/bin:$PATH REQUIRE_POSTGRES_TESTS=true uv run --frozen --env-file .env -- npm test --prefix frontend -- --workers=2
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run build --prefix frontend
uv run --frozen ruff check backend scripts
uv run --frozen python -m scout.fixture_check
uv run --frozen python -m scout.worker --check
uv run --env-file .env alembic upgrade head
uv run --env-file .env alembic check
```

The change is local on `codex/live-release-validation`; this review has not committed/pushed the pre-existing mixed working tree or deployed Railway.

## Remaining release limits

- This is a session-scoped persona demo, not production multi-user authentication.
- Previous live development probes and Arize work remain present; this review does not turn them into held-out quality evidence.
- The approved US$5 model-test ceiling is unchanged. The prior chat reported 29 reservations / US$4.88; no new paid calls were made here.
- Railway deployment remains deferred until the build and GitHub checkpoint are ready, as requested by the owner. No hosted acceptance is claimed.
- Real Gmail end-to-end acceptance, the full held-out evaluation and measured preparation-time savings remain separate release checks.
- PDF evidence retains its explicit original-download fallback; image receipts display inline.

## Neutral chat UI revision — 8 October 2026

The owner selected the second supplied image (neutral Grok-style shell), keeping New Chat in the first reference's top-right position. This supersedes the earlier slate CFIN styling above.

Implemented a quiet sidebar with Chat, Inbox, Policy, Integrations and Past Chats; centred new-trip intake; report review alongside Scout; concise copy; a mobile navigation drawer with focus handling; persistent page navigation; and a single policy document with section anchors, formatted tables/lists and no clause accordions. Gmail is now a compact integration tile with an explicit, report-bound scan confirmation shown on demand. Existing receipts, claim arithmetic, review permissions and saved reports are preserved.

Validation for this UI revision:

- TypeScript/Vite production build passes.
- Full 25-case browser pass: 24 passed; the new Gmail test exposed a test-helper timing issue (it attempted to open mobile navigation before desktop session bootstrap finished).
- After correcting that helper and finishing sticky navigation: all 10 workspace/Gmail tests pass, including the previously failing case. The earlier passing cases cover desktop/mobile corrections, receipt retention, policy guidance, submissions and partial approvals.
- Mobile drawer assertions now correctly inspect hidden persona state after the drawer closes. Actual persona/privacy assertions remain in place.
- Local Chrome visual inspection at desktop and 390px mobile; no browser warnings or errors observed. Policy text is rendered as React nodes, without injecting HTML.
- No paid model calls, Gmail scans of a real mailbox, deployment, or application data resets were performed.

Latest local screenshots: `artifacts/local/unloop-neutral-desktop.png` and `artifacts/local/unloop-neutral-mobile.png`. The updated app is served at `http://localhost:8000`.
