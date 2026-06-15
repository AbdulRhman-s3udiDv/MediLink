from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from supabase import create_client, Client
import os
from dotenv import load_dotenv

load_dotenv()

router = APIRouter(prefix="/api/auth", tags=["auth"])

supabase_url = os.getenv("SUPABASE_URL", "")
supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", os.getenv("SUPABASE_ANON_KEY", ""))

try:
    if supabase_url and supabase_key:
        supabase: Client = create_client(supabase_url, supabase_key)
    else:
        supabase = None
except Exception:
    supabase = None

class ProfileSyncDto(BaseModel):
    auth_user_id: str
    email: str
    full_name: str
    phone: str

@router.post("/sync-profile")
def sync_profile(profile: ProfileSyncDto):
    if not supabase:
        raise HTTPException(status_code=500, detail="Supabase connection not configured in .env")
    
    try:
        # Assuming table is named 'profiles' or 'patients'
        response = supabase.table("profiles").insert({
            "auth_user_id": profile.auth_user_id,
            "email": profile.email,
            "full_name": profile.full_name,
            "phone": profile.phone,
            "role": "patient"
        }).execute()
        return {"status": "success", "data": getattr(response, "data", [])}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

class ForgotPasswordDto(BaseModel):
    email: str

@router.post("/forgot-password")
def forgot_password(data: ForgotPasswordDto):
    if not supabase:
        raise HTTPException(status_code=500, detail="Supabase connection not configured in .env")
    
    try:
        response = supabase.auth.reset_password_email(data.email)
        return {"status": "success", "message": "Password reset email sent."}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
