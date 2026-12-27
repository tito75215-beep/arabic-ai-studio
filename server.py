"""
ARABIC AI STUDIO — Free Backend Server
Provides:
1. Static file hosting for the mobile-first Arabic RTL web app.
2. Free Arabic Neural TTS via edge-tts (/api/tts) returning real MP3 audio.
3. Real H.264/AAC MP4 export via PyAV (/api/export-mp4) from deterministic
   Canvas frames (JPEG/PNG sequence) + mixed WAV audio track.
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import os
import re
import time
import uuid
import wave
from pathlib import Path
from typing import Optional

import av
from av.audio.resampler import AudioResampler
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
EXPORTS_DIR = BASE_DIR / "exports"
TTS_CACHE_DIR = BASE_DIR / "exports" / "_tts"
JOBS_DIR = BASE_DIR / "exports" / "_jobs"

EXPORTS_DIR.mkdir(parents=True, exist_ok=True)
TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
JOBS_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="ARABIC AI STUDIO API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Curated free Arabic neural voices (no API key required)
CURATED_VOICES = [
    {"id": "ar-SA-HamedNeural", "name": "حامد (السعودية — رجل، فخم وواضح)", "locale": "ar-SA", "gender": "male"},
    {"id": "ar-SA-ZariyahNeural", "name": "زارية (السعودية — امرأة، ناعمة واحترافية)", "locale": "ar-SA", "gender": "female"},
    {"id": "ar-EG-ShakirNeural", "name": "شاكر (مصر — رجل، مذيع حيوي)", "locale": "ar-EG", "gender": "male"},
    {"id": "ar-EG-SalmaNeural", "name": "سلمى (مصر — امرأة، دافئة وجذابة)", "locale": "ar-EG", "gender": "female"},
    {"id": "ar-AE-HamdanNeural", "name": "حمدان (الإمارات — رجل، إعلامي عصري)", "locale": "ar-AE", "gender": "male"},
    {"id": "ar-AE-FatimaNeural", "name": "فاطمة (الإمارات — امرأة، متوازنة)", "locale": "ar-AE", "gender": "female"},
    {"id": "ar-JO-TaimNeural", "name": "تيم (الأردن — رجل، وثائقي هادئ)", "locale": "ar-JO", "gender": "male"},
    {"id": "ar-JO-SanaNeural", "name": "سنا (الأردن — امرأة، واضحة)", "locale": "ar-JO", "gender": "female"},
    {"id": "ar-LB-RamiNeural", "name": "رامي (لبنان — رجل، إعلاني أنيق)", "locale": "ar-LB", "gender": "male"},
    {"id": "ar-LB-LaylaNeural", "name": "ليلى (لبنان — امرأة، حديثة)", "locale": "ar-LB", "gender": "female"},
    {"id": "ar-QA-MoazNeural", "name": "معاذ (قطر — رجل، رزين)", "locale": "ar-QA", "gender": "male"},
    {"id": "ar-QA-AmalNeural", "name": "أمل (قطر — امرأة، مشرقة)", "locale": "ar-QA", "gender": "female"},
    {"id": "ar-MA-JamalNeural", "name": "جمال (المغرب — رجل)", "locale": "ar-MA", "gender": "male"},
    {"id": "ar-MA-MounaNeural", "name": "منى (المغرب — امرأة)", "locale": "ar-MA", "gender": "female"},
    {"id": "ar-IQ-BasselNeural", "name": "باسل (العراق — رجل)", "locale": "ar-IQ", "gender": "male"},
    {"id": "ar-IQ-RanaNeural", "name": "رنا (العراق — امرأة)", "locale": "ar-IQ", "gender": "female"},
    {"id": "ar-SY-LaithNeural", "name": "ليث (سوريا — رجل)", "locale": "ar-SY", "gender": "male"},
    {"id": "ar-SY-AmanyNeural", "name": "أماني (سوريا — امرأة)", "locale": "ar-SY", "gender": "female"},
    {"id": "ar-DZ-IsmaelNeural", "name": "إسماعيل (الجزائر — رجل)", "locale": "ar-DZ", "gender": "male"},
    {"id": "ar-DZ-AminaNeural", "name": "أمينة (الجزائر — امرأة)", "locale": "ar-DZ", "gender": "female"},
]

ALLOWED_VOICE_IDS = {v["id"] for v in CURATED_VOICES}

# Track chunked export jobs in memory (also backed by filesystem)
EXPORT_JOBS: dict[str, dict] = {}


class TTSRequest(BaseModel):
    text: str
    voice: str = "ar-SA-HamedNeural"
    rate: float = 1.0  # 0.6 to 1.5
    pitch: float = 1.0  # 0.7 to 1.3


class ExportStartRequest(BaseModel):
    width: int
    height: int
    fps: int = 30
    total_frames: int
    title: str = "arabic_ai_studio_video"


def _safe_filename(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_\-\u0600-\u06FF]+", "_", name).strip("_")
    return cleaned[:48] or "arabic_ai_studio_video"


def _format_rate(rate: float) -> str:
    pct = int(round((max(0.6, min(1.5, rate)) - 1.0) * 100))
    return f"{pct:+d}%"


def _format_pitch(pitch: float) -> str:
    hz = int(round((max(0.7, min(1.3, pitch)) - 1.0) * 40))
    return f"{hz:+d}Hz"


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "mp4_export": "libx264" in av.codecs_available and "aac" in av.codecs_available,
        "video_codec": "libx264" if "libx264" in av.codecs_available else "mpeg4",
        "audio_codec": "aac" if "aac" in av.codecs_available else None,
        "neural_tts": HAS_EDGE_TTS,
        "pyav_version": av.__version__,
    }


@app.get("/api/voices")
def list_voices():
    return {"voices": CURATED_VOICES, "neural_tts": HAS_EDGE_TTS}


@app.post("/api/tts")
async def synthesize_tts(req: TTSRequest):
    if not HAS_EDGE_TTS:
        raise HTTPException(status_code=503, detail="ميزة الصوت العصبي غير متاحة حالياً، استخدم صوت المتصفح المجاني.")
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="النص فارغ")
    if len(text) > 1500:
        raise HTTPException(status_code=400, detail="النص طويل جداً للمشهد الواحد (الحد 1500 حرف)")

    voice = req.voice if req.voice in ALLOWED_VOICE_IDS else "ar-SA-HamedNeural"
    rate_str = _format_rate(req.rate)
    pitch_str = _format_pitch(req.pitch)

    file_id = uuid.uuid4().hex[:16]
    out_path = TTS_CACHE_DIR / f"{file_id}.mp3"

    try:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate_str, pitch=pitch_str)
        await communicate.save(str(out_path))
    except Exception as exc:
        if out_path.exists():
            out_path.unlink(missing_ok=True)
        raise HTTPException(status_code=502, detail=f"تعذّر توليد الصوت العربي: {exc}")

    if not out_path.exists() or out_path.stat().st_size == 0:
        raise HTTPException(status_code=502, detail="لم يتم استلام ملف صوتي صالح")

    # Measure duration via PyAV
    duration = 0.0
    try:
        with av.open(str(out_path)) as c:
            if c.duration is not None:
                duration = round(float(c.duration) / av.time_base, 3)
            elif c.streams.audio and c.streams.audio[0].duration and c.streams.audio[0].time_base:
                duration = round(float(c.streams.audio[0].duration * c.streams.audio[0].time_base), 3)
    except Exception:
        duration = 0.0

    return {
        "ok": True,
        "url": f"/api/tts-audio/{file_id}.mp3",
        "voice": voice,
        "duration": duration,
        "size_bytes": out_path.stat().st_size,
    }


@app.get("/api/tts-audio/{filename}")
def get_tts_audio(filename: str):
    if not re.fullmatch(r"[a-f0-9]{16}\.mp3", filename):
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = TTS_CACHE_DIR / filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio not found")
    return FileResponse(path, media_type="audio/mpeg", filename=filename)


def _mux_frames_and_audio_to_mp4(
    frame_paths: list[Path],
    audio_path: Optional[Path],
    output_path: Path,
    width: int,
    height: int,
    fps: int,
) -> dict:
    # Ensure even dimensions required by H.264 yuv420p
    width = width if width % 2 == 0 else width - 1
    height = height if height % 2 == 0 else height - 1
    fps = max(12, min(60, int(fps)))

    has_valid_audio = audio_path is not None and audio_path.exists() and audio_path.stat().st_size > 44

    # Use temporary file first, then rename atomically
    tmp_out = output_path.with_suffix(".tmp.mp4")

    container = av.open(str(tmp_out), mode="w", format="mp4", options={"movflags": "+faststart"})
    try:
        video_codec = "libx264" if "libx264" in av.codecs_available else "mpeg4"
        v_stream = container.add_stream(video_codec, rate=fps)
        v_stream.width = width
        v_stream.height = height
        v_stream.pix_fmt = "yuv420p"
        if video_codec == "libx264":
            v_stream.options = {
                "preset": "veryfast",
                "crf": "22",
                "profile": "high",
                "level": "4.0",
            }
        else:
            v_stream.bit_rate = 3_000_000

        a_stream = None
        if has_valid_audio:
            a_stream = container.add_stream("aac", rate=44100)
            a_stream.bit_rate = 128_000
            a_stream.layout = "stereo"

        # Encode video frames deterministically
        for idx, fp in enumerate(frame_paths):
            with Image.open(fp) as im:
                rgb = im.convert("RGB")
                if rgb.size != (width, height):
                    rgb = rgb.resize((width, height), Image.Resampling.LANCZOS)
                frame = av.VideoFrame.from_image(rgb)
                frame.pts = idx
                for packet in v_stream.encode(frame):
                    container.mux(packet)

        for packet in v_stream.encode():
            container.mux(packet)

        # Encode and mux audio if provided
        if a_stream is not None and audio_path is not None:
            target_duration = len(frame_paths) / float(fps)
            resampler = AudioResampler(format="fltp", layout="stereo", rate=44100)
            written_samples = 0
            max_samples = int(round(target_duration * 44100))

            with av.open(str(audio_path)) as audio_in:
                in_stream = audio_in.streams.audio[0]
                for frame in audio_in.decode(in_stream):
                    frame.pts = None
                    for r_frame in resampler.resample(frame):
                        if written_samples >= max_samples:
                            break
                        if written_samples + r_frame.samples > max_samples:
                            remaining = max_samples - written_samples
                            arr = r_frame.to_ndarray()[:, :remaining]
                            r_frame = av.AudioFrame.from_ndarray(arr, format="fltp", layout="stereo")
                            r_frame.sample_rate = 44100
                        written_samples += r_frame.samples
                        for packet in a_stream.encode(r_frame):
                            container.mux(packet)
                    if written_samples >= max_samples:
                        break
                # Flush resampler
                if written_samples < max_samples:
                    for r_frame in resampler.resample(None):
                        if written_samples >= max_samples:
                            break
                        if written_samples + r_frame.samples > max_samples:
                            remaining = max_samples - written_samples
                            arr = r_frame.to_ndarray()[:, :remaining]
                            r_frame = av.AudioFrame.from_ndarray(arr, format="fltp", layout="stereo")
                            r_frame.sample_rate = 44100
                        written_samples += r_frame.samples
                        for packet in a_stream.encode(r_frame):
                            container.mux(packet)
            for packet in a_stream.encode():
                container.mux(packet)
    finally:
        container.close()

    tmp_out.replace(output_path)

    # Verify the generated MP4 by reopening it with PyAV
    verify_info = {
        "video_codec": None,
        "audio_codec": None,
        "width": 0,
        "height": 0,
        "duration": 0.0,
        "video_frames": 0,
        "size_bytes": output_path.stat().st_size,
    }
    with av.open(str(output_path)) as vc:
        if vc.duration is not None:
            verify_info["duration"] = round(float(vc.duration) / av.time_base, 2)
        if vc.streams.video:
            vs = vc.streams.video[0]
            verify_info["video_codec"] = vs.codec_context.name
            verify_info["width"] = vs.codec_context.width
            verify_info["height"] = vs.codec_context.height
            verify_info["video_frames"] = vs.frames or len(frame_paths)
        if vc.streams.audio:
            verify_info["audio_codec"] = vc.streams.audio[0].codec_context.name

    return verify_info


@app.post("/api/export/start")
def export_start(req: ExportStartRequest):
    if req.width < 240 or req.width > 1920 or req.height < 240 or req.height > 1920:
        raise HTTPException(status_code=400, detail="أبعاد الفيديو غير صالحة")
    if req.total_frames < 1 or req.total_frames > 3600:
        raise HTTPException(status_code=400, detail="عدد الإطارات خارج النطاق المسموح (1-3600)")

    job_id = uuid.uuid4().hex[:14]
    job_dir = JOBS_DIR / job_id
    (job_dir / "frames").mkdir(parents=True, exist_ok=True)

    EXPORT_JOBS[job_id] = {
        "id": job_id,
        "width": req.width,
        "height": req.height,
        "fps": max(12, min(60, req.fps)),
        "total_frames": req.total_frames,
        "title": _safe_filename(req.title),
        "created_at": time.time(),
        "received_frames": 0,
        "has_audio": False,
        "dir": str(job_dir),
    }
    return {"ok": True, "job_id": job_id}


@app.post("/api/export/{job_id}/frames")
async def export_upload_frames(
    job_id: str,
    indices: str = Form(...),
    frames: list[UploadFile] = File(...),
):
    job = EXPORT_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="مهمة التصدير غير موجودة")

    try:
        idx_list = json.loads(indices)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid indices")

    if len(idx_list) != len(frames):
        raise HTTPException(status_code=400, detail="Frame count mismatch")

    frames_dir = Path(job["dir"]) / "frames"
    for idx, up in zip(idx_list, frames):
        idx_int = int(idx)
        if idx_int < 0 or idx_int >= job["total_frames"]:
            continue
        data = await up.read()
        target = frames_dir / f"{idx_int:06d}.jpg"
        target.write_bytes(data)

    job["received_frames"] = len(list(frames_dir.glob("*.jpg")))
    return {"ok": True, "received_frames": job["received_frames"]}


@app.post("/api/export/{job_id}/audio")
async def export_upload_audio(
    job_id: str,
    audio: UploadFile = File(...),
):
    job = EXPORT_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="مهمة التصدير غير موجودة")

    audio_path = Path(job["dir"]) / "mix.wav"
    content = await audio.read()
    audio_path.write_bytes(content)
    job["has_audio"] = audio_path.stat().st_size > 44
    return {"ok": True, "size_bytes": len(content)}


@app.post("/api/export/{job_id}/finalize")
async def export_finalize(job_id: str):
    job = EXPORT_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="مهمة التصدير غير موجودة")

    job_dir = Path(job["dir"])
    frames_dir = job_dir / "frames"
    frame_paths = sorted(frames_dir.glob("*.jpg"))
    if not frame_paths:
        raise HTTPException(status_code=400, detail="لم يتم استلام أي إطارات فيديو")

    audio_path = job_dir / "mix.wav"
    if not audio_path.exists():
        audio_path = None

    filename = f"{job['title']}_{job_id[:6]}.mp4"
    output_path = EXPORTS_DIR / filename

    try:
        info = await asyncio.to_thread(
            _mux_frames_and_audio_to_mp4,
            frame_paths,
            audio_path,
            output_path,
            job["width"],
            job["height"],
            job["fps"],
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"فشل ترميز MP4: {exc}")
    finally:
        # Clean up temporary frame files to conserve storage
        try:
            for fp in frames_dir.glob("*"):
                fp.unlink(missing_ok=True)
            frames_dir.rmdir()
            if (job_dir / "mix.wav").exists():
                (job_dir / "mix.wav").unlink(missing_ok=True)
            job_dir.rmdir()
        except Exception:
            pass
        EXPORT_JOBS.pop(job_id, None)

    return {
        "ok": True,
        "filename": filename,
        "download_url": f"/api/exports/{filename}",
        "preview_url": f"/api/exports/{filename}",
        "verified": info,
    }


@app.get("/api/exports/{filename}")
def get_exported_video(filename: str, download: int = 0):
    if "/" in filename or ".." in filename or not filename.endswith(".mp4"):
        raise HTTPException(status_code=400, detail="Invalid filename")
    path = EXPORTS_DIR / filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Video not found")
    if download == 1:
        return FileResponse(
            path,
            media_type="video/mp4",
            filename=filename,
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    return FileResponse(path, media_type="video/mp4")


# Mount static frontend at root
app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", "8080"))
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=False)
