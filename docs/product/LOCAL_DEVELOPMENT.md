# Local development and Cloud handoff

Updated: 8 October 2026 (Europe/London).

Scout development now runs in `/Users/abhinavbanerjee/projects/scout` on Abhinav's Mac. Use this checkout for coding, review and local validation; GitHub remains the source delivery and CI service, and Railway/Supabase remain separate deployment and integration gates. This change avoids repeated Cloud setup and Git-bundle transfers. Any improvement in iteration time still needs measurement.

The checkout name is `scout`. The local Compose project and PostgreSQL settings retain their original identifiers so the existing database volume, reports and session history stay accessible.

## Migration and preservation

1. The Cloud implementation chat exported its final Phase 2 review fixes and stopped feature work. The existing Cloud build follow-up is paused.
2. Snapshot `0281d0edabce44d45dcf729531d2d3ed1f5d782f` was imported from a checksum-verified Git bundle. The original is retained on `codex/phase-2-cloud-handoff` and `codex/phase-2`.
3. Active local branch `codex/local-end-to-end` was aligned onto the published Phase 1C commit `06444e700ba6beb706b74115659938780f2513c7`. The equivalent packaging cherry-pick was dropped; Cloud review fixes were retained.
4. The existing ignored `.env` and local PostgreSQL data were backed up under ignored `artifacts/local/local-migration/` before migrations. Existing `error.log` was retained. The initial local migration upgraded through `0005_phase2_meals`; subsequent category/policy/review migrations brought the database to `0008_phase5_review`, with metadata alignment verified.
5. Native macOS receipt validation was fixed: Darwin rejects the Linux address-space limit. Linux retains its 512 MiB cap; macOS retains the 10-second CPU limit, the parent's 15-second wall timeout and file/page/pixel limits. Native macOS does not provide the Linux memory cap. Use synthetic receipts for development; the Linux deployment boundary remains required for real-data readiness.

The build plan, held-out fixtures and separate hackathon repository were preserved. Cloud files, database contents and secrets were not treated as portable runtime state. Historical Cloud checks are in [the handoff record](../validation/PHASE_2_LOCAL_HANDOFF.md).

## Run locally

Run these commands from the repository root. On each fresh clone, run `scripts/setup-git.sh` before creating a private `.env`. It installs the shared ignore patterns into that clone’s Git metadata. The existing development `.env` targets local PostgreSQL. Preserve it; use `config/.env.example` only when creating a missing configuration. Provider keys stay server-side and are not needed for report creation or manual evidence validation.

```sh
scripts/setup-git.sh
# For a new checkout only, create the private configuration if missing.
test -f .env || (umask 077 && cp config/.env.example .env)
# Set DATABASE_URL and TEST_DATABASE_URL for your local PostgreSQL instance.
uv sync --project backend --frozen
npm ci --prefix frontend
docker compose --env-file .env -f deploy/compose.yaml up -d --wait
uv run --project backend --frozen --env-file .env alembic -c backend/alembic.ini upgrade head
```

Run each service in a separate terminal from the repository root:

```sh
# API
uv run --project backend --frozen --env-file .env uvicorn scout:create_app --factory --host 127.0.0.1 --port 5001
```

```sh
# Evidence and expense worker
uv run --project backend --frozen --env-file .env python -m scout.worker
```

```sh
# React workspace
npm run dev --prefix frontend
```

