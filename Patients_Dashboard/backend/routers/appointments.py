import os
from datetime import date as dt_date, datetime, time as dt_time, timedelta
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from supabase import create_client, Client
from dotenv import load_dotenv
from typing import Optional

load_dotenv()

router = APIRouter(prefix="/api/appointments", tags=["appointments"])

supabase_url: str = os.environ.get("SUPABASE_URL")
supabase_key: str = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", os.environ.get("SUPABASE_ANON_KEY"))
db: Client = create_client(supabase_url, supabase_key)


class BookingRequest(BaseModel):
    auth_user_id: str          # Supabase auth UUID
    doctor_id: int
    scheduled_at: str          # ISO-8601 datetime string
    end_at: Optional[str] = None
    reason: str = "General Consultation"
    # User metadata – sent by frontend so we can auto-provision missing profile/patient
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None


@router.post("/book")
def book_appointment(req: BookingRequest, request: Request):
    """Create a new appointment. Uses service_role key to bypass RLS."""
    try:
        # ── 1. Get or auto-create profile ──────────────────────────────────
        profile_res = db.table("profiles").select("id").eq("auth_user_id", req.auth_user_id).execute()
        if profile_res.data:
            profile_id = profile_res.data[0]["id"]
        else:
            new_profile = db.table("profiles").insert({
                "id":           req.auth_user_id,   # profiles.id = auth.users.id
                "auth_user_id": req.auth_user_id,
                "full_name":    req.full_name or "Patient",
                "email":        req.email    or "",
                "phone":        req.phone    or "",
                "role":         "patient",
            }).execute()
            if not new_profile.data:
                raise HTTPException(status_code=500, detail="Could not create user profile.")
            profile_id = new_profile.data[0]["id"]

        # ── 2. Get or auto-create patient record ───────────────────────────
        patient_res = db.table("patients").select("id").eq("profile_id", profile_id).execute()
        if patient_res.data:
            patient_id = patient_res.data[0]["id"]
        else:
            new_patient = db.table("patients").insert({"profile_id": profile_id}).execute()
            if not new_patient.data:
                raise HTTPException(status_code=500, detail="Could not create patient record.")
            patient_id = new_patient.data[0]["id"]

        # ── 3. Insert appointment ──────────────────────────────────────────
        payload = {
            "doctor_id":        req.doctor_id,
            "patient_id":       patient_id,
            "scheduled_at":     req.scheduled_at,
            "status":           "pending",
            "reason_for_visit": req.reason,
            "booked_by":        req.auth_user_id,
        }
        if req.end_at:
            payload["end_at"] = req.end_at

        result = db.table("appointments").insert(payload).execute()
        return {"message": "Appointment booked successfully", "data": result.data}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))



