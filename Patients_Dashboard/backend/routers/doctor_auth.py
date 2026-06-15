import os, time, hmac, hashlib, base64, json, logging
from fastapi import APIRouter, HTTPException, Header, Depends
from pydantic import BaseModel
from typing import Optional
from dotenv import load_dotenv

load_dotenv()
logger = logging.getLogger(__name__)

DOCTOR_PASSWORD = os.getenv("DOCTOR_SHARED_PASSWORD", "medilink2024")
JWT_SECRET      = os.getenv("DOCTOR_JWT_SECRET", "doctor-jwt-secret-change-me")

router = APIRouter(prefix="/doctor/auth", tags=["doctor-auth"])

_db = None
def _get_db():
    global _db
    if _db is None:
        try:
            from supabase import create_client
            url = os.getenv("SUPABASE_URL", "")
            key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", os.getenv("SUPABASE_ANON_KEY", ""))
            if url and key:
                _db = create_client(url, key)
        except Exception:
            pass
    return _db


def _make_token(payload: dict) -> str:
    data = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    sig = hmac.new(JWT_SECRET.encode(), data.encode(), hashlib.sha256).hexdigest()
    return f"{data}.{sig}"


def _verify_token(token: str) -> dict:
    try:
        data, sig = token.rsplit(".", 1)
        expected = hmac.new(JWT_SECRET.encode(), data.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("bad signature")
        padded = data + "=" * (4 - len(data) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded))
        if payload.get("exp", 0) < time.time():
            raise ValueError("expired")
        return payload
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(401, f"Token invalid: {e}")


async def get_current_doctor(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Authorization header missing")
    return _verify_token(authorization[7:])


class LoginBody(BaseModel):
    doctor_id: int
    password: str


@router.get("/doctors")
async def list_doctors():
    """Return all doctors for the login dropdown — no auth required."""
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")
    try:
        res = db.table("doctors").select(
            "id, consultation_fee, rating, profiles(full_name), specializations(name)"
        ).execute()
        return [
            {
                "id": d["id"],
                "name": (d.get("profiles") or {}).get("full_name", ""),
                "specialization": (d.get("specializations") or {}).get("name", ""),
                "fee": d.get("consultation_fee"),
                "rating": d.get("rating"),
            }
            for d in res.data
        ]
    except Exception as e:
        raise HTTPException(500, str(e))


@router.post("/login")
async def doctor_login(body: LoginBody):
    if body.password != DOCTOR_PASSWORD:
        raise HTTPException(401, "كلمة المرور غلط")

    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")

    try:
        res = db.table("doctors").select(
            "id, profile_id, consultation_fee, rating, profiles(full_name, email), specializations(name)"
        ).eq("id", body.doctor_id).execute()

        if not res.data:
            raise HTTPException(404, "الدكتور مش موجود")

        doc = res.data[0]
        profile = doc.get("profiles") or {}
        spec    = doc.get("specializations") or {}

        payload = {
            "doctor_id":      doc["id"],
            "profile_id":     doc.get("profile_id"),
            "name":           profile.get("full_name", ""),
            "specialization": spec.get("name", ""),
            "exp":            int(time.time()) + 86400 * 7,
        }
        return {
            "token": _make_token(payload),
            "doctor": {
                "id":             doc["id"],
                "name":           profile.get("full_name", ""),
                "specialization": spec.get("name", ""),
                "fee":            doc.get("consultation_fee"),
                "rating":         doc.get("rating"),
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/me")
async def get_me(doctor: dict = Depends(get_current_doctor)):
    return doctor
