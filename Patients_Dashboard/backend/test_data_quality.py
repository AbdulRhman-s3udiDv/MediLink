#!/usr/bin/env python3
"""Check data quality across all Supabase tables."""
import os, json
from supabase import create_client
from dotenv import load_dotenv
load_dotenv("/home/medilink/medilink_prod/patients/backend/.env")
db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"])

# Table row counts
print("=== TABLE ROW COUNTS ===")
for table in ["profiles","patients","doctors","appointments","vital_signs",
              "prescriptions","lab_test_orders","specializations","doctor_schedules"]:
    try:
        r = db.table(table).select("*").execute()
        print(f"  {table}: {len(r.data)} rows")
    except Exception as e:
        print(f"  {table}: ERROR - {e}")

# Vitals sample
print("\n=== VITALS SAMPLE ===")
vitals = db.table("vital_signs").select("*").limit(2).execute()
for v in vitals.data[:2]:
    print(f"  HR={v.get('heart_rate')} BP={v.get('systolic_bp')}/{v.get('diastolic_bp')} Temp={v.get('temperature')} SpO2={v.get('spo2')}")

# Prescriptions sample
print("\n=== PRESCRIPTIONS SAMPLE ===")
rx = db.table("prescriptions").select("*, prescription_items(*)").limit(2).execute()
print(f"  Found: {len(rx.data)}")
for r in rx.data[:2]:
    items = r.get("prescription_items", [])
    print(f"  patient_id={r['patient_id']} status={r.get('status')} items={len(items)}")
    for it in items[:2]:
        print(f"    - {it.get('medication_name')} {it.get('dosage','')}")

# Labs sample
print("\n=== LAB ORDERS SAMPLE ===")
labs = db.table("lab_test_orders").select("*").limit(2).execute()
print(f"  Found: {len(labs.data)}")
for l in labs.data[:2]:
    print(f"  patient_id={l['patient_id']} test={l.get('test_name','?')} status={l.get('status')}")

# Seeded patients with no auth_user_id
print("\n=== SEEDED PATIENTS (no auth_user_id) ===")
patients = db.table("patients").select("id, profile_id").limit(5).execute()
for p in patients.data[:5]:
    prof = db.table("profiles").select("full_name, auth_user_id, role").eq("id", p["profile_id"]).execute()
    if prof.data:
        pr = prof.data[0]
        print(f"  patient_id={p['id']} profile={p['profile_id']} name={pr['full_name']} auth={pr['auth_user_id']}")
