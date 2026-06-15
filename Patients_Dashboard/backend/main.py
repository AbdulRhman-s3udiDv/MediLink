import asyncio
import logging
import os
import signal
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from routers.auth import router as auth_router
from routers.patient import router as patient_router
from routers.appointments import router as appointments_router
from routers.chatbot import router as chatbot_router, warmup, keep_warm
from routers.voice_token import router as voice_router
from routers.doctor_auth import router as doctor_auth_router
from routers.doctor_dashboard import router as doctor_dashboard_router
from routers.doctor_chatbot import router as doctor_chatbot_router

logger = logging.getLogger(__name__)
_voice_proc = None
_BACKEND = Path(__file__).parent
_PID_FILE = _BACKEND / ".voice_agent.pid"


def _kill_old_voice_agent():
    """Kill any leftover voice agent from a previous uvicorn reload."""
    if not _PID_FILE.exists():
        return
    try:
        pid = int(_PID_FILE.read_text().strip())
        os.kill(pid, signal.SIGTERM)
        logger.info("Killed old voice agent (pid=%d)", pid)
    except (ProcessLookupError, ValueError, OSError):
        pass
    try:
        _PID_FILE.unlink()
    except OSError:
        pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _voice_proc
    asyncio.create_task(warmup())
    asyncio.create_task(keep_warm())

    # Kill any leftover worker from previous reload before starting a new one
    _kill_old_voice_agent()

    try:
        _voice_proc = subprocess.Popen(
            [sys.executable, str(_BACKEND / "voice_agent.py"), "dev"],
            cwd=str(_BACKEND),
        )
        _PID_FILE.write_text(str(_voice_proc.pid))
        logger.info("Voice agent worker started (pid=%d)", _voice_proc.pid)
    except Exception as e:
        logger.warning("Could not auto-start voice agent: %s", e)

    yield

    if _voice_proc:
        try:
            _voice_proc.terminate()
            _voice_proc.wait(timeout=5)
            logger.info("Voice agent worker stopped")
        except Exception:
            pass
    try:
        _PID_FILE.unlink()
    except OSError:
        pass


app = FastAPI(title="MediLink Patient Portal API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(patient_router)
app.include_router(appointments_router)
app.include_router(chatbot_router)
app.include_router(voice_router)
app.include_router(doctor_auth_router)
app.include_router(doctor_dashboard_router)
app.include_router(doctor_chatbot_router)


@app.get("/")
def read_root():
    return {"message": "Patient Portal API is running"}


@app.get("/health")
def health_check():
    return {"status": "ok"}
