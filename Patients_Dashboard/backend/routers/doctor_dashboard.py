import os, logging
from datetime import datetime, timedelta
from fastapi import APIRouter, HTTPException, Depends, Body
from dotenv import load_dotenv
from .doctor_auth import get_current_doctor, _get_db

load_dotenv()
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/doctor", tags=["doctor-dashboard"])


def _fmt_appointment(a: dict) -> dict:
    patient = a.get("patients") or {}
    profile = patient.get("profiles") or {}
    return {
        "id":           a["id"],
        "scheduled_at": a.get("scheduled_at"),
        "end_at":       a.get("end_at"),
        "status":       a.get("status", ""),
        "reason":       a.get("reason_for_visit", ""),
        "notes":        a.get("notes", ""),
        "patient": {
            "id":               patient.get("id"),
            "name":             profile.get("full_name", ""),
            "phone":            profile.get("phone", ""),
            "email":            profile.get("email", ""),
            "blood_type":       patient.get("blood_type", ""),
            "chronic_diseases": patient.get("chronic_diseases", ""),
            "allergies":        patient.get("allergies", ""),
        },
    }


@router.get("/appointments")
async def get_appointments(
    date: str = "",
    status: str = "",
    doctor: dict = Depends(get_current_doctor),
):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")
    try:
        q = db.table("appointments").select(
            "id, scheduled_at, end_at, status, reason_for_visit, notes, "
            "patients(id, blood_type, chronic_diseases, allergies, profiles(full_name, phone, email))"
        ).eq("doctor_id", doctor["doctor_id"])

        if date:
            q = q.gte("scheduled_at", f"{date}T00:00:00").lte("scheduled_at", f"{date}T23:59:59")
        if status:
            q = q.eq("status", status)

        res = q.order("scheduled_at").execute()
        return [_fmt_appointment(a) for a in res.data]
    except Exception as e:
        logger.error("get_appointments: %s", e)
        raise HTTPException(500, str(e))


@router.get("/appointments/today")
async def get_today_appointments(doctor: dict = Depends(get_current_doctor)):
    today = datetime.now().strftime("%Y-%m-%d")
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")
    try:
        res = (
            db.table("appointments")
            .select(
                "id, scheduled_at, end_at, status, reason_for_visit, notes, "
                "patients(id, blood_type, chronic_diseases, allergies, profiles(full_name, phone, email))"
            )
            .eq("doctor_id", doctor["doctor_id"])
            .gte("scheduled_at", f"{today}T00:00:00")
            .lte("scheduled_at", f"{today}T23:59:59")
            .order("scheduled_at")
            .execute()
        )
        return [_fmt_appointment(a) for a in res.data]
    except Exception as e:
        raise HTTPException(500, str(e))


@router.patch("/appointments/{appointment_id}/status")
async def update_status(
    appointment_id: int,
    body: dict = Body(...),
    doctor: dict = Depends(get_current_doctor),
):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")

    check = db.table("appointments").select("id").eq("id", appointment_id).eq("doctor_id", doctor["doctor_id"]).execute()
    if not check.data:
        raise HTTPException(403, "الموعد مش بتاعك")

    new_status = body.get("status")
    if new_status not in ("confirmed", "cancelled", "completed", "no_show", "pending"):
        raise HTTPException(400, "status غير صحيح")

    db.table("appointments").update({"status": new_status}).eq("id", appointment_id).execute()
    return {"updated": True}


