"""Short opt-in dictation. Audio is transient; only usage counts are retained."""

import io
import logging
import math
import wave
from datetime import UTC, datetime
from time import monotonic

import httpx
from fastapi import APIRouter, Request
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from starlette.concurrency import run_in_threadpool

from scout.api import ApiProblem, Db, MutationOwner, Owner
from scout.models import VoiceUsage

router = APIRouter(prefix="/api/voice")
MAX_SECONDS = 60
MAX_BYTES = 44 + 16000 * 2 * MAX_SECONDS
logger = logging.getLogger(__name__)


def validate_audio(content: bytes) -> int:
    # A single canonical PCM format keeps duration enforceable before spending money.
    try:
        with wave.open(io.BytesIO(content)) as audio:
            frames = audio.getnframes()
            if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
                raise ValueError
            if not 4000 <= frames <= 16000 * MAX_SECONDS:
                raise ValueError
            if len(audio.readframes(frames)) != frames * 2:
                raise ValueError
    except (wave.Error, EOFError, ValueError):
        raise ApiProblem(
            422, "invalid_audio", "Record between 1 and 60 seconds and try again."
        ) from None
    return math.ceil(frames / 16000)


def reserve_voice(db, owner_id, seconds, global_seconds, session_seconds):
    day = datetime.now(UTC).date().isoformat()
    for key, cap, calls in [
        (f"{day}:global", global_seconds, 120),
        (f"{day}:{owner_id}", session_seconds, 30),
    ]:
        db.execute(insert(VoiceUsage).values(key=key, seconds=0, calls=0).on_conflict_do_nothing())
        usage = db.scalar(select(VoiceUsage).where(VoiceUsage.key == key).with_for_update())
        if usage.seconds + seconds > cap or usage.calls >= calls:
            raise ApiProblem(
                429, "voice_limit", "Today's dictation limit is reached. You can still type."
            )
        usage.seconds += seconds
        usage.calls += 1


def provider_transcript(key, content):
    try:
        # No automatic retries: a timeout may already have consumed provider credit.
        with httpx.Client(timeout=httpx.Timeout(30, connect=5), follow_redirects=False) as client:
            response = client.post(
                "https://api.elevenlabs.io/v1/speech-to-text",
                headers={"xi-api-key": key},
                data={"model_id": "scribe_v2", "tag_audio_events": "false", "diarize": "false"},
                files={"file": ("dictation.wav", content, "audio/wav")},
            )
        if response.status_code == 429:
            raise ApiProblem(
                429,
                "voice_provider_limit",
                "Dictation is busy or out of credits. Try later or type.",
            )
        if response.status_code != 200:
            raise ValueError
        result = response.json()
        transcript = result.get("text") if isinstance(result, dict) else None
        if not isinstance(transcript, str) or len(transcript) > 8000:
            raise ValueError
        if not transcript.strip():
            raise ApiProblem(422, "no_speech", "No speech detected. Try recording again.")
        return transcript.strip()
    except httpx.TimeoutException:
        raise ApiProblem(
            504, "voice_timeout", "Transcription took too long. Try again or type your message."
        ) from None
    except (httpx.HTTPError, ValueError):
        raise ApiProblem(
            503, "voice_unavailable", "Dictation is unavailable. You can still type."
        ) from None


@router.get("/status")
def status(request: Request, owner: Owner):
    return {"available": bool(request.app.state.elevenlabs_key), "maxSeconds": MAX_SECONDS}


@router.post("/transcriptions")
async def transcribe(request: Request, db: Db, owner: MutationOwner):
    key = request.app.state.elevenlabs_key
    if not key:
        raise ApiProblem(503, "voice_unconfigured", "Dictation is unavailable. You can still type.")
    content = bytearray()
    async for chunk in request.stream():
        if len(content) + len(chunk) > MAX_BYTES:
            raise ApiProblem(413, "audio_too_large", "Record up to 60 seconds at a time.")
        content.extend(chunk)
    seconds = validate_audio(bytes(content))
    await run_in_threadpool(
        reserve_voice,
        db,
        owner.id,
        seconds,
        request.app.state.voice_daily_seconds,
        request.app.state.voice_session_seconds,
    )
    # Persist the reservation before making a paid call, including uncertain failures.
    # Release the session lock and DB connection while the provider transcribes.
    await run_in_threadpool(db.commit)
    started, outcome = monotonic(), "complete"
    try:
        transcript = await run_in_threadpool(provider_transcript, key, bytes(content))
        return {"text": transcript}
    except ApiProblem as error:
        outcome = error.code
        raise
    finally:
        logger.info(
            "voice outcome=%s seconds=%d latency_ms=%d",
            outcome,
            seconds,
            (monotonic() - started) * 1000,
        )
