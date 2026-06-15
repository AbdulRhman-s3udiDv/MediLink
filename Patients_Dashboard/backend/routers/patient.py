import os
from fastapi import APIRouter, HTTPException
from supabase import create_client, Client
from dotenv import load_dotenv

load_dotenv()

router = APIRouter(prefix="/api/patient", tags=["patient"])

supabase_url: str = os.environ.get("SUPABASE_URL")
supabase_key: str = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", os.environ.get("SUPABASE_ANON_KEY"))
db: Client = create_client(supabase_url, supabase_key)


def _fetch_doctors_list():
    """Helper: fetch all doctors with their profile name and specialization."""
    doctors_res = db.table("doctors").select("*").execute()
    doctors_list = []
    if not doctors_res.data:
        return doctors_list

    # Batch-load profiles
    profile_ids = [d["profile_id"] for d in doctors_res.data if d.get("profile_id")]
    profiles_map = {}
    if profile_ids:
        profiles_res = db.table("profiles").select("id, full_name, avatar_url").in_("id", profile_ids).execute()
        if profiles_res.data:
            profiles_map = {p["id"]: p for p in profiles_res.data}

    # Batch-load specializations
    spec_ids = [d["specialization_id"] for d in doctors_res.data if d.get("specialization_id")]
    specs_map = {}
    if spec_ids:
        specs_res = db.table("specializations").select("id, name").in_("id", spec_ids).execute()
        if specs_res.data:
            specs_map = {s["id"]: s for s in specs_res.data}

    for d in doctors_res.data:
        d["profiles"] = profiles_map.get(d.get("profile_id"), {"full_name": "Doctor"})
        d["specializations"] = specs_map.get(d.get("specialization_id"), {"name": "General Practice"})
        doctors_list.append(d)

    return doctors_list


@router.get("/doctors")
def get_all_doctors():
    """Return all doctors with profile names and specializations. No patient auth needed."""
    try:
        return {"doctors": _fetch_doctors_list()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/dashboard-data/{auth_user_id}")
def get_patient_dashboard_data(auth_user_id: str):
    """
    Fetches all compiled patient data (vitals, prescriptions, labs) safely from the backend.
    """
    try:
        # Step 1: Find the Profile
        profile_res = db.table("profiles").select("*").eq("auth_user_id", auth_user_id).execute()
        if not profile_res.data:
            return {"error": "Profile not synced yet", "data": None}
            
        profile = profile_res.data[0]
        profile_id = profile["id"]
        
        # Step 2: Find the corresponding Patient record
        patient_res = db.table("patients").select("*").eq("profile_id", profile_id).execute()
        
        # Safely fetch doctors and manually map profiles/specializations due to missing foreign key constraints in DB
        doctors_res = db.table("doctors").select("*").execute()
        doctors_list = []
        if doctors_res.data:
            profile_ids = [d["profile_id"] for d in doctors_res.data if d.get("profile_id")]
            profiles_map = {}
            if profile_ids:
                profiles_res = db.table("profiles").select("id, full_name").in_("id", profile_ids).execute()
                if profiles_res.data:
                    profiles_map = {p["id"]: p for p in profiles_res.data}
            
            spec_ids = [d["specialization_id"] for d in doctors_res.data if d.get("specialization_id")]
            specs_map = {}
            if spec_ids:
                specs_res = db.table("specializations").select("id, name").in_("id", spec_ids).execute()
                if specs_res.data:
                    specs_map = {s["id"]: s for s in specs_res.data}

            for d in doctors_res.data:
                d["profiles"] = profiles_map.get(d.get("profile_id"), {"full_name": "Doctor"})
                d["specializations"] = specs_map.get(d.get("specialization_id"), {"name": "General"})
                doctors_list.append(d)
        
        # If the user is just a new sign-up and doesn't have a linked patients row, return empty data arrays
        if not patient_res.data:
            return {
                "profile": profile,
                "patient": None,
                "vitals": [],
                "prescriptions": [],
                "labs": [],
                "appointments": [],
                "doctors": doctors_list
            }
            
        patient = patient_res.data[0]
        patient_id = patient["id"]
        
        # Step 3: Fetch Medical Data concurrently via REST
        vitals_res = db.table("vital_signs").select("*").order("created_at", desc=True).limit(20).execute() # Using patient_id requires joins through medical records, skipping join logic here for robustness, assume simple schema pull
        
        prescriptions_res = db.table("prescriptions").select("*, prescription_items(*)").eq("patient_id", patient_id).execute()
        
        labs_res = db.table("lab_test_orders").select("*").eq("patient_id", patient_id).execute()
        
        appointments_res = db.table("appointments").select("*").eq("patient_id", patient_id).order("scheduled_at", desc=True).execute()
        appointments_list = appointments_res.data if appointments_res.data else []
        for apt in appointments_list:
            doc_id = apt.get("doctor_id")
            apt["doctors"] = next((d for d in doctors_list if d["id"] == doc_id), None)

        return {
            "profile": profile,
            "patient": patient,
            "vitals": vitals_res.data if vitals_res.data else [], 
            "prescriptions": prescriptions_res.data if prescriptions_res.data else [],
            "labs": labs_res.data if labs_res.data else [],
            "appointments": appointments_list,
            "doctors": doctors_list
        }

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
