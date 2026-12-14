"""Dictation security, enforced audio limits and durable spend reservations."""

import io
import wave
from datetime import UTC, datetime
from unittest.mock import Mock

import httpx
import pytest
from scout import voice
from scout.api import ApiProblem
from scout.models import VoiceUsage
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.tests.conftest import ORIGIN


def recording(seconds=1, rate=16000):
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(rate)
        audio.writeframes(b"\0\0" * int(rate * seconds))
    return output.getvalue()


@pytest.fixture
def configured(client, postgres, monkeypatch):
    with Session(postgres[1]) as db, db.begin():
        db.execute(delete(VoiceUsage))
    client.app.state.elevenlabs_key = "private-test-key"
    fake = Mock(return_value="Can I claim dinner?")
    monkeypatch.setattr(voice, "provider_transcript", fake)
    session = client.post("/api/session", json={}, headers={"Origin": ORIGIN}).json()
    headers = {"Origin": ORIGIN, "X-CSRF-Token": session["csrfToken"], "Content-Type": "audio/wav"}
    return client, headers, fake


def test_voice_requires_session_origin_csrf_and_correct_media_type(configured):
    client, headers, fake = configured
    path = "/api/voice/transcriptions"
    assert (
        client.post(
            path, content=recording(), headers={**headers, "Origin": "https://other.test"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            path, content=recording(), headers={**headers, "X-CSRF-Token": "wrong"}
        ).status_code
        == 403
    )
    assert (
        client.post(
            path, content=recording(), headers={**headers, "Content-Type": "video/mp4"}
        ).status_code
        == 415
    )
    client.cookies.clear()
    assert client.post(path, content=recording(), headers=headers).status_code == 401
    fake.assert_not_called()


def test_voice_returns_only_draft_text_and_reserves_usage(configured, postgres):
    client, headers, fake = configured
    assert client.get("/api/voice/status").json() == {"available": True, "maxSeconds": 60}
    response = client.post("/api/voice/transcriptions", headers=headers, content=recording(2))
    assert response.status_code == 200, response.text
    assert response.json() == {"text": "Can I claim dinner?"}
    fake.assert_called_once()
    assert client.get("/api/reports").json() == {"reports": []}
    with Session(postgres[1]) as db:
        rows = db.scalars(select(VoiceUsage)).all()
        assert len(rows) == 2 and all(row.seconds == 2 and row.calls == 1 for row in rows)


@pytest.mark.parametrize(
    "body", [b"not audio", recording(0.05), recording(1, 8000), recording(1)[:-10], recording(61)]
)
def test_invalid_audio_never_reaches_provider(configured, body):
    client, headers, fake = configured
    assert client.post("/api/voice/transcriptions", headers=headers, content=body).status_code in {
        413,
        422,
    }
    fake.assert_not_called()


def test_session_limit_is_atomic_and_global_limit_survives_new_sessions(configured, postgres):
    client, headers, fake = configured
    client.app.state.voice_session_seconds = 1
    assert (
        client.post("/api/voice/transcriptions", headers=headers, content=recording()).status_code
        == 200
    )
    assert (
        client.post("/api/voice/transcriptions", headers=headers, content=recording()).status_code
        == 429
    )
    with Session(postgres[1]) as db:
        assert db.get(VoiceUsage, f"{datetime.now(UTC).date()}:global").seconds == 1
    client.cookies.clear()
    session = client.post("/api/session", json={}, headers={"Origin": ORIGIN}).json()
    headers["X-CSRF-Token"] = session["csrfToken"]
    client.app.state.voice_daily_seconds = 1
    assert (
        client.post("/api/voice/transcriptions", headers=headers, content=recording()).status_code
        == 429
    )
    assert fake.call_count == 1


def test_failed_provider_keeps_reservation(configured, postgres):
    client, headers, fake = configured
    fake.side_effect = ApiProblem(504, "voice_timeout", "Try again.")
    assert (
        client.post("/api/voice/transcriptions", headers=headers, content=recording()).status_code
        == 504
    )
    with Session(postgres[1]) as db:
        assert db.get(VoiceUsage, f"{datetime.now(UTC).date()}:global").calls == 1


def test_missing_key_does_not_spend(configured):
    client, headers, fake = configured
    client.app.state.elevenlabs_key = ""
    assert client.get("/api/voice/status").json()["available"] is False
    assert (
        client.post("/api/voice/transcriptions", headers=headers, content=recording()).status_code
        == 503
    )
    fake.assert_not_called()


@pytest.mark.parametrize(
    "reply,code",
    [
        (httpx.Response(401, text="secret provider diagnostic"), "voice_unavailable"),
        (httpx.Response(429), "voice_provider_limit"),
        (httpx.Response(200, json={"text": ""}), "no_speech"),
        (httpx.Response(200, json={"text": {"invalid": "data"}}), "voice_unavailable"),
        (httpx.Response(200, text="bad json"), "voice_unavailable"),
    ],
)
def test_provider_failures_are_sanitized(monkeypatch, reply, code):
    fake = Mock()
    fake.__enter__ = Mock(return_value=fake)
    fake.__exit__ = Mock(return_value=False)
    fake.post.return_value = reply
    monkeypatch.setattr(voice.httpx, "Client", Mock(return_value=fake))
    with pytest.raises(ApiProblem) as error:
        voice.provider_transcript("private-key", recording())
    assert error.value.code == code
    assert "secret" not in error.value.message


def test_actual_stream_bytes_are_bounded_even_if_content_length_is_forged(configured):
    client, headers, fake = configured
    response = client.post(
        "/api/voice/transcriptions",
        headers={**headers, "Content-Length": "1"},
        content=b"x" * (voice.MAX_BYTES + 1),
    )
    assert response.status_code == 413
    fake.assert_not_called()