@router.get("/patients")
async def get_patients(doctor: dict = Depends(get_current_doctor)):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")
    try:
        res = (
            db.table("appointments")
            .select("patient_id, patients(id, blood_type, chronic_diseases, allergies, profiles(full_name, phone, email))")
            .eq("doctor_id", doctor["doctor_id"])
            .execute()
        )
        seen, patients = set(), []
        for a in res.data:
            p = a.get("patients") or {}
            pid = p.get("id")
            if pid and pid not in seen:
                seen.add(pid)
                profile = p.get("profiles") or {}
                patients.append({
                    "id":               pid,
                    "name":             profile.get("full_name", ""),
                    "phone":            profile.get("phone", ""),
                    "email":            profile.get("email", ""),
                    "blood_type":       p.get("blood_type", ""),
                    "chronic_diseases": p.get("chronic_diseases", ""),
                    "allergies":        p.get("allergies", ""),
                })
        return patients
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/patients/{patient_id}")
async def get_patient_detail(patient_id: int, doctor: dict = Depends(get_current_doctor)):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")

    # Ensure this patient has an appointment with this doctor
    check = (
        db.table("appointments")
        .select("id")
        .eq("doctor_id", doctor["doctor_id"])
        .eq("patient_id", patient_id)
        .execute()
    )
    if not check.data:
        raise HTTPException(403, "المريض مش في مواعيدك")

    try:
        pat_res = db.table("patients").select(
            "id, blood_type, chronic_diseases, allergies, profiles(full_name, phone, email)"
        ).eq("id", patient_id).execute()

        if not pat_res.data:
            raise HTTPException(404, "المريض مش موجود")

        patient = pat_res.data[0]
        profile = patient.get("profiles") or {}

        # Appointments with this doctor
        apts_res = (
            db.table("appointments")
            .select("id, scheduled_at, status, reason_for_visit, notes")
            .eq("patient_id", patient_id)
            .eq("doctor_id", doctor["doctor_id"])
            .order("scheduled_at", desc=True)
            .execute()
        )

        # Vital signs
        try:
            vitals = db.table("vital_signs").select("*").eq("patient_id", patient_id).order("created_at", desc=True).limit(10).execute().data
        except Exception:
            vitals = []

        # Prescriptions
        try:
            prescriptions = db.table("prescriptions").select("*").eq("patient_id", patient_id).order("created_at", desc=True).execute().data
        except Exception:
            prescriptions = []

        return {
            "id":               patient["id"],
            "name":             profile.get("full_name", ""),
            "phone":            profile.get("phone", ""),
            "email":            profile.get("email", ""),
            "blood_type":       patient.get("blood_type", ""),
            "chronic_diseases": patient.get("chronic_diseases", ""),
            "allergies":        patient.get("allergies", ""),
            "appointments":     apts_res.data,
            "vitals":           vitals,
            "prescriptions":    prescriptions,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


@router.post("/prescriptions")
async def create_prescription(
    body: dict = Body(...),
    doctor: dict = Depends(get_current_doctor),
):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")

    patient_id  = body.get("patient_id")
    diagnosis   = body.get("diagnosis", "")
    medications = body.get("medications", [])

    if not patient_id:
        raise HTTPException(400, "patient_id مطلوب")
    if not medications:
        raise HTTPException(400, "أضف دواء واحد على الأقل")

    # Verify patient has appointment with this doctor
    check = db.table("appointments").select("id").eq("doctor_id", doctor["doctor_id"]).eq("patient_id", patient_id).execute()
    if not check.data:
        raise HTTPException(403, "المريض مش في مواعيدك")

    try:
        # Create prescription
        presc = db.table("prescriptions").insert({
            "patient_id": patient_id,
            "diagnosis":  diagnosis,
            "status":     "active",
        }).execute()

        if not presc.data:
            raise HTTPException(500, "فشل حفظ الوصفة")

        presc_id = presc.data[0]["id"]

        # Insert medication items
        items = [
            {
                "prescription_id": presc_id,
                "medication_name": m.get("name", ""),
                "dosage": _fmt_dosage(m),
            }
            for m in medications if m.get("name")
        ]
        if items:
            db.table("prescription_items").insert(items).execute()

        return {"prescription_id": presc_id, "created": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, str(e))


def _fmt_dosage(m: dict) -> str:
    parts = []
    if m.get("dose"):      parts.append(m["dose"])
    if m.get("frequency"): parts.append(f"{m['frequency']} مرات يومياً")
    if m.get("duration"):  parts.append(f"لمدة {m['duration']}")
    return " — ".join(parts) if parts else ""


@router.get("/prescriptions/patient/{patient_id}")
async def get_patient_prescriptions(
    patient_id: int,
    doctor: dict = Depends(get_current_doctor),
):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")

    check = db.table("appointments").select("id").eq("doctor_id", doctor["doctor_id"]).eq("patient_id", patient_id).execute()
    if not check.data:
        raise HTTPException(403, "المريض مش في مواعيدك")

    try:
        presc_res = db.table("prescriptions").select(
            "id, diagnosis, status, created_at, prescription_items(medication_name, dosage)"
        ).eq("patient_id", patient_id).order("created_at", desc=True).execute()
        return presc_res.data
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/stats")
async def get_stats(doctor: dict = Depends(get_current_doctor)):
    db = _get_db()
    if not db:
        raise HTTPException(503, "DB not configured")
    try:
        today = datetime.now().strftime("%Y-%m-%d")

        all_apts  = db.table("appointments").select("id, status, scheduled_at").eq("doctor_id", doctor["doctor_id"]).execute().data
        today_apts = [a for a in all_apts if (a.get("scheduled_at") or "").startswith(today)]

        patient_ids = {a.get("patient_id") for a in
                       db.table("appointments").select("patient_id").eq("doctor_id", doctor["doctor_id"]).execute().data}

        return {
            "total_appointments":     len(all_apts),
            "today_appointments":     len(today_apts),
            "total_patients":         len(patient_ids),
            "pending_appointments":   sum(1 for a in all_apts if a.get("status") == "pending"),
            "confirmed_appointments": sum(1 for a in all_apts if a.get("status") == "confirmed"),
        }
    except Exception as e:
        raise HTTPException(500, str(e))
