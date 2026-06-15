"""
Seed medical history for a patient account.
Run from the backend/ directory:  python seed_medical_history.py
"""
import os
from dotenv import load_dotenv

load_dotenv()

from supabase import create_client

url = os.getenv("SUPABASE_URL", "")
key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", os.getenv("SUPABASE_ANON_KEY", ""))

if not url or not key:
    print("ERROR: SUPABASE_URL or key not found in .env")
    exit(1)

db = create_client(url, key)

TARGET_EMAIL = "bedy.ah65@gmail.com"

# ── 1. Find the profile ────────────────────────────────────────────────────────
profile_res = db.table("profiles").select("id, auth_user_id, full_name, email") \
    .eq("email", TARGET_EMAIL).execute()

if not profile_res.data:
    print(f"No profile found with email '{TARGET_EMAIL}'.")
    print("Make sure you are logged in at least once so the profile row is created.")
    exit(1)

profile    = profile_res.data[0]
profile_id = profile["id"]
print(f"Found profile: {profile.get('full_name', '?')}  (id={profile_id})")

# ── 2. Ensure a patient row exists ────────────────────────────────────────────
patient_res = db.table("patients").select("id").eq("profile_id", profile_id).execute()

if not patient_res.data:
    print("Creating patient record…")
    ins = db.table("patients").insert({"profile_id": profile_id}).execute()
    patient_id = ins.data[0]["id"]
    print(f"  Created patient id={patient_id}")
else:
    patient_id = patient_res.data[0]["id"]
    print(f"Found patient id={patient_id}")

# ── 3. Write the medical history ──────────────────────────────────────────────
db.table("patients").update({
    "blood_type":      "A+",
    "chronic_diseases": "ضغط الدم المرتفع، سكر النوع الثاني",
    "allergies":       "بنسلين",
}).eq("id", patient_id).execute()

print("\nMedical history saved:")
print("  blood_type       = A+")
print("  chronic_diseases = ضغط الدم المرتفع، سكر النوع الثاني")
print("  allergies        = بنسلين")
print("\nDone. Start a new chat — the bot will now read this history.")