Open [the local workspace](http://127.0.0.1:5173). Use `127.0.0.1` consistently with `APP_ORIGIN`; an alternate hostname changes the origin. Stop each terminal with Ctrl+C. `docker compose -f deploy/compose.yaml stop` preserves data. Removing the volume discards local demo data.

Report creation, reopening and evidence validation work without model credentials. The owner-reviewed synthetic policy is active locally from 1 October 2026 with per-line ROUND_HALF_UP rounding and the reviewed Ground Transport rules. Local credentials and the US$5 test budget are configured; execution remains disabled until controlled live validation. Browser Meal tests inject fake A1/FX adapters explicitly; their results are deterministic workflow evidence.

## Validate before continuing

Stop the development API/frontend/worker before browser tests. Ports 5001, 5002, 5173 and 5174 must be free. Run backend and browser suites sequentially and use two browser workers, matching the previously validated setup. Loading timeouts occurred with the default four workers; their cause remains unresolved.

```sh
uv run --project backend --frozen ruff check --config backend/pyproject.toml backend scripts
REQUIRE_POSTGRES_TESTS=true uv run --project backend --frozen --env-file .env pytest backend/tests -q
uv run --project backend --frozen python -m scout.fixture_check
uv run --project backend --frozen python -m scout.worker --check
npm run build --prefix frontend
npx --prefix frontend playwright install chromium
REQUIRE_POSTGRES_TESTS=true uv run --project backend --frozen --env-file .env -- npm test --prefix frontend -- --workers=2
```

Tests use random isolated PostgreSQL schemas and real API/worker processes. A test skip is not persistence proof. Local fixture checks measure integrity, not model quality. Full local results belong in [the handoff validation record](../validation/PHASE_2_LOCAL_HANDOFF.md).

## Continue with live release validation

Phase 2 review findings were closed locally. Category fields, grounded policy assistance, explicit submitted snapshots, manager partial approval and the approved-release API were implemented on the October `codex/local-end-to-end` branch. Keep one active implementation chat; no manual worktree is required. Source delivery is consolidated through [PR #5](https://github.com/abanerjee23/Scout/pull/5) for `main`; the active local development branch is retained. Current readiness requires migration `0011_policy_chats`. A private `before-phase5.backup` was retained before upgrading the development database; metadata alignment passes. Submission history prevents downgrading 0008.

Phase 1C still needs hosted runtime/Gmail acceptance. Live model/FX evidence and measured release quality/latency/cost remain pending. Policy review/local activation, Arize AX, provider credentials, the GPT-6.1 Sol configuration and the US$5 local test budget are complete locally. A1/A3 use explicit medium reasoning and standard-tier reservation floors of $2/M input/$10/M output. [Arize setup](../integrations/ARIZE.md) preserves frozen evals and privacy boundaries; ingestion remains to be validated.

For each subsequent increment: record the user problem and acceptance criteria, implement a small demonstrable change locally, run relevant checks, review, then publish and inspect GitHub CI under the applicable delivery authorization. Measure time to a working preview and time to a validated increment to assess whether local development improves iteration speed.

Policy assistance uses the pinned pgvector PostgreSQL 17 image in `deploy/compose.yaml`, preserving the existing volume. A pre-change database dump is retained privately under `artifacts/local/local-migration/before-pgvector.backup`. Application migrations create only their own tables; they do not enable extensions or change shared provider schemas. For local policy retrieval, enable `vector` in a dedicated local extension schema once; production extension setup is a separate verified provider step. Portable embedding storage is evaluated using pgvector's exact cosine operator, with source/version/hash filters and mandatory rule passages. No approximate index is needed for this small policy.

A3 remains disabled until `POLICY_QA_ENABLED=true`, the approved policy and existing private A1 budget settings are configured. After approval, `uv run --project backend --frozen --env-file .env python -m scout.policy_index` embeds only approved packaged clauses using `text-embedding-3-small`, 1536 dimensions; repeat runs reuse a complete matching index. Indexing, query embeddings and answers all consume the same persistent global reservation ceiling as receipt extraction. Test adapters are confined to test code and the disposable browser server.


Use `config/.env.example` for the complete private runtime field list without overwriting existing configuration. The current implementation pins `gpt-6.1-sol` with explicit medium reasoning. Price floors and conservative reservations are $2/M input and $10/M output; the 200,000-input cap stays below the documented large-context pricing boundary. The owner-approved local test setup uses a 60,000-input envelope, 4,000-output limit, 25-second timeout, 30 global calls and 10 per session under US$5 total. Reservations are $0.16 per attempt, at most $4.80 for 30; they are guards, not measured spend. Embeddings, receipt extraction, policy answers and uncertain failed calls share the persistent ceiling. Do not reset counters or enable execution outside controlled live validation. APPROVED_API_TOKEN is independent of the persona cookie; never put it in the frontend or shared request examples. Local policy approval flags are true following owner review. [Selected model reference](https://developers.openai.com/api/docs/models/gpt-6.1-sol).


## Workbench review runtime (8 October)

The owner supplied the CFIN frontend reference. [Design mapping](FRONTEND_DESIGN.md) and [review evidence](../validation/WORKBENCH_REVIEW.md) describe the current local changes. Upgrade through `0009_manager_policy`; it retains existing employee guidance and adds separate manager guidance tied to submitted snapshots.

The packaged workbench can be served at `http://localhost:8000`, preserving the local Gmail callback origin. To run that same mode after building:

```sh
uv run --project backend --frozen --env-file .env env APP_ORIGIN=http://localhost:8000 SESSION_COOKIE_SECURE=false SCOUT_STATIC_DIR=frontend/dist A1_ENABLED=false POLICY_QA_ENABLED=false ARIZE_ENABLED=false uvicorn scout:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log
uv run --project backend --frozen --env-file .env env APP_ORIGIN=http://localhost:8000 A1_ENABLED=false ARIZE_ENABLED=false python -m scout.worker
```

Run the API and worker in separate terminals. Model calls stay disabled under the existing US$5 ceiling; do not reset the shared budget. Node 22 is installed at `/opt/homebrew/opt/node@22/bin`; prepend it to `PATH` when the shell otherwise selects Node 18. Browser tests explicitly disable live Gmail/model settings and use disposable schemas, even when private local credentials are configured.


## Scout dictation and conversations

Apply `uv run --project backend --frozen --env-file .env alembic -c backend/alembic.ini upgrade head` (currently `0011_policy_chats`) before restarting the API. Build with Node 22: `npm run build --prefix frontend`. Keep `ELEVENLABS_API_KEY` in the server environment only; no `VITE_` key is needed. The existing local API command picks it up on restart.

The microphone captures only on user request, using AudioWorklet over HTTPS or localhost. It creates mono 16-bit 16 kHz WAV, stops after 60 seconds, and sends it to the authenticated, CSRF-protected `/api/voice/transcriptions` endpoint. The server checks actual bytes, decoded duration and format before calling ElevenLabs `scribe_v2`. The API has a 30-second provider timeout and does not retry uncertain paid calls. Stop returns text to the draft; cancellation, navigation and unmount stop tracks. The app stores no audio or transcription in its voice table; provider retention follows the ElevenLabs account settings. Logs contain outcome, duration and latency only.

Default voice limits are 1,200 seconds globally and 300 seconds per session per UTC day (`VOICE_DAILY_SECONDS`, `VOICE_SESSION_SECONDS`), plus 120 global / 30 session requests. Both reservations commit before the provider call and survive restarts; failures retain the reservation. Set a seconds limit to zero to stop paid dictation. These limits do not guarantee availability under a provider's free quota.

Policy-only chats use the existing approved-policy retrieval and answer worker, with the same citation validation and shared OpenAI budget as report-bound questions. They are owned by the session and listed separately in Past Chats. This does not add tenant administration or production authentication. The existing local OpenAI reservation is at 30 calls / $4.98; its limit was not raised or reset. With current local `A1_ENABLED=false` and `POLICY_QA_ENABLED=false`, source browsing works but live policy answers and new receipt extraction remain disabled.

Validation on 8 October: live Scribe transcribed the generated English sentence “Can I claim dinner during a business trip?” exactly. The first clip used an unsuitable default system voice and yielded an incorrect transcript; an explicit English voice resolved the fixture issue. This verifies connectivity and one short utterance, not a broad speech-quality evaluation. Browser tests cover record/stop/edit, cancel, navigation cleanup and denied microphone access using a fake microphone; backend tests mock provider failures and verify quotas, CSRF, malformed/oversized audio and conversation isolation.
