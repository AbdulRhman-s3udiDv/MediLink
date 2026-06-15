"""
LiveKit access-token endpoint.
The frontend calls GET /voice/token to get a short-lived JWT that lets the
browser join a LiveKit room.  The voice agent worker receives the same room
and starts the voice session automatically.
"""

import os
import uuid
import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import JSONResponse
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

load_dotenv()

LIVEKIT_URL        = os.getenv("LIVEKIT_URL", "")
LIVEKIT_API_KEY    = os.getenv("LIVEKIT_API_KEY", "")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "")

router = APIRouter(prefix="/voice", tags=["voice"])
_bearer = HTTPBearer(auto_error=False)


def _make_token(room_name: str, identity: str, patient_id: str, access_token: str) -> str:
    from livekit.api import AccessToken, VideoGrants
    token = (
        AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
        .with_identity(identity)
        .with_name(identity)
        .with_grants(VideoGrants(room_join=True, room=room_name))
        .with_metadata(json.dumps({
            "patient_id":   patient_id,
            "access_token": access_token,
        }))
    )
    return token.to_jwt()


@router.get("/token")
async def get_voice_token(
    patient_id: str = "",
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
):
    if not LIVEKIT_API_KEY or not LIVEKIT_API_SECRET:
        raise HTTPException(status_code=503, detail="LiveKit not configured")

    # Unique room per call — prevents two agents joining from stale dispatches
    _suffix   = uuid.uuid4().hex[:6]
    room_name = f"medical-{(patient_id or 'guest')[:8]}-{_suffix}"
    identity  = patient_id or f"guest-{_suffix}"
    access_token = credentials.credentials if credentials else ""

    try:
        jwt = _make_token(room_name, identity, patient_id, access_token)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Token error: {e}")

    return JSONResponse({
        "token":     jwt,
        "room_name": room_name,
        "livekit_url": LIVEKIT_URL,
    })
