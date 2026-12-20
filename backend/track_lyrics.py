"""Transcribe locally stored track audio into a reviewable lyrics draft."""

import asyncio
from datetime import datetime, timedelta, timezone
import json
import logging
import os
from pathlib import Path
import signal
import subprocess
import sys
from uuid import uuid4

logger = logging.getLogger(__name__)
MAX_LYRICS_LENGTH = 20_000
MAX_AUDIO_SECONDS = 1800


def lyrics_text(value):
    if isinstance(value, dict):
        value = value.get("text") or value.get("content")
    return str(value or "").strip()


def is_instrumental(release, track):
    return (
        track.get("is_instrumental") is True
        or track.get("instrumental") is True
        or release.get("is_instrumental") is True
        or str(track.get("language") or "").lower() in {"instrumental", "zxx"}
    )


def eligible(release, track):
    return (
        not release.get("imported_from_catalog")
        and release.get("distribution_mode") != "video"
        and not is_instrumental(release, track)
        and not lyrics_text(track.get("lyrics"))
    )


def queued_job():
    return {
        "id": uuid4().hex,
        "status": "queued",
        "attempts": 0,
        "run_after": datetime.now(timezone.utc).isoformat(),
    }


async def transcribe(path, python, model):
    process = await asyncio.create_subprocess_exec(
        "nice", "-n", "15", python, str(Path(__file__).resolve()), path, model,
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        start_new_session=True,
    )
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=900)
    except (asyncio.TimeoutError, asyncio.CancelledError):
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        await process.wait()
        raise
    if process.returncode:
        raise RuntimeError(f"Lyrics transcription exited with status {process.returncode}")
    return json.loads(stdout)


async def run_worker(releases, resolve_audio, python, model):
    while True:
        try:
            now = datetime.now(timezone.utc).isoformat()
            release = await releases.find_one({
                "tracks": {"$elemMatch": {
                    "lyrics_transcription.status": "queued",
                    "lyrics_transcription.run_after": {"$lte": now},
                }},
            }, {"_id": 0, "id": 1, "is_instrumental": 1, "distribution_mode": 1,
                "imported_from_catalog": 1, "audio_path": 1, "tracks": 1})
            if not release:
                await asyncio.sleep(10)
                continue
            for index, track in enumerate(release["tracks"]):
                if not isinstance(track, dict):
                    continue
                job = track.get("lyrics_transcription") or {}
                if job.get("status") != "queued" or job["run_after"] > now:
                    continue
                prefix = f"tracks.{index}"
                guard = {
                    "id": release["id"],
                    f"{prefix}.id": track.get("id"),
                    f"{prefix}.audio_path": track.get("audio_path"),
                    f"{prefix}.lyrics_transcription.id": job["id"],
                    f"{prefix}.lyrics_transcription.status": "queued",
                }
                if not eligible(release, track):
                    result = {"id": job["id"], "status": "skipped"}
                else:
                    try:
                        resolved = resolve_audio(release, track, index)
                        if not resolved or not Path(resolved).is_file():
                            raise FileNotFoundError("Stored track audio is unavailable")
                        result = {"id": job["id"], **await transcribe(resolved, python, model)}
                    except Exception:
                        logger.exception("Lyrics transcription failed for release %s track %s", release["id"], index + 1)
                        attempts = job["attempts"] + 1
                        result = {"id": job["id"], "status": "failed"}
                        if attempts < 3:
                            result = {
                                **job,
                                "attempts": attempts,
                                "run_after": (datetime.now(timezone.utc) + timedelta(minutes=5 * attempts)).isoformat(),
                            }
                await releases.update_one(guard, {"$set": {f"{prefix}.lyrics_transcription": result}})
                break
        except Exception:
            logger.exception("Lyrics worker failed to process its queue")
            await asyncio.sleep(15)


def transcribe_file(path, model_path):
    import numpy as np
    from faster_whisper import WhisperModel

    # Bound decoded audio before loading the model, even if the input is a long or compressed file.
    pcm = subprocess.check_output(
        ["ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-i", path,
         "-map", "0:a:0", "-t", str(MAX_AUDIO_SECONDS + 1), "-ac", "1", "-ar", "16000",
         "-f", "s16le", "pipe:1"],
        timeout=60,
    )
    if len(pcm) > MAX_AUDIO_SECONDS * 16000 * 2:
        return {"status": "too_long"}
    if not pcm:
        return {"status": "no_vocals"}
    audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0
    model = WhisperModel(model_path, device="cpu", compute_type="int8", cpu_threads=1, local_files_only=True)
    segments, _ = model.transcribe(
        audio, vad_filter=True, condition_on_previous_text=False, temperature=0,
    )
    lines = [
        segment.text.strip() for segment in segments
        if segment.avg_logprob >= -0.8 and segment.no_speech_prob < 0.5 and segment.text.strip()
    ]
    text = "\n".join(lines).strip()[:MAX_LYRICS_LENGTH]
    return {"status": "ready", "text": text} if text else {"status": "no_vocals"}


if __name__ == "__main__":
    print(json.dumps(transcribe_file(sys.argv[1], sys.argv[2]), ensure_ascii=False))
