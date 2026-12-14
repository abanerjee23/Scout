"""Live-runner privacy and ownership boundaries; tests make zero provider calls."""

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest

from backend.tests.test_meals import meal as meal
from scripts import live_release


def test_source_path_cannot_read_local_configuration():
    with pytest.raises(ValueError, match="Only packaged"):
        live_release.render_sources([{"source": ".env"}])


def test_live_packet_permissions_and_document_identity_normalization(tmp_path):
    path = tmp_path / "results.json"
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text("old")
    temporary.chmod(0o644)
    source = {"documentId": "private-id", "snippet": "private-id", "refs": [
        {"documentId": "private-id"}]}
    result = live_release.normalize_documents(source, {"private-id": "synthetic-fixture"})
    live_release.save(path, result)
    assert path.stat().st_mode & 0o777 == 0o600
    assert json.loads(path.read_text()) == {
        "documentId": "synthetic-fixture", "snippet": "private-id",
        "refs": [{"documentId": "synthetic-fixture"}]
    }


def test_runner_refuses_a_remote_database_before_any_http_commands(monkeypatch):
    state = SimpleNamespace(settings=SimpleNamespace(
        production=False, database_url="postgresql://synthetic@example.com/unloop"))
    monkeypatch.setattr(live_release, "create_app", lambda *_args: SimpleNamespace(state=state))
    with pytest.raises(ValueError, match="local development database"):
        live_release.Run()


@pytest.mark.parametrize("state", ["queued", "processing"])
def test_expense_runner_refuses_another_owners_due_job(postgres, meal, state):
    from scout.models import ExpenseJob
    from sqlalchemy import select
    from sqlalchemy.orm import Session

    # The existing fixture created a real queued expense in the isolated DB.
    assert meal[3]["id"]
    with Session(postgres[1]) as db, db.begin():
        job = db.scalar(select(ExpenseJob))
        job.state = state
        if state == "processing":
            job.lease_token = uuid4()
            job.lease_until = datetime.now(UTC) - timedelta(seconds=5)
        owner = job.session_id
    run = object.__new__(live_release.Run)
    run.engine, run.owner = postgres[1], uuid4()
    with pytest.raises(ValueError, match="unrelated queued"):
        run.owns_next_job(ExpenseJob)
    run.owner = owner
    with pytest.raises(ValueError, match="unrelated queued"):
        run.owns_next_job(ExpenseJob, uuid4())
    run.owns_next_job(ExpenseJob, meal[3]["id"])