@router.get("/available-slots/{doctor_id}/{date_str}")
def get_available_slots(doctor_id: int, date_str: str):
    """
    Given a doctor_id and a date (YYYY-MM-DD), return the list of available
    30-minute time slots ('HH:MM') after subtracting already-booked ones.
    """
    try:
        target_date = dt_date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date. Use YYYY-MM-DD.")

    # day_of_week: 0=Monday ... 6=Sunday  (matches Python weekday())
    day_of_week = target_date.weekday()

    # Only allow booking up to 2 months ahead
    today = dt_date.today()
    two_months_later = dt_date(today.year, today.month + 2 if today.month <= 10 else (today.month - 10), today.day if today.month <= 10 else today.day)
    if target_date < today or target_date > two_months_later:
        return {"slots": [], "message": "Date out of bookable range."}

    try:
        # Get doctor's schedule for this weekday
        sched_res = db.table("doctor_schedules") \
            .select("*") \
            .eq("doctor_id", doctor_id) \
            .eq("day_of_week", day_of_week) \
            .eq("is_active", True) \
            .execute()

        if not sched_res.data:
            return {"slots": [], "message": "Doctor is not available on this day."}

        sched = sched_res.data[0]

        def parse_t(t_str):
            if not t_str:
                return None
            parts = str(t_str).split(":")
            return dt_time(int(parts[0]), int(parts[1]))

        start       = parse_t(sched["start_time"])
        end         = parse_t(sched["end_time"])
        break_start = parse_t(sched.get("break_start"))
        break_end   = parse_t(sched.get("break_end"))
        slot_mins   = int(sched.get("slot_duration_minutes") or 30)

        # Generate all slots for the day
        all_slots = []
        cur = datetime.combine(target_date, start)
        end_dt = datetime.combine(target_date, end)
        delta = timedelta(minutes=slot_mins)

        while cur + delta <= end_dt:
            t = cur.time()
            # Skip if inside break
            if break_start and break_end and break_start <= t < break_end:
                cur += delta
                continue
            # Don't offer slots in the past for today
            if target_date == today and t <= datetime.now().time():
                cur += delta
                continue
            all_slots.append(cur.strftime("%H:%M"))
            cur += delta

        # Fetch booked slots for this doctor on this date (exclude cancelled/no_show)
        date_start = "{}T00:00:00".format(date_str)
        date_end   = "{}T23:59:59".format(date_str)
        booked_res = db.table("appointments") \
            .select("scheduled_at, status") \
            .eq("doctor_id", doctor_id) \
            .gte("scheduled_at", date_start) \
            .lte("scheduled_at", date_end) \
            .execute()

        booked_times = set()
        for apt in (booked_res.data or []):
            status = (apt.get("status") or "").lower()
            if status in ("cancelled", "no_show"):
                continue
            raw = apt["scheduled_at"]  # e.g. "2026-04-20T10:00:00+00:00"
            try:
                dt_obj = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                booked_times.add("{:02d}:{:02d}".format(dt_obj.hour, dt_obj.minute))
            except Exception:
                pass

        available = [s for s in all_slots if s not in booked_times]
        return {
            "slots":         available,
            "date":          date_str,
            "doctor_id":     doctor_id,
            "available":     len(available),
            "booked":        len(booked_times),
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{auth_user_id}")
def get_patient_appointments(auth_user_id: str):
    """Return ALL appointments (past + upcoming) for a patient, enriched with doctor info."""
    try:
        # Resolve auth user → profile → patient
        profile_res = db.table("profiles").select("id").eq("auth_user_id", auth_user_id).execute()
        if not profile_res.data:
            return {"appointments": []}

        profile_id = profile_res.data[0]["id"]
        patient_res = db.table("patients").select("id").eq("profile_id", profile_id).execute()
        if not patient_res.data:
            return {"appointments": []}

        patient_id = patient_res.data[0]["id"]

        # Fetch all appointments newest first
        apts_res = db.table("appointments") \
            .select("*") \
            .eq("patient_id", patient_id) \
            .order("scheduled_at", desc=True) \
            .execute()

        appointments = apts_res.data or []
        if not appointments:
            return {"appointments": []}

        # Batch-load enriched doctor data
        doctor_ids = list({a["doctor_id"] for a in appointments if a.get("doctor_id")})
        doctors_map = {}
        if doctor_ids:
            docs_res = db.table("doctors").select("*").in_("id", doctor_ids).execute()
            if docs_res.data:
                # Batch profiles
                p_ids = [d["profile_id"] for d in docs_res.data if d.get("profile_id")]
                profiles_map = {}
                if p_ids:
                    pr = db.table("profiles").select("id, full_name, avatar_url").in_("id", p_ids).execute()
                    if pr.data:
                        profiles_map = {p["id"]: p for p in pr.data}

                # Batch specializations
                spec_ids = list({d["specialization_id"] for d in docs_res.data if d.get("specialization_id")})
                specs_map = {}
                if spec_ids:
                    sr = db.table("specializations").select("id, name").in_("id", spec_ids).execute()
                    if sr.data:
                        specs_map = {s["id"]: s for s in sr.data}

                for doc in docs_res.data:
                    doc["profiles"]       = profiles_map.get(doc.get("profile_id"), {"full_name": "Doctor"})
                    doc["specializations"] = specs_map.get(doc.get("specialization_id"), {"name": "General Practice"})
                    doctors_map[doc["id"]] = doc

        for apt in appointments:
            apt["doctor"] = doctors_map.get(apt.get("doctor_id"))

        return {"appointments": appointments}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
